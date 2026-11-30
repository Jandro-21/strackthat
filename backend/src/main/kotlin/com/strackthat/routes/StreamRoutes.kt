package com.strackthat.routes

import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.ApiErrorDto
import com.strackthat.service.AuthService
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.utils.io.*
import java.util.concurrent.ConcurrentHashMap

private data class CachedStreamUrl(
    val url: String,
    val mimeType: String,
    val expiresAtMs: Long
)

/**
 * Proxies audio streams from YouTube Music with HTTP Range passthrough so Expo's audio player
 * can seek directly to random 15-second Swipe preview offsets and stream smoothly in background.
 */
fun Route.streamRoutes(
    innerTube: InnerTubeClient,
    repo: MusicRepository,
    authService: AuthService
) {
    val streamCache = ConcurrentHashMap<String, CachedStreamUrl>()

    route("/api/stream") {
        get("/audio/{videoId}") {
            val videoId = call.parameters["videoId"]
            if (videoId.isNullOrBlank()) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Missing videoId"))
                return@get
            }

            val userId = call.optionalUserId(authService)
            val now = System.currentTimeMillis()
            val cached = streamCache[videoId]?.takeIf { it.expiresAtMs > now }
                ?: run {
                    val cookie = repo.getActiveCookie(userId)
                    val resolved = innerTube.resolveAudioStream(videoId, cookie)
                    if (resolved == null) {
                        call.respond(HttpStatusCode.NotFound, ApiErrorDto("Stream unavailable for $videoId"))
                        return@get
                    }
                    CachedStreamUrl(
                        url = resolved.url,
                        mimeType = resolved.mimeType,
                        expiresAtMs = now + 15 * 60 * 1000L
                    ).also { streamCache[videoId] = it }
                }

            val rangeHeader = call.request.headers[HttpHeaders.Range]

            innerTube.httpClient.prepareGet(cached.url) {
                if (!rangeHeader.isNullOrBlank()) {
                    header(HttpHeaders.Range, rangeHeader)
                }
                header(HttpHeaders.UserAgent, "com.google.android.apps.youtube.music/7.16.53 (Linux; U; Android 14) gzip")
            }.execute { upstream ->
                val status = upstream.status
                upstream.headers[HttpHeaders.ContentRange]?.let {
                    call.response.header(HttpHeaders.ContentRange, it)
                }
                upstream.headers[HttpHeaders.AcceptRanges]?.let {
                    call.response.header(HttpHeaders.AcceptRanges, it)
                } ?: call.response.header(HttpHeaders.AcceptRanges, "bytes")

                upstream.headers[HttpHeaders.ContentLength]?.let {
                    call.response.header(HttpHeaders.ContentLength, it)
                }

                val contentType = runCatching { ContentType.parse(cached.mimeType) }
                    .getOrDefault(ContentType.Audio.MP4)

                call.respondBytesWriter(status = status, contentType = contentType) {
                    val channel = upstream.bodyAsChannel()
                    channel.copyAndClose(this)
                }
            }
        }
    }
}
