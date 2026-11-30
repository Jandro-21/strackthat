package com.strackthat.model

import kotlinx.serialization.Serializable

@Serializable
data class TrackDto(
    val videoId: String,
    val title: String,
    val artist: String,
    val album: String? = null,
    val durationMs: Long = 180_000L,
    val thumbnailUrl: String,
    val genre: String? = null,
    val isLiked: Boolean = false
)

@Serializable
data class MixDto(
    val id: String,
    val title: String,
    val subtitle: String,
    val genre: String,
    val accentColor: String,
    val coverUrl: String,
    val tracks: List<TrackDto>
)

@Serializable
data class SwipeCandidateDto(
    val track: TrackDto,
    val previewStartMs: Long,
    val previewDurationMs: Long = 15_000L,
    val streamUrl: String,
    val reason: String
)

@Serializable
enum class SwipeDirection {
    LEFT,  // Match -> adds to "Me gusta"
    RIGHT  // Skip
}

@Serializable
data class SwipeActionRequest(
    val videoId: String,
    val direction: SwipeDirection,
    val track: TrackDto? = null
)

@Serializable
data class SwipeActionResponse(
    val recorded: Boolean,
    val matched: Boolean,
    val syncedToYtMusic: Boolean,
    val message: String
)

@Serializable
data class PlaybackStreamDto(
    val videoId: String,
    val proxyStreamUrl: String,
    val directStreamUrl: String? = null,
    val mimeType: String = "audio/mp4",
    val durationMs: Long,
    val bitrate: Int = 128000
)

@Serializable
data class GoogleAuthRequest(
    val idToken: String? = null,
    val accessToken: String? = null,
    val email: String? = null,
    val displayName: String? = null,
    val avatarUrl: String? = null
)

@Serializable
data class MusicAccountOptionDto(
    val accountId: String,
    val channelTitle: String,
    val handle: String? = null,
    val avatarUrl: String? = null,
    val isDefault: Boolean = false,
    val hasInnerTubeSession: Boolean = false
)

@Serializable
data class AuthResponseDto(
    val sessionToken: String,
    val userId: String,
    val email: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val accounts: List<MusicAccountOptionDto>,
    val activeAccountId: String? = null
)

@Serializable
data class SelectAccountRequest(
    val accountId: String,
    val ytMusicCookie: String? = null,
    val visitorData: String? = null,
    val dataSyncId: String? = null,
    val authUser: String? = null,
    val delegatedSessionId: String? = null
)

@Serializable
data class LinkCookieRequest(
    val cookie: String,
    val accountId: String? = null,
    val visitorData: String? = null,
    val dataSyncId: String? = null,
    val authUser: String? = null,
    val delegatedSessionId: String? = null
)

@Serializable
data class PlaylistDto(
    val id: String,
    val title: String,
    val description: String = "",
    val source: String = "STRACKTHAT",
    val ytPlaylistId: String? = null,
    val trackCount: Int = 0,
    val coverUrl: String? = null,
    val tracks: List<TrackDto> = emptyList()
)

@Serializable
data class ImportPlaylistRequest(
    val name: String,
    val description: String = "Exported from Spotify via Strackthat",
    val source: String = "SPOTIFY",
    val createOnYtMusic: Boolean = true,
    val tracks: List<TrackDto>
)

@Serializable
data class ApiErrorDto(
    val error: String,
    val detail: String? = null
)
