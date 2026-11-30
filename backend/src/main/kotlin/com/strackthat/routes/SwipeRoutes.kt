package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.ApiErrorDto
import com.strackthat.model.SwipeActionRequest
import com.strackthat.model.SwipeActionResponse
import com.strackthat.model.SwipeDirection
import com.strackthat.model.TrackDto
import com.strackthat.service.AuthService
import com.strackthat.service.RecommendationService
import io.ktor.http.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

fun Route.swipeRoutes(
    innerTube: InnerTubeClient,
    recommendations: RecommendationService,
    repo: MusicRepository,
    authService: AuthService
) {
    route("/api/swipe") {
        get("/deck") {
            val userId = call.optionalUserId(authService)
            val limit = call.request.queryParameters["limit"]?.toIntOrNull()?.coerceIn(1, 30) ?: 15
            val genre = call.request.queryParameters["genre"]
            val deck = recommendations.getSwipeDeck(userId, limit, genre)
            call.respond(deck)
        }

        post("/action") {
            val userId = call.optionalUserId(authService)
            val req = call.receive<SwipeActionRequest>()
            if (req.videoId.isBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("videoId is required"))
                return@post
            }

            // Ensure guest user row exists if calling unauthenticated in local dev
            val effectiveUserId = if (userId == "guest-local-user") {
                repo.upsertUser("guest@strackthat.app", "Strackthat Guest", null)
            } else userId

            val track = req.track ?: TrackDto(
                videoId = req.videoId,
                title = "Track ${req.videoId}",
                artist = "YouTube Music",
                thumbnailUrl = "https://i.ytimg.com/vi/${req.videoId}/hqdefault.jpg"
            )

            repo.recordSwipe(effectiveUserId, req.direction, track)

            val isMatch = req.direction == SwipeDirection.LEFT
            var syncedToYt = false
            if (isMatch) {
                val session = repo.getActiveSession(effectiveUserId)
                syncedToYt = innerTube.likeTrack(req.videoId, session)
            }

            call.respond(
                SwipeActionResponse(
                    recorded = true,
                    matched = isMatch,
                    syncedToYtMusic = syncedToYt,
                    message = if (isMatch) {
                        "MATCH! Añadida a tu playlist de Me gusta"
                    } else {
                        "Canción descartada"
                    }
                )
            )
        }
    }
}
