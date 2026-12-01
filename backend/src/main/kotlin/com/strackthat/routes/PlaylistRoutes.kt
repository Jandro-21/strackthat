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
            val localPlaylists = repo.getPlaylists(userId)
            val session = repo.getActiveSession(userId)

            val ytPlaylists = if (!session.cookie.isNullOrBlank() || !session.oauthAccessToken.isNullOrBlank()) {
                val syncedYtIds = localPlaylists.mapNotNull { it.ytPlaylistId }.toSet()
                innerTube.getUserPlaylists(session).filter { p ->
                    p.ytPlaylistId == null || p.ytPlaylistId !in syncedYtIds
                }
            } else {
                emptyList()
            }

            call.respond(localPlaylists + ytPlaylists)
        }

        get("/{playlistId}/tracks") {
            val playlistId = call.parameters["playlistId"]
            if (playlistId.isNullOrBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Missing playlistId"))
                return@get
            }
            val userId = call.optionalUserId(authService)
            val local = repo.getPlaylistById(userId, playlistId)
            if (local != null && local.tracks.isNotEmpty()) {
                call.respond(local.tracks)
                return@get
            }

            val browseId = playlistId.removePrefix("yt-")
            val session = repo.getActiveSession(userId)
            val tracks = innerTube.getPlaylistTracks(browseId, session)
            call.respond(tracks)
        }

        post("/{playlistId}/export") {
            val playlistId = call.parameters["playlistId"]
            if (playlistId.isNullOrBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Missing playlistId"))
                return@post
            }
            val userId = call.optionalUserId(authService)
            val local = repo.getPlaylistById(userId, playlistId)
            if (local == null) {
                call.respond(HttpStatusCode.NotFound, ApiErrorDto("Playlist not found"))
                return@post
            }
            val session = repo.getActiveSession(userId)
            if (session.cookie.isNullOrBlank() && session.oauthAccessToken.isNullOrBlank()) {
                call.respond(HttpStatusCode.Unauthorized, ApiErrorDto("Link your YouTube Music account first"))
                return@post
            }
            val ytPlaylistId = innerTube.createPlaylistAndAddTracks(
                title = local.title,
                description = local.description,
                videoIds = local.tracks.map { it.videoId },
                session = session
            )
            if (ytPlaylistId == null) {
                call.respond(HttpStatusCode.BadGateway, ApiErrorDto("Could not export playlist to YouTube Music"))
                return@post
            }
            repo.updateYtPlaylistId(userId, playlistId, ytPlaylistId)
            call.respond(local.copy(ytPlaylistId = ytPlaylistId))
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
                val session = repo.getActiveSession(effectiveUserId)
                ytPlaylistId = innerTube.createPlaylistAndAddTracks(
                    title = req.name,
                    description = req.description,
                    videoIds = req.tracks.map { it.videoId },
                    session = session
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
