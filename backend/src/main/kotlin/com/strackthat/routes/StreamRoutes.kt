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
    val headers: Map<String, String>,
    val expiresAtMs: Long
)

/**
 * Proxies audio streams extracted by Metrolist's InnerTubeExtractor with HTTP Range passthrough
 * so Expo's audio player can seek directly to random 15-second Swipe preview offsets.
 *
 * The stream cache is keyed by (userId, videoId): a resolution performed with one user's
 * YT Music session (URL + auth headers) must never be served to another user.
 */
fun Route.streamRoutes(
    innerTube: InnerTubeClient,
    repo: MusicRepository,
    authService: AuthService
) {
    val streamCache = ConcurrentHashMap<String, CachedStreamUrl>()

    route("/api/stream") {
        get("/audio/{videoId}") {
            val rawVideoId = call.parameters["videoId"]
            if (!isValidVideoId(rawVideoId)) {
                call.respond(HttpStatusCode.BadRequest, ApiErrorDto("Invalid videoId"))
                return@get
            }
            val videoId = requireNotNull(rawVideoId)

            val userId = call.optionalUserId(authService)
            val cacheKey = "${userId ?: "anonymous"}:$videoId"
            val now = System.currentTimeMillis()
            val cached = streamCache[cacheKey]?.takeIf { it.expiresAtMs > now }
                ?: run {
                    val session = repo.getActiveSession(userId)
                    val resolved = innerTube.resolveAudioStream(videoId, session)
                    if (resolved == null) {
                        call.respond(HttpStatusCode.NotFound, ApiErrorDto("Stream unavailable for $videoId"))
                        return@get
                    }
                    CachedStreamUrl(
                        url = resolved.url,
                        mimeType = resolved.mimeType,
                        headers = resolved.headers,
                        expiresAtMs = now + 15 * 60 * 1000L
                    ).also { streamCache[cacheKey] = it }
                }

            val rangeHeader = call.request.headers[HttpHeaders.Range]

            innerTube.httpClient.prepareGet(cached.url) {
                if (!rangeHeader.isNullOrBlank()) {
                    header(HttpHeaders.Range, rangeHeader)
                }
                cached.headers.forEach { (k, v) ->
                    header(k, v)
                }
                if (!cached.headers.containsKey(HttpHeaders.UserAgent)) {
                    header(HttpHeaders.UserAgent, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                }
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