package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.model.ApiErrorDto
import com.strackthat.model.GoogleAuthRequest
import com.strackthat.model.LinkCookieRequest
import com.strackthat.model.SelectAccountRequest
import com.strackthat.service.AuthFailureException
import com.strackthat.service.AuthService
import io.ktor.http.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

/** Canonical YouTube video id: exactly 11 URL-safe characters. */
private val VIDEO_ID_REGEX = Regex("^[A-Za-z0-9_-]{11}$")

/** True when [videoId] is a well-formed YouTube video id. */
fun isValidVideoId(videoId: String?): Boolean = videoId != null && VIDEO_ID_REGEX.matches(videoId)

fun Route.authRoutes(authService: AuthService, repo: MusicRepository) {
    route("/api/auth") {
        post("/google") {
            if (!authService.isGoogleVerificationConfigured()) {
                call.respond(
                    HttpStatusCode.ServiceUnavailable,
                    ApiErrorDto("Google verification not configured")
                )
                return@post
            }
            val req = call.receive<GoogleAuthRequest>()
            val response = try {
                authService.authenticateWithGoogle(req)
            } catch (e: AuthFailureException) {
                call.respond(HttpStatusCode.Unauthorized, ApiErrorDto("Missing or invalid idToken"))
                return@post
            }
            call.respond(HttpStatusCode.OK, response)
        }

        get("/accounts") {
            val userId = call.requireUserId(authService) ?: return@get
            val (activeId, accounts) = repo.getUserAccounts(userId)
            call.respond(mapOf("activeAccountId" to activeId, "accounts" to accounts))
        }

        post("/select-account") {
            val userId = call.requireUserId(authService) ?: return@post
            val req = call.receive<SelectAccountRequest>()
            val ok = repo.selectAccount(
                userId = userId,
                accountId = req.accountId,
                ytMusicCookie = req.ytMusicCookie,
                visitorData = req.visitorData,
                dataSyncId = req.dataSyncId,
                authUser = req.authUser,
                delegatedSessionId = req.delegatedSessionId
            )
            if (!ok) {
                call.respond(HttpStatusCode.NotFound, ApiErrorDto("Account not found for user"))
                return@post
            }
            val (activeId, accounts) = repo.getUserAccounts(userId)
            call.respond(mapOf("activeAccountId" to activeId, "accounts" to accounts))
        }

        post("/ytmusic-cookie") {
            val userId = call.requireUserId(authService) ?: return@post
            val req = call.receive<LinkCookieRequest>()
            if (req.cookie.isBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Cookie string cannot be empty"))
                return@post
            }
            val ok = repo.updateInnerTubeCookie(
                userId = userId,
                accountId = req.accountId,
                cookie = req.cookie,
                visitorData = req.visitorData,
                dataSyncId = req.dataSyncId,
                authUser = req.authUser,
                delegatedSessionId = req.delegatedSessionId
            )
            if (!ok) {
                call.respond(HttpStatusCode.NotFound, ApiErrorDto("No active account found"))
                return@post
            }
            call.respond(mapOf("linked" to true))
        }
    }
}

/**
 * Resolves the userId from a valid Bearer session token, or null for anonymous callers.
 * There is no guest fallback: anonymous requests get no user and no personalization.
 */
fun io.ktor.server.application.ApplicationCall.optionalUserId(authService: AuthService): String? {
    return authService.verifySessionToken(request.headers[HttpHeaders.Authorization])
}

/** Requires a valid Bearer session token; responds 401 and returns null otherwise. */
suspend fun io.ktor.server.application.ApplicationCall.requireUserId(authService: AuthService): String? {
    val uid = authService.verifySessionToken(request.headers[HttpHeaders.Authorization])
    if (uid == null) {
        respond(HttpStatusCode.Unauthorized, ApiErrorDto("Missing or invalid Bearer session token"))
        return null
    }
    return uid
}