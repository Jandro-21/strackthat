package com.strackthat.innertube

import com.strackthat.model.TrackDto
import io.ktor.client.*
import io.ktor.client.engine.cio.*
import io.ktor.client.plugins.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.json.*
import org.slf4j.LoggerFactory
import java.security.MessageDigest

data class ResolvedStream(
    val url: String,
    val mimeType: String,
    val bitrate: Int,
    val durationMs: Long
)

/**
 * Lightweight InnerTube API client modeled after Metrolist's YouTube Music integration.
 * Supports unauthenticated browsing/search/playback and SAPISIDHASH-authenticated actions.
 */
class InnerTubeClient {
    private val logger = LoggerFactory.getLogger(InnerTubeClient::class.java)

    val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    val httpClient = HttpClient(CIO) {
        install(ContentNegotiation) {
            json(json)
        }
        install(HttpTimeout) {
            requestTimeoutMillis = 20_000
            connectTimeoutMillis = 10_000
        }
    }

    companion object {
        private const val BASE_URL = "https://music.youtube.com/youtubei/v1"
        private const val YT_API_BASE = "https://youtubei.googleapis.com/youtubei/v1"
        private const val ORIGIN = "https://music.youtube.com"
        private const val USER_AGENT_WEB =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        private const val USER_AGENT_ANDROID_MUSIC =
            "com.google.android.apps.youtube.music/7.16.53 (Linux; U; Android 14) gzip"
        private const val USER_AGENT_IOS =
            "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"
    }

    private fun webRemixContext(): JsonObject = buildJsonObject {
        putJsonObject("client") {
            put("clientName", "WEB_REMIX")
            put("clientVersion", "1.20241204.01.00")
            put("hl", "es")
            put("gl", "ES")
        }
    }

    private fun iosContext(): JsonObject = buildJsonObject {
        putJsonObject("client") {
            put("clientName", "IOS")
            put("clientVersion", "20.10.4")
            put("deviceModel", "iPhone16,2")
            put("hl", "es")
            put("gl", "ES")
        }
    }

    private fun androidMusicContext(): JsonObject = buildJsonObject {
        putJsonObject("client") {
            put("clientName", "ANDROID_MUSIC")
            put("clientVersion", "7.16.53")
            put("androidSdkVersion", 34)
            put("hl", "es")
            put("gl", "ES")
        }
    }

