package com.strackthat

import com.strackthat.config.AppConfig
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import kotlin.test.*

class ApplicationTest {
    private val json = Json { ignoreUnknownKeys = true }

    private fun testConfig(): AppConfig {
        val dbFile = File.createTempFile("strackthat-test-", ".db")
        dbFile.deleteOnExit()
        return AppConfig(
            databaseUrl = "jdbc:sqlite:${dbFile.absolutePath}",
            sessionSecret = "test-secret-key"
        )
    }

    @Test
    fun `health endpoint returns ok`() = testApplication {
        application { strackthatModule(testConfig()) }
        val response = client.get("/health")
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"ok\""))
    }

    @Test
    fun `google auth and swipe left match adds track to liked playlist`() = testApplication {
        application { strackthatModule(testConfig()) }

        // 1. Authenticate via Google Auth endpoint
        val authRes = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    GoogleAuthRequest(
                        email = "jandro@strackthat.app",
                        displayName = "Jandro"
                    )
                )
            )
        }
        assertEquals(HttpStatusCode.OK, authRes.status)
        val auth = json.decodeFromString<AuthResponseDto>(authRes.bodyAsText())
        assertTrue(auth.sessionToken.isNotBlank())
        assertTrue(auth.accounts.isNotEmpty())

        // 2. Swipe LEFT -> Match -> should add to "Me gusta"
        val matchTrack = TrackDto(
            videoId = "abc123xyz",
            title = "Neon Brutalism",
            artist = "Strack Synth",
            durationMs = 200_000L,
            thumbnailUrl = "https://i.ytimg.com/vi/abc123xyz/hqdefault.jpg",
            genre = "Synthwave"
        )
        val swipeLeft = client.post("/api/swipe/action") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(SwipeActionRequest("abc123xyz", SwipeDirection.LEFT, matchTrack)))
        }
        assertEquals(HttpStatusCode.OK, swipeLeft.status)
        val swipeLeftBody = json.decodeFromString<SwipeActionResponse>(swipeLeft.bodyAsText())
        assertTrue(swipeLeftBody.matched)

        // 3. Swipe RIGHT -> Skip -> should NOT add to "Me gusta"
        val skipTrack = matchTrack.copy(videoId = "skip999", title = "Skip Track")
        val swipeRight = client.post("/api/swipe/action") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(SwipeActionRequest("skip999", SwipeDirection.RIGHT, skipTrack)))
        }
        assertEquals(HttpStatusCode.OK, swipeRight.status)
        assertFalse(json.decodeFromString<SwipeActionResponse>(swipeRight.bodyAsText()).matched)

        // 4. Verify Liked tracks only contain the LEFT-swiped match
        val likedRes = client.get("/api/music/liked") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
        }
        assertEquals(HttpStatusCode.OK, likedRes.status)
        val liked = json.decodeFromString<List<TrackDto>>(likedRes.bodyAsText())
        assertEquals(1, liked.size)
        assertEquals("abc123xyz", liked.first().videoId)
    }

    @Test
    fun `playlist import persists spotify playlist`() = testApplication {
        application { strackthatModule(testConfig()) }

        val authRes = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(GoogleAuthRequest(email = "porter@strackthat.app", displayName = "Porter")))
        }
        val auth = json.decodeFromString<AuthResponseDto>(authRes.bodyAsText())

        val importRes = client.post("/api/playlists/import") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    ImportPlaylistRequest(
                        name = "Spotify Gym Mix",
                        createOnYtMusic = false,
                        tracks = listOf(
                            TrackDto("vid1", "Track One", "Artist A", durationMs = 180_000L, thumbnailUrl = "https://img/1.jpg")
                        )
                    )
                )
            )
        }
        assertEquals(HttpStatusCode.Created, importRes.status)
        val created = json.decodeFromString<PlaylistDto>(importRes.bodyAsText())
        assertEquals("Spotify Gym Mix", created.title)
        assertEquals(1, created.trackCount)
    }

    @Test
    fun `sapisid hash format matches youtube music standard`() {
        val client = InnerTubeClient()
        val hash = client.computeSapisidHash("PREF=f1; SAPISID=my_secret_cookie_value; SID=xyz", 1700000000L)
        assertNotNull(hash)
        assertTrue(hash.startsWith("1700000000_"))
        assertEquals(1700000000L.toString().length + 1 + 40, hash.length)
    }
}
