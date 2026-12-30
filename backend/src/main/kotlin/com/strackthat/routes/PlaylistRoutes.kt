package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.ApiErrorDto
import com.strackthat.model.ImportPlaylistRequest
import com.strackthat.model.TrackDto
import com.strackthat.service.AuthService
import io.ktor.http.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

private const val MAX_IMPORT_TRACKS = 500
private const val MAX_NAME_LENGTH = 200
private const val MAX_DESCRIPTION_LENGTH = 2000
private const val MAX_TEXT_FIELD_LENGTH = 200

/** Validates playlist import payload limits; returns an error message or null when valid. */
private fun validateImportRequest(req: ImportPlaylistRequest): String? {
    if (req.name.isBlank()) return "Playlist name is required"
    if (req.name.length > MAX_NAME_LENGTH) return "Playlist name exceeds $MAX_NAME_LENGTH characters"
    if (req.description.length > MAX_DESCRIPTION_LENGTH) {
        return "Playlist description exceeds $MAX_DESCRIPTION_LENGTH characters"
    }
    if (req.source.length > MAX_TEXT_FIELD_LENGTH) {
        return "Playlist source exceeds $MAX_TEXT_FIELD_LENGTH characters"
    }
    if (req.tracks.isEmpty()) return "At least one track is required"
    if (req.tracks.size > MAX_IMPORT_TRACKS) return "Playlist cannot exceed $MAX_IMPORT_TRACKS tracks"
    req.tracks.forEach { track ->
        if (!isValidVideoId(track.videoId)) return "Invalid videoId: ${track.videoId}"
        if (track.title.length > MAX_TEXT_FIELD_LENGTH) return "Track title exceeds $MAX_TEXT_FIELD_LENGTH characters"
        if (track.artist.length > MAX_TEXT_FIELD_LENGTH) return "Track artist exceeds $MAX_TEXT_FIELD_LENGTH characters"
        if (track.album?.length ?: 0 > MAX_TEXT_FIELD_LENGTH) return "Track album exceeds $MAX_TEXT_FIELD_LENGTH characters"
        if (track.genre?.length ?: 0 > MAX_TEXT_FIELD_LENGTH) return "Track genre exceeds $MAX_TEXT_FIELD_LENGTH characters"
    }
    return null
}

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
            val userId = call.requireUserId(authService) ?: return@post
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
            val userId = call.requireUserId(authService) ?: return@post
            val req = call.receive<ImportPlaylistRequest>()

            val validationError = validateImportRequest(req)
            if (validationError != null) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto(validationError))
                return@post
            }

            var ytPlaylistId: String? = null
            if (req.createOnYtMusic) {
                val session = repo.getActiveSession(userId)
                ytPlaylistId = innerTube.createPlaylistAndAddTracks(
                    title = req.name,
                    description = req.description,
                    videoIds = req.tracks.map { it.videoId },
                    session = session
                )
            }

            val saved = repo.savePlaylist(
                userId = userId,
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