    suspend fun searchSongs(query: String, cookie: String? = null): List<TrackDto> {
        return runCatching {
            val payload = buildJsonObject {
                put("context", webRemixContext())
                put("query", query)
                // Song filter proto in YouTube Music InnerTube
                put("params", "EgWKAQIIAWoMEAMQBBAJEAoQBRAV")
            }
            val resp = postInnerTube("search", payload, cookie, USER_AGENT_WEB)
            InnerTubeParser.parseSearchSongs(resp)
        }.onFailure {
            logger.warn("InnerTube search failed for '$query': ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun getHomeSections(cookie: String? = null): List<Pair<String, List<TrackDto>>> {
        return runCatching {
            val payload = buildJsonObject {
                put("context", webRemixContext())
                put("browseId", "FEmusic_home")
            }
            val resp = postInnerTube("browse", payload, cookie, USER_AGENT_WEB)
            InnerTubeParser.parseHomeSections(resp)
        }.onFailure {
            logger.warn("InnerTube browse FEmusic_home failed: ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun getRadioNext(videoId: String, cookie: String? = null): List<TrackDto> {
        return runCatching {
            val payload = buildJsonObject {
                put("context", webRemixContext())
                put("videoId", videoId)
                put("playlistId", "RDAMVM$videoId")
                put("isAudioOnly", true)
            }
            val resp = postInnerTube("next", payload, cookie, USER_AGENT_WEB)
            InnerTubeParser.parseNextRadio(resp)
        }.onFailure {
            logger.warn("InnerTube radio next failed for '$videoId': ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun resolveAudioStream(videoId: String, cookie: String? = null): ResolvedStream? {
        val attempts = buildList {
            if (!cookie.isNullOrBlank()) {
                add(Triple("$BASE_URL/player?prettyPrint=false", androidMusicContext(), USER_AGENT_ANDROID_MUSIC))
            }
            add(Triple("$YT_API_BASE/player?prettyPrint=false", iosContext(), USER_AGENT_IOS))
        }

        for ((urlEndpoint, ctx, ua) in attempts) {
            val stream = runCatching {
                val payload = buildJsonObject {
                    put("context", ctx)
                    put("videoId", videoId)
                    put("contentCheckOk", true)
                    put("racyCheckOk", true)
                }
                val responseText = httpClient.post(urlEndpoint) {
                    contentType(ContentType.Application.Json)
                    header(HttpHeaders.UserAgent, ua)
                    if (ua == USER_AGENT_ANDROID_MUSIC && !cookie.isNullOrBlank()) {
                        header(HttpHeaders.Origin, ORIGIN)
                        header(HttpHeaders.Cookie, cookie)
                        computeSapisidHash(cookie)?.let { hash ->
                            header(HttpHeaders.Authorization, "SAPISIDHASH $hash")
                        }
                    }
                    setBody(payload.toString())
                }.bodyAsText()

                val resp = json.parseToJsonElement(responseText).jsonObject
                val streamingData = resp["streamingData"]?.jsonObject ?: return@runCatching null
                val adaptive = streamingData["adaptiveFormats"]?.jsonArray ?: JsonArray(emptyList())

                adaptive.mapNotNull { el ->
                    val obj = el.jsonObject
                    val mime = obj["mimeType"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                    if (!mime.startsWith("audio/")) return@mapNotNull null
                    val url = obj["url"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                    val bitrate = obj["bitrate"]?.jsonPrimitive?.intOrNull ?: 128_000
                    val approxDuration = obj["approxDurationMs"]?.jsonPrimitive?.longOrNull ?: 180_000L
                    ResolvedStream(
                        url = url,
                        mimeType = mime.substringBefore(";"),
                        bitrate = bitrate,
                        durationMs = approxDuration
                    )
                }.sortedWith(compareByDescending<ResolvedStream> { it.mimeType == "audio/mp4" }.thenByDescending { it.bitrate })
                    .firstOrNull()
            }.onFailure {
                logger.warn("InnerTube player resolve failed for '$videoId': ${it.message}")
            }.getOrNull()

            if (stream != null) return stream
        }
        return null
    }

    suspend fun likeTrack(videoId: String, cookie: String?): Boolean {
        if (cookie.isNullOrBlank()) return false
        return runCatching {
            val payload = buildJsonObject {
                put("context", webRemixContext())
                putJsonObject("target") {
                    put("videoId", videoId)
                }
            }
            postInnerTube("like/like", payload, cookie, USER_AGENT_WEB)
            true
        }.onFailure {
            logger.warn("InnerTube likeTrack failed for '$videoId': ${it.message}")
        }.getOrDefault(false)
    }

    suspend fun createPlaylistAndAddTracks(
        title: String,
        description: String,
        videoIds: List<String>,
        cookie: String?
    ): String? {
        if (cookie.isNullOrBlank() || videoIds.isEmpty()) return null
        return runCatching {
            val createPayload = buildJsonObject {
                put("context", webRemixContext())
                put("title", title)
                put("description", description)
                put("privacyStatus", "PRIVATE")
                putJsonArray("videoIds") {
                    videoIds.distinct().forEach { add(it) }
                }
            }
            val resp = postInnerTube("playlist/create", createPayload, cookie, USER_AGENT_WEB)
            resp["playlistId"]?.jsonPrimitive?.contentOrNull
        }.onFailure {
            logger.warn("InnerTube createPlaylist failed: ${it.message}")
        }.getOrNull()
    }

    private suspend fun postInnerTube(
        endpoint: String,
        body: JsonObject,
        cookie: String?,
        userAgent: String
    ): JsonObject {
        val responseText = httpClient.post("$BASE_URL/$endpoint?prettyPrint=false") {
            contentType(ContentType.Application.Json)
            header(HttpHeaders.UserAgent, userAgent)
            header(HttpHeaders.Origin, ORIGIN)
            header(HttpHeaders.Referrer, "$ORIGIN/")
            header("X-YouTube-Client-Name", if (userAgent == USER_AGENT_ANDROID_MUSIC) "21" else "67")
            header("X-YouTube-Client-Version", if (userAgent == USER_AGENT_ANDROID_MUSIC) "7.16.53" else "1.20241204.01.00")
            if (!cookie.isNullOrBlank()) {
                header(HttpHeaders.Cookie, cookie)
                computeSapisidHash(cookie)?.let { hash ->
                    header(HttpHeaders.Authorization, "SAPISIDHASH $hash")
                }
            }
            setBody(body.toString())
        }.bodyAsText()

        return json.parseToJsonElement(responseText).jsonObject
    }

    fun computeSapisidHash(cookie: String, timestampSeconds: Long = System.currentTimeMillis() / 1000L): String? {
        val sapisid = cookie.split(";")
            .map { it.trim() }
            .firstOrNull { it.startsWith("SAPISID=") || it.startsWith("__Secure-3PAPISID=") }
            ?.substringAfter("=")
            ?: return null

        val input = "$timestampSeconds $sapisid $ORIGIN"
        val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }
        return "${timestampSeconds}_$hex"
    }
}
