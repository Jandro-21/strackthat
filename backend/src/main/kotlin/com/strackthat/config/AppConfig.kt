package com.strackthat.config

/**
 * Runtime configuration loaded from environment variables with safe local defaults.
 */
data class AppConfig(
    val port: Int = System.getenv("PORT")?.toIntOrNull() ?: 8080,
    val host: String = System.getenv("HOST") ?: "0.0.0.0",
    val databaseUrl: String = System.getenv("DATABASE_URL") ?: "jdbc:sqlite:./strackthat.db",
    val googleClientId: String = System.getenv("GOOGLE_CLIENT_ID") ?: "",
    val sessionSecret: String = System.getenv("SESSION_SECRET") ?: "strackthat-dev-secret-change-in-prod"
)
