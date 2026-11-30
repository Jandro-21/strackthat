package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.model.ApiErrorDto
import com.strackthat.model.GoogleAuthRequest
import com.strackthat.model.LinkCookieRequest
import com.strackthat.model.SelectAccountRequest
import com.strackthat.service.AuthService
import io.ktor.http.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

fun Route.authRoutes(authService: AuthService, repo: MusicRepository) {
    route("/api/auth") {
        post("/google") {
            val req = call.receive<GoogleAuthRequest>()
            val response = authService.authenticateWithGoogle(req)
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

fun io.ktor.server.application.ApplicationCall.optionalUserId(authService: AuthService): String {
    val header = request.headers[HttpHeaders.Authorization]
    return authService.verifySessionToken(header) ?: "guest-local-user"
}

suspend fun io.ktor.server.application.ApplicationCall.requireUserId(authService: AuthService): String? {
    val uid = authService.verifySessionToken(request.headers[HttpHeaders.Authorization])
    if (uid == null) {
        respond(HttpStatusCode.Unauthorized, ApiErrorDto("Missing or invalid Bearer session token"))
        return null
    }
    return uid
}
