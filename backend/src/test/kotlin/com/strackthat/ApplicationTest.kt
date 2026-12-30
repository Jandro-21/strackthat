package com.strackthat

import com.strackthat.config.AppConfig
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.*
import io.ktor.client.*
import io.ktor.client.engine.mock.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import java.io.File
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.test.*

class ApplicationTest {
    private val json = Json { ignoreUnknownKeys = true }

    private fun testConfig(): AppConfig {
        val dbFile = File.createTempFile("strackthat-test-", ".db")
        dbFile.deleteOnExit()
        return AppConfig(
            databaseUrl = "jdbc:sqlite:${dbFile.absolutePath}",
            googleClientId = TEST_GOOGLE_CLIENT_ID,
            sessionSecret = TEST_SESSION_SECRET
        )
    }

    /** Mocks Google's tokeninfo endpoint; only VALID_ID_TOKEN is accepted. */
    private fun mockGoogleHttpClient(
        tokenInfo: JsonObject = buildJsonObject {
            put("aud", TEST_GOOGLE_CLIENT_ID)
            put("iss", "https://accounts.google.com")
            put("exp", System.currentTimeMillis() / 1000 + 3600)
            put("email", "jandro@strackthat.app")
            put("name", "Jandro")
            put("picture", "https://example.com/avatar.png")
        }
    ): HttpClient = HttpClient(MockEngine) {
        engine {
            addHandler { request ->
                when {
                    request.url.encodedPath.endsWith("/tokeninfo") &&
                        request.url.parameters["id_token"] == VALID_ID_TOKEN ->
                        respond(
                            content = tokenInfo.toString(),
                            status = HttpStatusCode.OK,
                            headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                        )
                    else -> respond(content = "", status = HttpStatusCode.Unauthorized)
                }
            }
        }
    }

    /** Signs a session token with the test secret, mirroring AuthService's payload format. */
    private fun signTestToken(
        payloadFields: String,
        secret: String = TEST_SESSION_SECRET
    ): String {
        val payload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString(payloadFields.toByteArray(Charsets.UTF_8))
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val sig = Base64.getUrlEncoder().withoutPadding()
            .encodeToString(mac.doFinal(payload.toByteArray(Charsets.UTF_8)))
        return "$payload.$sig"
    }

