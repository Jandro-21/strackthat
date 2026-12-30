package com.strackthat.config

/**
 * Runtime configuration loaded from environment variables.
 *
 * Security policy:
 * - [sessionSecret] has NO default. Startup fails with IllegalStateException
 *   when SESSION_SECRET is missing or blank, so a weak default secret can
 *   never be used in production.
 * - [googleClientId] stays optional at config level, but auth endpoints must
 *   refuse Google token verification (503) while it is blank.
 */
data class AppConfig(
    val port: Int = System.getenv("PORT")?.toIntOrNull() ?: 8080,
    val host: String = System.getenv("HOST") ?: "0.0.0.0",
    val databaseUrl: String = System.getenv("DATABASE_URL") ?: "jdbc:sqlite:./strackthat.db",
    val googleClientId: String = System.getenv("GOOGLE_CLIENT_ID") ?: "",
    val sessionSecret: String = requireSessionSecretFromEnv()
) {
    companion object {
        fun requireSessionSecretFromEnv(): String {
            val secret = System.getenv("SESSION_SECRET")?.trim()
            if (secret.isNullOrEmpty()) {
                throw IllegalStateException("SESSION_SECRET environment variable is required")
            }
            return secret
        }
    }
}