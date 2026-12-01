package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.ApiErrorDto
import com.strackthat.model.PlaybackStreamDto
import com.strackthat.model.TrackDto
import com.strackthat.service.AuthService
import com.strackthat.service.RecommendationService
import io.ktor.http.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

fun Route.musicRoutes(
    innerTube: InnerTubeClient,
    recommendations: RecommendationService,
    repo: MusicRepository,
    authService: AuthService
) {
    route("/api/music") {
        get("/search") {
            val query = call.request.queryParameters["q"]?.trim()
            if (query.isNullOrBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Query parameter 'q' is required"))
                return@get
            }
            val userId = call.optionalUserId(authService)
            val session = repo.getActiveSession(userId)
            val likedIds = repo.getLikedTracks(userId).map { it.videoId }.toSet()
            val results = innerTube.searchSongs(query, session).map {
                it.copy(isLiked = it.videoId in likedIds)
            }
            call.respond(results)
        }

        get("/mixes") {
            val userId = call.optionalUserId(authService)
            val mixes = recommendations.getDailyMixes(userId)
            call.respond(mixes)
        }

        get("/liked") {
            val userId = call.optionalUserId(authService)
            val localLiked = repo.getLikedTracks(userId)
            val session = repo.getActiveSession(userId)
            val ytLiked = if (!session.cookie.isNullOrBlank() || !session.oauthAccessToken.isNullOrBlank()) {
                innerTube.getLikedVideos(session)
            } else {
                emptyList()
            }
            val merged = (localLiked + ytLiked).distinctBy { it.videoId }.map { it.copy(isLiked = true) }
            call.respond(merged)
        }

        post("/like") {
            val userId = call.optionalUserId(authService)
            val track = call.receive<TrackDto>()
            val effectiveUserId = if (userId == "guest-local-user") {
                repo.upsertUser("guest@strackthat.local", "Guest", null)
            } else userId
            repo.recordSwipe(effectiveUserId, com.strackthat.model.SwipeDirection.LEFT, track)
            val session = repo.getActiveSession(effectiveUserId)
            val synced = innerTube.likeTrack(track.videoId, session)
            call.respond(mapOf("liked" to true, "syncedToYtMusic" to synced))
        }

        post("/unlike") {
            val userId = call.optionalUserId(authService)
            val body = runCatching { call.receive<Map<String, String>>() }.getOrDefault(emptyMap())
            val videoId = body["videoId"]?.trim().orEmpty()
            if (videoId.isBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("videoId is required"))
                return@post
            }
            repo.unlikeTrack(userId, videoId)
            val session = repo.getActiveSession(userId)
            val synced = innerTube.unlikeTrack(videoId, session)
            call.respond(mapOf("unliked" to true, "syncedToYtMusic" to synced))
        }

        post("/history") {
            val userId = call.optionalUserId(authService)
            val track = call.receive<TrackDto>()
            repo.upsertUser("guest@strackthat.local", "Guest", null).takeIf { userId == "guest-local-user" }
            runCatching { repo.recordPlay(userId, track) }
            call.respond(HttpStatusCode.Accepted, mapOf("recorded" to true))
        }

        get("/stream/{videoId}") {
            val videoId = call.parameters["videoId"] ?: return@get
            val userId = call.optionalUserId(authService)
            val session = repo.getActiveSession(userId)
            val resolved = innerTube.resolveAudioStream(videoId, session)
            if (resolved == null) {
                call.respond(HttpStatusCode.NotFound, ApiErrorDto("Could not resolve playable audio stream for $videoId"))
                return@get
            }
            call.respond(
                PlaybackStreamDto(
                    videoId = videoId,
                    proxyStreamUrl = "/api/stream/audio/$videoId",
                    directStreamUrl = resolved.url,
                    mimeType = resolved.mimeType,
                    durationMs = resolved.durationMs,
                    bitrate = resolved.bitrate
                )
            )
        }
    }
}
