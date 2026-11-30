package com.strackthat.innertube

import com.metrolist.innertubex.InnerTube
import com.metrolist.innertubex.cipher.YouTubeCipherService
import com.metrolist.innertubex.extraction.AudioQuality
import com.metrolist.innertubex.extraction.ContentHints
import com.metrolist.innertubex.extraction.InnerTubeExtractor
import com.metrolist.innertubex.extraction.YtConfigParserImpl
import com.metrolist.innertubex.models.YouTubeClient
import com.strackthat.db.AccountSession
import com.strackthat.model.PlaylistDto
import com.strackthat.model.TrackDto
import io.ktor.client.*
import io.ktor.client.engine.cio.*
import io.ktor.client.plugins.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.coroutines.delay
import kotlinx.serialization.json.*
import org.slf4j.LoggerFactory
import java.security.MessageDigest

data class ResolvedStream(
    val url: String,
    val mimeType: String,
    val bitrate: Int,
    val durationMs: Long,
    val headers: Map<String, String> = emptyMap(),
    val clientName: String = "METROLIST_EXTRACTOR"
)

/**
 * Direct integration with Metrolist's InnerTubeX (v0.13.2) engine:
 * - Multi-client stream extraction + QuackJS signature/n-sig cipher solver
 * - Authentic Metrolist headers, SAPISIDHASH, visitorData bootstrap, Brand Account (X-Goog-PageId)
 * - Playlist browsing (FEmusic_liked_playlists / VL...), liked tracks (FEmusic_liked_videos),
 *   and Metrolist's 2-step playlist export (playlist/create + browse/edit_playlist ACTION_ADD_VIDEO).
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
            requestTimeoutMillis = 25_000
            connectTimeoutMillis = 10_000
        }
    }

    private val sharedTube = InnerTube(httpClient)
    private val sharedCipherService = YouTubeCipherService(httpClient)
    private val sharedExtractor by lazy {
        val configParser = YtConfigParserImpl(httpClient, sharedTube, cipherService = sharedCipherService)
        InnerTubeExtractor(configParser, sharedCipherService, sharedTube)
    }

    private suspend fun <T> withTubeSession(
        session: AccountSession?,
        block: suspend (InnerTube) -> T
    ): T {
        val hasSessionData = session != null && (
            !session.cookie.isNullOrBlank() ||
                !session.visitorData.isNullOrBlank() ||
                !session.dataSyncId.isNullOrBlank() ||
                !session.delegatedSessionId.isNullOrBlank()
            )
        if (!hasSessionData) {
            if (sharedTube.sessionSnapshot().visitorData.isNullOrBlank()) {
                runCatching { sharedTube.fetchFreshVisitorData() }
            }
            return block(sharedTube)
        }

        val scoped = InnerTube(httpClient)
        return try {
            scoped.replaceSession(
                cookie = session.cookie,
                visitorData = session.visitorData,
                dataSyncId = session.dataSyncId,
                authUser = session.authUser.ifBlank { "0" },
                useLoginForBrowse = !session.cookie.isNullOrBlank(),
                delegatedSessionId = session.delegatedSessionId
            )
            if (session.visitorData.isNullOrBlank()) {
                runCatching { scoped.fetchFreshVisitorData() }
            }
            block(scoped)
        } finally {
            scoped.close()
        }
    }

    suspend fun searchSongs(query: String, session: AccountSession? = null): List<TrackDto> {
        return runCatching {
            withTubeSession(session) { tube ->
                val resp = tube.search(
                    client = YouTubeClient.WEB_REMIX,
                    query = query,
                    params = "EgWKAQIIAWoMEAMQBBAJEAoQBRAV"
                )
                val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                InnerTubeParser.parseSearchSongs(obj)
            }
        }.onFailure {
            logger.warn("InnerTube search failed for '$query': ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun searchSongs(query: String, cookie: String?): List<TrackDto> =
        searchSongs(query, AccountSession(cookie = cookie))

    suspend fun getHomeSections(session: AccountSession? = null): List<Pair<String, List<TrackDto>>> {
        return runCatching {
            withTubeSession(session) { tube ->
                val resp = tube.browse(
                    client = YouTubeClient.WEB_REMIX,
                    browseId = "FEmusic_home",
                    setLogin = !session?.cookie.isNullOrBlank()
                )
                val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                InnerTubeParser.parseHomeSections(obj)
            }
        }.onFailure {
            logger.warn("InnerTube home browse failed: ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun getHomeSections(cookie: String?): List<Pair<String, List<TrackDto>>> =
        getHomeSections(AccountSession(cookie = cookie))

    suspend fun getRadioNext(videoId: String, session: AccountSession? = null): List<TrackDto> {
        return runCatching {
            withTubeSession(session) { tube ->
                val resp = tube.next(
                    client = YouTubeClient.WEB_REMIX,
                    videoId = videoId,
                    playlistId = "RDAMVM$videoId"
                )
                val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                InnerTubeParser.parseNextRadio(obj)
            }
        }.onFailure {
            logger.warn("InnerTube next radio failed for '$videoId': ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun getRadioNext(videoId: String, cookie: String?): List<TrackDto> =
        getRadioNext(videoId, AccountSession(cookie = cookie))

    suspend fun getUserPlaylists(session: AccountSession): List<PlaylistDto> {
        if (session.cookie.isNullOrBlank()) return emptyList()
        return runCatching {
            withTubeSession(session) { tube ->
                val resp = tube.browse(
                    client = YouTubeClient.WEB_REMIX,
                    browseId = "FEmusic_liked_playlists",
                    setLogin = true
                )
                if (!resp.status.isSuccess()) return@withTubeSession emptyList()
                val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                InnerTubeParser.parseUserPlaylists(obj)
            }
        }.onFailure {
            logger.warn("InnerTube getUserPlaylists failed: ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun getPlaylistTracks(browseId: String, session: AccountSession?): List<TrackDto> {
        return runCatching {
            val normalizedId = when {
                browseId.startsWith("VL") || browseId.startsWith("FE") || browseId == "LM" -> browseId
                else -> "VL$browseId"
            }
            withTubeSession(session) { tube ->
                val resp = tube.browse(
                    client = YouTubeClient.WEB_REMIX,
                    browseId = normalizedId,
                    setLogin = !session?.cookie.isNullOrBlank()
                )
                if (!resp.status.isSuccess()) return@withTubeSession emptyList()
                val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                InnerTubeParser.parsePlaylistTracks(obj)
            }
        }.onFailure {
            logger.warn("InnerTube getPlaylistTracks failed for '$browseId': ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun getLikedVideos(session: AccountSession): List<TrackDto> {
        if (session.cookie.isNullOrBlank()) return emptyList()
        return runCatching {
            withTubeSession(session) { tube ->
                val resp = tube.browse(
                    client = YouTubeClient.WEB_REMIX,
                    browseId = "FEmusic_liked_videos",
                    setLogin = true
                )
                if (!resp.status.isSuccess()) return@withTubeSession emptyList()
                val obj = json.parseToJsonElement(resp.bodyAsText()).jsonObject
                InnerTubeParser.parsePlaylistTracks(obj).map { it.copy(isLiked = true) }
            }
        }.onFailure {
            logger.warn("InnerTube getLikedVideos failed: ${it.message}")
        }.getOrDefault(emptyList())
    }

    suspend fun resolveAudioStream(videoId: String, session: AccountSession? = null): ResolvedStream? {
        return runCatching {
            val hasSession = session != null && (!session.cookie.isNullOrBlank() || !session.visitorData.isNullOrBlank())
            if (!hasSession) {
                if (sharedTube.sessionSnapshot().visitorData.isNullOrBlank()) {
                    runCatching { sharedTube.fetchFreshVisitorData() }
                }
                val extracted = sharedExtractor.extract(
                    videoId = videoId,
                    hints = ContentHints(),
                    audioQuality = AudioQuality.HIGH
                ) ?: return@runCatching null

                return@runCatching ResolvedStream(
                    url = extracted.audioUrl,
                    mimeType = extracted.mimeType?.substringBefore(";")?.trim() ?: "audio/mp4",
                    bitrate = extracted.bitrate ?: 128_000,
                    durationMs = 180_000L,
                    headers = extracted.headers,
                    clientName = extracted.clientName
                )
            }

            withTubeSession(session) { tube ->
                val parser = YtConfigParserImpl(httpClient, tube, cipherService = sharedCipherService)
                val extractor = InnerTubeExtractor(parser, sharedCipherService, tube)
                val extracted = extractor.extract(
                    videoId = videoId,
                    hints = ContentHints(),
                    audioQuality = AudioQuality.HIGH
                ) ?: return@withTubeSession null

                ResolvedStream(
                    url = extracted.audioUrl,
                    mimeType = extracted.mimeType?.substringBefore(";")?.trim() ?: "audio/mp4",
                    bitrate = extracted.bitrate ?: 128_000,
                    durationMs = 180_000L,
                    headers = extracted.headers,
                    clientName = extracted.clientName
                )
            }
        }.onFailure {
            logger.warn("Metrolist StreamExtractor failed for '$videoId': ${it.message}")
        }.getOrNull()
    }

    suspend fun resolveAudioStream(videoId: String, cookie: String?): ResolvedStream? =
        resolveAudioStream(videoId, AccountSession(cookie = cookie))

    suspend fun likeTrack(videoId: String, session: AccountSession?): Boolean {
        if (session?.cookie.isNullOrBlank()) return false
        return runCatching {
            withTubeSession(session) { tube ->
                val resp = tube.likeVideo(YouTubeClient.WEB_REMIX, videoId)
                resp.status.isSuccess()
            }
        }.onFailure {
            logger.warn("InnerTube likeTrack failed for '$videoId': ${it.message}")
        }.getOrDefault(false)
    }

    suspend fun likeTrack(videoId: String, cookie: String?): Boolean =
        likeTrack(videoId, AccountSession(cookie = cookie))

    /**
     * Exact Metrolist playlist creation + batch-add flow (mirrors YouTubePlaylistEdits.kt):
     * 1. POST playlist/create with title + privacyStatus="PRIVATE"
     * 2. Optionally update description via browse/edit_playlist
     * 3. Add tracks sequentially via browse/edit_playlist (ACTION_ADD_VIDEO), checking STATUS_SUCCEEDED.
     */
    suspend fun createPlaylistAndAddTracks(
        title: String,
        description: String,
        videoIds: List<String>,
        session: AccountSession?
    ): String? {
        if (session?.cookie.isNullOrBlank() || videoIds.isEmpty()) return null
        return runCatching {
            withTubeSession(session) { tube ->
                val createResp = tube.createPlaylist(YouTubeClient.WEB_REMIX, title.trim())
                if (!createResp.status.isSuccess()) {
                    logger.warn("createPlaylist failed with HTTP ${createResp.status.value}")
                    return@withTubeSession null
                }
                val createObj = json.parseToJsonElement(createResp.bodyAsText()).jsonObject
                val playlistId = createObj["playlistId"]?.jsonPrimitive?.contentOrNull
                    ?: return@withTubeSession null

                if (description.isNotBlank()) {
                    runCatching {
                        tube.setPlaylistDescription(YouTubeClient.WEB_REMIX, playlistId, description.trim())
                    }
                }

                for (vid in videoIds.distinct()) {
                    val addResp = tube.addToPlaylist(YouTubeClient.WEB_REMIX, playlistId, vid)
                    if (!addResp.status.isSuccess()) {
                        logger.warn("addToPlaylist failed for '$vid' into '$playlistId': HTTP ${addResp.status.value}")
                    }
                    delay(120)
                }
                playlistId
            }
        }.onFailure {
            logger.warn("InnerTube createPlaylistAndAddTracks failed: ${it.message}")
        }.getOrNull()
    }

    suspend fun createPlaylistAndAddTracks(
        title: String,
        description: String,
        videoIds: List<String>,
        cookie: String?
    ): String? = createPlaylistAndAddTracks(title, description, videoIds, AccountSession(cookie = cookie))

    fun computeSapisidHash(cookie: String, timestampSeconds: Long = System.currentTimeMillis() / 1000L): String? {
        val sapisid = cookie.split(";")
            .map { it.trim() }
            .firstOrNull {
                it.startsWith("SAPISID=") ||
                    it.startsWith("__Secure-3PAPISID=") ||
                    it.startsWith("__Secure-1PAPISID=")
            }
            ?.substringAfter("=")
            ?: return null

        val input = "$timestampSeconds $sapisid https://music.youtube.com"
        val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }
        return "${timestampSeconds}_$hex"
    }
}
