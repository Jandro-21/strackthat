package com.strackthat.service

import com.strackthat.config.AppConfig
import com.strackthat.db.MusicRepository
import com.strackthat.model.AuthResponseDto
import com.strackthat.model.GoogleAuthRequest
import com.strackthat.model.MusicAccountOptionDto
import io.ktor.client.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import kotlinx.serialization.json.*
import org.slf4j.LoggerFactory
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Raised when Google authentication fails (missing/invalid idToken, unverifiable
 * token, or blank identity). Routes map this to HTTP 401.
 */
class AuthFailureException(message: String) : Exception(message)

/**
 * Handles Google OAuth verification, YouTube Music account enumeration, and Strackthat HMAC session tokens.
 *
 * Security policy:
 * - A user account is created ONLY from a verified Google idToken (email/name/picture
 *   are read exclusively from the verified token payload). Email-only login, demo
 *   accounts and shared guest users are forbidden.
 * - Session tokens are HMAC-SHA256 signed with the SESSION_SECRET from the environment,
 *   expire after 30 days, and are compared in constant time.
 */
class AuthService(
    private val config: AppConfig,
    private val repo: MusicRepository,
    private val httpClient: HttpClient
) {
    private val logger = LoggerFactory.getLogger(AuthService::class.java)
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    /** False when GOOGLE_CLIENT_ID is blank: Google verification cannot be performed. */
    fun isGoogleVerificationConfigured(): Boolean = config.googleClientId.isNotBlank()

    /**
     * Verifies the Google idToken against https://oauth2.googleapis.com/tokeninfo and
     * upserts the account whose identity comes solely from the verified token.
     * Throws [AuthFailureException] (→ 401) when the idToken is missing or invalid.
     */
    suspend fun authenticateWithGoogle(req: GoogleAuthRequest): AuthResponseDto {
        if (!isGoogleVerificationConfigured()) {
            // Defensive: routes reject earlier with 503, but never verify tokens
            // against an unknown/blank audience.
            throw AuthFailureException("Google verification not configured")
        }

        val idToken = req.idToken?.trim().orEmpty()
        if (idToken.isEmpty()) {
            throw AuthFailureException("Missing idToken")
        }

        val identity = verifyGoogleIdToken(idToken)

        val resolvedEmail = identity["email"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        if (resolvedEmail.isBlank()) {
            throw AuthFailureException("Verified token carries no email")
        }
        var resolvedName = identity["name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        val resolvedAvatar = identity["picture"]?.jsonPrimitive?.contentOrNull
        if (resolvedName.isBlank()) {
            resolvedName = resolvedEmail.substringBefore("@").replaceFirstChar { it.uppercase() }
        }

        val discoveredAccounts = mutableListOf<MusicAccountOptionDto>()

        // YouTube channel enumeration with the OAuth accessToken (account selector only;
        // the accessToken is NOT an identity source).
        if (!req.accessToken.isNullOrBlank()) {
            runCatching {
                val ytResp = httpClient.get("https://www.googleapis.com/youtube/v3/channels") {
                    parameter("part", "snippet")
                    parameter("mine", "true")
                    header(HttpHeaders.Authorization, "Bearer ${req.accessToken}")
                }
                if (ytResp.status.isSuccess()) {
                    val items = json.parseToJsonElement(ytResp.bodyAsText()).jsonObject["items"]?.jsonArray
                    items?.forEachIndexed { index, el ->
                        val ch = el.jsonObject
                        val id = ch["id"]?.jsonPrimitive?.contentOrNull ?: return@forEachIndexed
                        val snippet = ch["snippet"]?.jsonObject
                        val title = snippet?.get("title")?.jsonPrimitive?.contentOrNull ?: "Canal YouTube"
                        val customUrl = snippet?.get("customUrl")?.jsonPrimitive?.contentOrNull
                        val thumb = snippet?.get("thumbnails")?.jsonObject
                            ?.get("default")?.jsonObject?.get("url")?.jsonPrimitive?.contentOrNull
                        discoveredAccounts.add(
                            MusicAccountOptionDto(
                                accountId = id,
                                channelTitle = title,
                                handle = customUrl,
                                avatarUrl = thumb ?: resolvedAvatar,
                                isDefault = index == 0
                            )
                        )
                    }
                }
            }
        }

        val userId = repo.upsertUser(resolvedEmail, resolvedName, resolvedAvatar)

        if (discoveredAccounts.isEmpty()) {
            // Provide default primary YT Music profile for the account selector
            discoveredAccounts.add(
                MusicAccountOptionDto(
                    accountId = "ytm-primary-$userId",
                    channelTitle = "$resolvedName (Principal)",
                    handle = "@${resolvedEmail.substringBefore("@")}",
                    avatarUrl = resolvedAvatar,
                    isDefault = true
                )
            )
        }

        repo.upsertAccounts(userId, discoveredAccounts, req.accessToken)
        val (activeId, savedAccounts) = repo.getUserAccounts(userId)
        val token = signSessionToken(userId)

        return AuthResponseDto(
            sessionToken = token,
            userId = userId,
            email = resolvedEmail,
            displayName = resolvedName,
            avatarUrl = resolvedAvatar,
            accounts = savedAccounts,
            activeAccountId = activeId
        )
    }

    /**
     * Validates an OpenID Connect idToken via Google's tokeninfo endpoint:
     * audience must equal the configured GOOGLE_CLIENT_ID, issuer must be Google,
     * and exp must be in the future. Any failure throws [AuthFailureException].
     */
    private suspend fun verifyGoogleIdToken(idToken: String): JsonObject {
        val obj = try {
            val resp = httpClient.get("https://oauth2.googleapis.com/tokeninfo") {
                parameter("id_token", idToken)
            }
            if (!resp.status.isSuccess()) {
                throw AuthFailureException("Google rejected the idToken")
            }
            json.parseToJsonElement(resp.bodyAsText()).jsonObject
        } catch (e: AuthFailureException) {
            throw e
        } catch (e: Exception) {
            logger.warn("Google tokeninfo verification failed: ${e.message}")
            throw AuthFailureException("Google token verification unavailable")
        }

        val aud = obj["aud"]?.jsonPrimitive?.contentOrNull
        if (aud != config.googleClientId) {
            throw AuthFailureException("idToken audience mismatch")
        }
        val iss = obj["iss"]?.jsonPrimitive?.contentOrNull
        if (iss != "https://accounts.google.com" && iss != "accounts.google.com") {
            throw AuthFailureException("Unrecognized idToken issuer")
        }
        val expSeconds = obj["exp"]?.jsonPrimitive?.longOrNull
            ?: throw AuthFailureException("idToken without expiry")
        if (expSeconds * 1000L <= System.currentTimeMillis()) {
            throw AuthFailureException("Expired idToken")
        }
        return obj
    }

    /** Session lifetime: 30 days. */
    private val sessionTtlMs = 30L * 24L * 60L * 60L * 1000L

    /** Signs a session token with payload `userId:issuedAt:exp` (exp = now + 30 days). */
    fun signSessionToken(userId: String): String {
        val issuedAt = System.currentTimeMillis()
        val expiresAt = issuedAt + sessionTtlMs
        val payload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("$userId:$issuedAt:$expiresAt".toByteArray(Charsets.UTF_8))
        val sig = hmacSha256(payload)
        return "$payload.$sig"
    }

    /**
     * Verifies a Bearer session token and returns the userId, or null when the token
     * is missing, malformed, badly signed, or expired. Signature comparison is
     * constant-time (MessageDigest.isEqual) to avoid timing side channels.
     */
    fun verifySessionToken(authHeader: String?): String? {
        if (authHeader.isNullOrBlank()) return null
        val token = authHeader.removePrefix("Bearer ").trim()
        val parts = token.split(".")
        if (parts.size != 2) return null
        val (payload, sig) = parts

        val expected = hmacSha256(payload).toByteArray(Charsets.UTF_8)
        val actual = sig.toByteArray(Charsets.UTF_8)
        if (!MessageDigest.isEqual(expected, actual)) return null

        val decoded = runCatching {
            String(Base64.getUrlDecoder().decode(payload), Charsets.UTF_8)
        }.getOrNull() ?: return null

        val userId = decoded.substringBefore(":")
        if (userId.isBlank()) return null
        // exp is the last field (epoch millis). Legacy two-field tokens carry no exp:
        // their last field is issuedAt (in the past), so they are rejected as expired.
        val expiresAtMs = decoded.substringAfterLast(":").toLongOrNull() ?: return null
        if (expiresAtMs <= System.currentTimeMillis()) return null
        return userId
    }

    private fun hmacSha256(data: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(config.sessionSecret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val raw = mac.doFinal(data.toByteArray(Charsets.UTF_8))
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw)
    }
}