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
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Handles Google OAuth verification, YouTube Music account enumeration, and Strackthat HMAC session tokens.
 */
class AuthService(
    private val config: AppConfig,
    private val repo: MusicRepository,
    private val httpClient: HttpClient
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    suspend fun authenticateWithGoogle(req: GoogleAuthRequest): AuthResponseDto {
        var resolvedEmail = req.email?.trim().orEmpty()
        var resolvedName = req.displayName?.trim().orEmpty()
        var resolvedAvatar = req.avatarUrl
        val discoveredAccounts = mutableListOf<MusicAccountOptionDto>()

        // 1. Verify Google idToken if provided
        if (!req.idToken.isNullOrBlank()) {
            runCatching {
                val resp = httpClient.get("https://oauth2.googleapis.com/tokeninfo") {
                    parameter("id_token", req.idToken)
                }
                if (resp.status.isSuccess()) {
                    val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                    val aud = obj["aud"]?.jsonPrimitive?.contentOrNull
                    if (config.googleClientId.isBlank() || aud == config.googleClientId) {
                        resolvedEmail = obj["email"]?.jsonPrimitive?.contentOrNull ?: resolvedEmail
                        resolvedName = obj["name"]?.jsonPrimitive?.contentOrNull ?: resolvedName
                        resolvedAvatar = obj["picture"]?.jsonPrimitive?.contentOrNull ?: resolvedAvatar
                    }
                }
            }
        }

        // 2. Fetch Google userinfo + YouTube channels (for multi-account / Brand Account selector)
        if (!req.accessToken.isNullOrBlank()) {
            runCatching {
                val userResp = httpClient.get("https://www.googleapis.com/oauth2/v3/userinfo") {
                    header(HttpHeaders.Authorization, "Bearer ${req.accessToken}")
                }
                if (userResp.status.isSuccess()) {
                    val obj = json.parseToJsonElement(userResp.bodyAsText()).jsonObject
                    resolvedEmail = obj["email"]?.jsonPrimitive?.contentOrNull ?: resolvedEmail
                    resolvedName = obj["name"]?.jsonPrimitive?.contentOrNull ?: resolvedName
                    resolvedAvatar = obj["picture"]?.jsonPrimitive?.contentOrNull ?: resolvedAvatar
                }
            }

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

        if (resolvedEmail.isBlank()) {
            resolvedEmail = "demo@strackthat.app"
        }
        if (resolvedName.isBlank()) {
            resolvedName = resolvedEmail.substringBefore("@").replaceFirstChar { it.uppercase() }
        }

        val userId = repo.upsertUser(resolvedEmail, resolvedName, resolvedAvatar)

        if (discoveredAccounts.isEmpty()) {
            // Provide default primary YT Music profile + secondary Brand-style option when in local/offline mode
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

    fun signSessionToken(userId: String): String {
        val issuedAt = System.currentTimeMillis()
        val payload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("$userId:$issuedAt".toByteArray(Charsets.UTF_8))
        val sig = hmacSha256(payload)
        return "$payload.$sig"
    }

    fun verifySessionToken(authHeader: String?): String? {
        if (authHeader.isNullOrBlank()) return null
        val token = authHeader.removePrefix("Bearer ").trim()
        val parts = token.split(".")
        if (parts.size != 2) return null
        val (payload, sig) = parts
        if (hmacSha256(payload) != sig) return null
        val decoded = runCatching {
            String(Base64.getUrlDecoder().decode(payload), Charsets.UTF_8)
        }.getOrNull() ?: return null
        return decoded.substringBefore(":").takeIf { it.isNotBlank() }
    }

    private fun hmacSha256(data: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(config.sessionSecret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val raw = mac.doFinal(data.toByteArray(Charsets.UTF_8))
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw)
    }
}