    private suspend fun HttpClient.loginViaGoogle(idToken: String = VALID_ID_TOKEN): AuthResponseDto {
        val res = post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(GoogleAuthRequest(idToken = idToken)))
        }
        assertEquals(HttpStatusCode.OK, res.status)
        return json.decodeFromString<AuthResponseDto>(res.bodyAsText())
    }

    @Test
    fun `health endpoint returns ok`() = testApplication {
        application { strackthatModule(testConfig()) }
        val response = client.get("/health")
        assertEquals(HttpStatusCode.OK, response.status)
        assertTrue(response.bodyAsText().contains("\"ok\""))
    }

    @Test
    fun `email-only auth without idToken is rejected`() = testApplication {
        application { strackthatModule(testConfig(), authHttpClient = mockGoogleHttpClient()) }
        val res = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    GoogleAuthRequest(email = "jandro@strackthat.app", displayName = "Jandro")
                )
            )
        }
        assertEquals(HttpStatusCode.Unauthorized, res.status)
    }

    @Test
    fun `auth returns 503 when google client id is not configured`() = testApplication {
        application { strackthatModule(testConfig().copy(googleClientId = "")) }
        val res = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(GoogleAuthRequest(idToken = "any-token")))
        }
        assertEquals(HttpStatusCode.ServiceUnavailable, res.status)
        assertTrue(res.bodyAsText().contains("Google verification not configured"))
    }

    @Test
    fun `idToken with wrong audience is rejected`() = testApplication {
        application {
            strackthatModule(
                testConfig(),
                authHttpClient = mockGoogleHttpClient(
                    tokenInfo = buildJsonObject {
                        put("aud", "some-other-client-id")
                        put("iss", "https://accounts.google.com")
                        put("exp", System.currentTimeMillis() / 1000 + 3600)
                        put("email", "jandro@strackthat.app")
                    }
                )
            )
        }
        val res = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(GoogleAuthRequest(idToken = VALID_ID_TOKEN)))
        }
        assertEquals(HttpStatusCode.Unauthorized, res.status)
    }

    @Test
    fun `expired idToken is rejected`() = testApplication {
        application {
            strackthatModule(
                testConfig(),
                authHttpClient = mockGoogleHttpClient(
                    tokenInfo = buildJsonObject {
                        put("aud", TEST_GOOGLE_CLIENT_ID)
                        put("iss", "https://accounts.google.com")
                        put("exp", System.currentTimeMillis() / 1000 - 3600)
                        put("email", "jandro@strackthat.app")
                    }
                )
            )
        }
        val res = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(GoogleAuthRequest(idToken = VALID_ID_TOKEN)))
        }
        assertEquals(HttpStatusCode.Unauthorized, res.status)
    }

    @Test
    fun `identity comes only from the verified token`() = testApplication {
        application { strackthatModule(testConfig(), authHttpClient = mockGoogleHttpClient()) }
        val res = client.post("/api/auth/google") {
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    GoogleAuthRequest(idToken = VALID_ID_TOKEN, email = "attacker@evil.example")
                )
            )
        }
        assertEquals(HttpStatusCode.OK, res.status)
        val auth = json.decodeFromString<AuthResponseDto>(res.bodyAsText())
        assertEquals("jandro@strackthat.app", auth.email)
    }

    @Test
    fun `google idToken login issues session and swipe left match adds track to liked`() = testApplication {
        application { strackthatModule(testConfig(), authHttpClient = mockGoogleHttpClient()) }

        // 1. Authenticate with a verified Google idToken
        val auth = client.loginViaGoogle()
        assertTrue(auth.sessionToken.isNotBlank())
        assertTrue(auth.accounts.isNotEmpty())

        // 2. Swipe LEFT -> Match -> should add to "Me gusta"
        val matchTrack = TrackDto(
            videoId = "dQw4w9WgXcQ",
            title = "Neon Brutalism",
            artist = "Strack Synth",
            durationMs = 200_000L,
            thumbnailUrl = "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
            genre = "Synthwave"
        )
        val swipeLeft = client.post("/api/swipe/action") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(SwipeActionRequest("dQw4w9WgXcQ", SwipeDirection.LEFT, matchTrack)))
        }
        assertEquals(HttpStatusCode.OK, swipeLeft.status)
        val swipeLeftBody = json.decodeFromString<SwipeActionResponse>(swipeLeft.bodyAsText())
        assertTrue(swipeLeftBody.matched)

        // 3. Swipe RIGHT -> Skip -> should NOT add to "Me gusta"
        val skipTrack = matchTrack.copy(videoId = "kJQP7kiw5Fk", title = "Skip Track")
        val swipeRight = client.post("/api/swipe/action") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(SwipeActionRequest("kJQP7kiw5Fk", SwipeDirection.RIGHT, skipTrack)))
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
        assertEquals("dQw4w9WgXcQ", liked.first().videoId)
    }

    @Test
    fun `writes without a session token are rejected`() = testApplication {
        application { strackthatModule(testConfig()) }

        val track = TrackDto(
            videoId = "dQw4w9WgXcQ",
            title = "Track",
            artist = "Artist",
            thumbnailUrl = "https://img/1.jpg"
        )

        val like = client.post("/api/music/like") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(track))
        }
        assertEquals(HttpStatusCode.Unauthorized, like.status)

        val unlike = client.post("/api/music/unlike") {
            contentType(ContentType.Application.Json)
            setBody("""{"videoId":"dQw4w9WgXcQ"}""")
        }
        assertEquals(HttpStatusCode.Unauthorized, unlike.status)

        val history = client.post("/api/music/history") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(track))
        }
        assertEquals(HttpStatusCode.Unauthorized, history.status)

        val swipe = client.post("/api/swipe/action") {
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(SwipeActionRequest("dQw4w9WgXcQ", SwipeDirection.LEFT, null)))
        }
        assertEquals(HttpStatusCode.Unauthorized, swipe.status)

        val importRes = client.post("/api/playlists/import") {
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    ImportPlaylistRequest(name = "No auth", createOnYtMusic = false, tracks = listOf(track))
                )
            )
        }
        assertEquals(HttpStatusCode.Unauthorized, importRes.status)

        val exportRes = client.post("/api/playlists/some-playlist/export")
        assertEquals(HttpStatusCode.Unauthorized, exportRes.status)

        val selectAccount = client.post("/api/auth/select-account") {
            contentType(ContentType.Application.Json)
            setBody("""{"accountId":"acc-1"}""")
        }
        assertEquals(HttpStatusCode.Unauthorized, selectAccount.status)

        val cookie = client.post("/api/auth/ytmusic-cookie") {
            contentType(ContentType.Application.Json)
            setBody("""{"cookie":"SAPISID=x"}""")
        }
        assertEquals(HttpStatusCode.Unauthorized, cookie.status)

        val accounts = client.get("/api/auth/accounts")
        assertEquals(HttpStatusCode.Unauthorized, accounts.status)
    }

    @Test
    fun `anonymous reads return 200 with empty personalization`() = testApplication {
        application { strackthatModule(testConfig()) }

        val liked = client.get("/api/music/liked")
        assertEquals(HttpStatusCode.OK, liked.status)
        assertEquals("[]", liked.bodyAsText())

        val playlists = client.get("/api/playlists")
        assertEquals(HttpStatusCode.OK, playlists.status)
        assertEquals("[]", playlists.bodyAsText())
    }

    @Test
    fun `expired session token is rejected`() = testApplication {
        application { strackthatModule(testConfig()) }
        val now = System.currentTimeMillis()
        val expired = signTestToken("some-user-id:${now - 120_000}:${now - 1_000}")
        val res = client.get("/api/auth/accounts") {
            header(HttpHeaders.Authorization, "Bearer $expired")
        }
        assertEquals(HttpStatusCode.Unauthorized, res.status)
    }

    @Test
    fun `session token with invalid signature is rejected`() = testApplication {
        application { strackthatModule(testConfig()) }
        val now = System.currentTimeMillis()
        val tampered = signTestToken(
            "some-user-id:${now}:${now + 86_400_000}",
            secret = "wrong-secret-key"
        )
        val res = client.get("/api/auth/accounts") {
            header(HttpHeaders.Authorization, "Bearer $tampered")
        }
        assertEquals(HttpStatusCode.Unauthorized, res.status)
    }

    @Test
    fun `legacy session token without expiry is rejected`() = testApplication {
        application { strackthatModule(testConfig()) }
        val now = System.currentTimeMillis()
        // Old two-field payload (userId:issuedAt) carries no exp: it must not authenticate.
        val legacy = signTestToken("some-user-id:${now - 60_000}")
        val res = client.get("/api/auth/accounts") {
            header(HttpHeaders.Authorization, "Bearer $legacy")
        }
        assertEquals(HttpStatusCode.Unauthorized, res.status)
    }

    @Test
    fun `invalid videoId is rejected with 400`() = testApplication {
        application { strackthatModule(testConfig(), authHttpClient = mockGoogleHttpClient()) }
        val auth = client.loginViaGoogle()

        val swipe = client.post("/api/swipe/action") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(json.encodeToString(SwipeActionRequest("not-a-valid-id!", SwipeDirection.LEFT, null)))
        }
        assertEquals(HttpStatusCode.BadRequest, swipe.status)

        val like = client.post("/api/music/like") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    TrackDto(videoId = "short", title = "T", artist = "A", thumbnailUrl = "https://img/1.jpg")
                )
            )
        }
        assertEquals(HttpStatusCode.BadRequest, like.status)

        val stream = client.get("/api/stream/audio/short")
        assertEquals(HttpStatusCode.BadRequest, stream.status)
    }

    @Test
    fun `playlist import enforces size limits`() = testApplication {
        application { strackthatModule(testConfig(), authHttpClient = mockGoogleHttpClient()) }
        val auth = client.loginViaGoogle()

        val manyTracks = (1..501).map {
            TrackDto(videoId = "dQw4w9WgXcQ", title = "T$it", artist = "A", thumbnailUrl = "https://img/1.jpg")
        }
        val tooMany = client.post("/api/playlists/import") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    ImportPlaylistRequest(name = "Big Mix", createOnYtMusic = false, tracks = manyTracks)
                )
            )
        }
        assertEquals(HttpStatusCode.BadRequest, tooMany.status)

        val longName = client.post("/api/playlists/import") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    ImportPlaylistRequest(
                        name = "x".repeat(201),
                        createOnYtMusic = false,
                        tracks = listOf(TrackDto("dQw4w9WgXcQ", "T", "A", thumbnailUrl = "https://img/1.jpg"))
                    )
                )
            )
        }
        assertEquals(HttpStatusCode.BadRequest, longName.status)

        val longDescription = client.post("/api/playlists/import") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    ImportPlaylistRequest(
                        name = "Long Desc",
                        description = "d".repeat(2001),
                        createOnYtMusic = false,
                        tracks = listOf(TrackDto("dQw4w9WgXcQ", "T", "A", thumbnailUrl = "https://img/1.jpg"))
                    )
                )
            )
        }
        assertEquals(HttpStatusCode.BadRequest, longDescription.status)
    }

    @Test
    fun `playlist import persists spotify playlist`() = testApplication {
        application { strackthatModule(testConfig(), authHttpClient = mockGoogleHttpClient()) }
        val auth = client.loginViaGoogle()

        val importRes = client.post("/api/playlists/import") {
            header(HttpHeaders.Authorization, "Bearer ${auth.sessionToken}")
            contentType(ContentType.Application.Json)
            setBody(
                json.encodeToString(
                    ImportPlaylistRequest(
                        name = "Spotify Gym Mix",
                        createOnYtMusic = false,
                        tracks = listOf(
                            TrackDto("dQw4w9WgXcQ", "Track One", "Artist A", durationMs = 180_000L, thumbnailUrl = "https://img/1.jpg")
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

    companion object {
        private const val TEST_GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com"
        private const val TEST_SESSION_SECRET = "test-secret-key"
        private const val VALID_ID_TOKEN = "valid-id-token"
    }
}