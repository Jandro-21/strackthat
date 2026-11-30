package com.strackthat

import com.strackthat.config.AppConfig
import com.strackthat.db.DatabaseFactory
import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.ApiErrorDto
import com.strackthat.routes.*
import com.strackthat.service.AuthService
import com.strackthat.service.RecommendationService
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import io.ktor.server.application.*
import io.ktor.server.engine.*
import io.ktor.server.netty.*
import io.ktor.server.plugins.calllogging.*
import io.ktor.server.plugins.contentnegotiation.*
import io.ktor.server.plugins.cors.routing.*
import io.ktor.server.plugins.statuspages.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.Json
import org.slf4j.event.Level

fun main() {
    val config = AppConfig()
    embeddedServer(Netty, port = config.port, host = config.host) {
        strackthatModule(config)
    }.start(wait = true)
}

fun Application.strackthatModule(config: AppConfig = AppConfig()) {
    DatabaseFactory.init(config.databaseUrl)

    val repo = MusicRepository()
    val innerTube = InnerTubeClient()
    val authService = AuthService(config, repo, innerTube.httpClient)
    val recommendations = RecommendationService(innerTube, repo)

    install(ContentNegotiation) {
        json(
            Json {
                prettyPrint = false
                ignoreUnknownKeys = true
                encodeDefaults = true
            }
        )
    }

    install(CORS) {
        anyHost()
        allowHeader(HttpHeaders.ContentType)
        allowHeader(HttpHeaders.Authorization)
        allowHeader(HttpHeaders.Range)
        exposeHeader(HttpHeaders.ContentRange)
        exposeHeader(HttpHeaders.AcceptRanges)
        allowMethod(HttpMethod.Options)
        allowMethod(HttpMethod.Get)
        allowMethod(HttpMethod.Post)
        allowMethod(HttpMethod.Put)
        allowMethod(HttpMethod.Delete)
    }

    install(CallLogging) {
        level = Level.INFO
    }

    install(StatusPages) {
        exception<Throwable> { call, cause ->
            call.application.environment.log.error("Unhandled error", cause)
            call.respond(
                HttpStatusCode.InternalServerError,
                ApiErrorDto("Internal server error", cause.message)
            )
        }
    }

    routing {
        get("/health") {
            call.respond(mapOf("status" to "ok", "service" to "strackthat-backend"))
        }
        authRoutes(authService, repo)
        musicRoutes(innerTube, recommendations, repo, authService)
        swipeRoutes(innerTube, recommendations, repo, authService)
        streamRoutes(innerTube, repo, authService)
        playlistRoutes(innerTube, repo, authService)
    }
}
