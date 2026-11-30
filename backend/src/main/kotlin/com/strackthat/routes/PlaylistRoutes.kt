package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.ApiErrorDto
import com.strackthat.model.ImportPlaylistRequest
import com.strackthat.service.AuthService
import io.ktor.http.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

fun Route.playlistRoutes(
    innerTube: InnerTubeClient,
    repo: MusicRepository,
    authService: AuthService
) {
    route("/api/playlists") {
        get {
            val userId = call.optionalUserId(authService)
            call.respond(repo.getPlaylists(userId))
        }

        post("/import") {
            val userId = call.optionalUserId(authService)
            val effectiveUserId = if (userId == "guest-local-user") {
                repo.upsertUser("guest@strackthat.app", "Strackthat Guest", null)
            } else userId

            val req = call.receive<ImportPlaylistRequest>()
            if (req.name.isBlank() || req.tracks.isEmpty()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Playlist name and at least one track are required"))
                return@post
            }

            var ytPlaylistId: String? = null
            if (req.createOnYtMusic) {
                val cookie = repo.getActiveCookie(effectiveUserId)
                ytPlaylistId = innerTube.createPlaylistAndAddTracks(
                    title = req.name,
                    description = req.description,
                    videoIds = req.tracks.map { it.videoId },
                    cookie = cookie
                )
            }

            val saved = repo.savePlaylist(
                userId = effectiveUserId,
                title = req.name,
                description = req.description,
                source = req.source,
                ytPlaylistId = ytPlaylistId,
                tracks = req.tracks
            )
            call.respond(HttpStatusCode.Created, saved)
        }
    }
}
