package com.strackthat.service

import com.strackthat.db.MusicRepository
import com.strackthat.innertube.InnerTubeClient
import com.strackthat.model.MixDto
import com.strackthat.model.SwipeCandidateDto
import com.strackthat.model.TrackDto
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlin.random.Random

/**
 * Generates personalized Daily Mixes ("Mixes diarios") and Tinder-style 15s Swipe decks
 * using InnerTube recommendations, user listening history, and past left-swipe matches.
 */
class RecommendationService(
    private val innerTube: InnerTubeClient,
    private val repo: MusicRepository
) {
    private val defaultGenres = listOf(
        "Synthwave & Electronic" to "electronic synthwave indie dance",
        "Indie & Alt Rock" to "indie rock alternative hits",
        "Urban & Trap" to "urbano latin trap hip hop",
        "Lo-Fi & Chill Beats" to "lofi chill beats instrumental"
    )

    private val accentPalette = listOf("#C8FF00", "#FF4D8D", "#00E5FF", "#FFE600")

    /** Daily Mixes for [userId]; anonymous callers (null) get unpersonalized mixes. */
    suspend fun getDailyMixes(userId: String?): List<MixDto> = coroutineScope {
        val session = repo.getActiveSession(userId)
        val seeds = repo.getTopSeeds(userId, limit = 5)
        val localLiked = repo.getLikedTracks(userId)

        val homeDeferred = async { innerTube.getHomeSections(session) }
        val ytLikedDeferred = async {
            if (!session.cookie.isNullOrBlank() || !session.oauthAccessToken.isNullOrBlank()) {
                innerTube.getLikedVideos(session)
            } else emptyList()
        }

        val rawHome = homeDeferred.await()
        val ytLiked = ytLikedDeferred.await()
        val allLiked = (localLiked + ytLiked).distinctBy { it.videoId }
        val likedIds = allLiked.map { it.videoId }.toSet()

        val mixes = mutableListOf<MixDto>()

        // 1. Real YouTube Music Home sections from the user's account cookies
        val homeSections = rawHome.take(4)
        homeSections.forEachIndexed { idx, (title, tracks) ->
            val enriched = tracks.take(14).map { it.copy(isLiked = it.videoId in likedIds) }
            if (enriched.isNotEmpty()) {
                mixes.add(
                    MixDto(
                        id = "yt-home-$idx",
                        title = title,
                        subtitle = if (!session.cookie.isNullOrBlank()) "Sincronizado de tu cuenta YT Music" else "Tendencias YouTube Music",
                        genre = "Para ti",
                        accentColor = accentPalette[idx % accentPalette.size],
                        coverUrl = enriched.first().thumbnailUrl,
                        tracks = enriched
                    )
                )
            }
        }

        // 2. Personalized radio mixes anchored on liked songs (YT Music + Strackthat)
        val radioAnchors = pickRandomSeeds(allLiked, 3)
        val radioMixes = radioAnchors.mapIndexed { idx, anchor ->
            async {
                val radio = innerTube.getRadioNext(anchor.videoId, session)
                    .filter { it.videoId != anchor.videoId }
                    .take(12)
                    .map { it.copy(genre = anchor.genre ?: anchor.artist, isLiked = it.videoId in likedIds) }
                if (radio.isEmpty()) null
                else MixDto(
                    id = "radio-mix-$idx",
                    title = "Radio ${anchor.artist}",
                    subtitle = "Basado en tu Me gusta: ${anchor.title}",
                    genre = anchor.artist,
                    accentColor = accentPalette[(idx + mixes.size) % accentPalette.size],
                    coverUrl = radio.first().thumbnailUrl,
                    tracks = radio
                )
            }
        }.awaitAll().filterNotNull()
        mixes.addAll(radioMixes)

        // 3. Personalized Daily Mixes from user's favorite artists/seeds + fallback curated genres
        val likedArtists = allLiked.map { it.artist }.filter { it.isNotBlank() && it != "YouTube Music" }.distinct().take(3)
        val personalQueries = likedArtists.map { artist ->
            Triple("Esenciales $artist", "Inspirado en tus artistas favoritos", "$artist top songs")
        } + seeds.map { seed ->
            Triple("Radar ${labelFromQuery(seed)}", "Según tu historial reciente", seed)
        }

        val remainingSlots = (6 - mixes.size).coerceAtLeast(0)
        val queries = if (personalQueries.isNotEmpty()) {
            personalQueries.take(remainingSlots.coerceAtLeast(2))
        } else {
            defaultGenres.take(remainingSlots.coerceAtLeast(3)).map { (label, query) ->
                Triple("Mix $label", "Géneros para descubrir", query)
            }
        }

        val fetchedMixes = queries.mapIndexed { idx, (title, subtitle, query) ->
            async {
                val tracks = innerTube.searchSongs(query, session)
                    .take(10)
                    .map { it.copy(genre = labelFromQuery(query), isLiked = it.videoId in likedIds) }
                if (tracks.isEmpty()) null
                else MixDto(
                    id = "daily-mix-$idx",
                    title = title,
                    subtitle = subtitle,
                    genre = labelFromQuery(query),
                    accentColor = accentPalette[(idx + mixes.size) % accentPalette.size],
                    coverUrl = tracks.first().thumbnailUrl,
                    tracks = tracks
                )
            }
        }.awaitAll().filterNotNull()

        mixes.addAll(fetchedMixes)

        if (mixes.isEmpty()) {
            return@coroutineScope fallbackMixes(likedIds)
        }
        mixes
    }

    /** Swipe deck for [userId]; anonymous callers (null) get unpersonalized candidates. */
    suspend fun getSwipeDeck(userId: String?, limit: Int = 15, genreFilter: String? = null): List<SwipeCandidateDto> = coroutineScope {
        val session = repo.getActiveSession(userId)
        val swipedIds = repo.getSwipedVideoIds(userId)
        val localLiked = repo.getLikedTracks(userId)
        val seeds = repo.getTopSeeds(userId, limit = 5)

        val ytLiked = if (genreFilter.isNullOrBlank() && (!session.cookie.isNullOrBlank() || !session.oauthAccessToken.isNullOrBlank())) {
            innerTube.getLikedVideos(session)
        } else emptyList()
        val homeSections = if (genreFilter.isNullOrBlank()) innerTube.getHomeSections(session) else emptyList()

        val allLiked = (localLiked + ytLiked).distinctBy { it.videoId }
        val likedIds = allLiked.map { it.videoId }.toSet()
        val buckets = mutableListOf<List<Pair<TrackDto, String>>>()

        if (genreFilter.isNullOrBlank()) {
            val anchors = pickRandomSeeds(allLiked, 3)
            val radios = anchors.map { anchor ->
                async {
                    innerTube.getRadioNext(anchor.videoId, session).map { t ->
                        t.copy(genre = anchor.genre ?: anchor.artist) to "Porque te gusta ${anchor.artist}"
                    }
                }
            }.awaitAll()
            radios.filter { it.isNotEmpty() }.forEach { buckets.add(it) }

            homeSections.take(3).forEach { (secTitle, secTracks) ->
                if (secTracks.isNotEmpty()) {
                    buckets.add(secTracks.map { t -> t.copy(genre = secTitle) to "Tu feed YT Music: $secTitle" })
                }
            }
        }

        val likedArtists = allLiked.map { it.artist }.filter { it.isNotBlank() && it != "YouTube Music" }.distinct()
        val searchQueries = buildList {
            if (!genreFilter.isNullOrBlank()) {
                add(genreFilter)
            } else {
                addAll(likedArtists.take(2))
                addAll(seeds)
                if (allLiked.isEmpty() && homeSections.isEmpty()) {
                    add("top songs trending music")
                    add("indie electronic pop discovery")
                }
            }
        }.distinct().take(3)

        val searchBatches = searchQueries.map { q ->
            async {
                innerTube.searchSongs(q, session).map { t ->
                    val reason = when {
                        !genreFilter.isNullOrBlank() -> "Género: $genreFilter"
                        q in likedArtists -> "Afín a $q"
                        else -> "Radar: ${labelFromQuery(q)}"
                    }
                    t.copy(genre = genreFilter ?: labelFromQuery(q)) to reason
                }
            }
        }.awaitAll()
        searchBatches.filter { it.isNotEmpty() }.forEach { buckets.add(it) }

        val interleaved = mutableListOf<Pair<TrackDto, String>>()
        val maxLen = buckets.maxOfOrNull { it.size } ?: 0
        for (i in 0 until maxLen) {
            for (b in buckets) {
                if (i < b.size) interleaved.add(b[i])
            }
        }

        val filtered = interleaved
            .distinctBy { it.first.videoId }
            .filter { it.first.videoId !in swipedIds && it.first.videoId !in likedIds }
            .take(limit)

        val finalPool = if (filtered.isNotEmpty()) filtered else {
            fallbackTracks().filter { it.videoId !in swipedIds }.map { it to "Selección Strackthat" }
        }

        finalPool.map { (track, reason) ->
            val previewStart = computeRandomPreviewStartMs(track.durationMs)
            SwipeCandidateDto(
                track = track,
                previewStartMs = previewStart,
                previewDurationMs = 15_000L,
                streamUrl = "/api/stream/audio/${track.videoId}",
                reason = reason
            )
        }
    }

    private fun pickRandomSeeds(tracks: List<TrackDto>, count: Int): List<TrackDto> {
        if (tracks.size <= count) return tracks
        val remaining = tracks.toMutableList()
        val picked = mutableListOf(remaining.removeAt(0))
        while (picked.size < count && remaining.isNotEmpty()) {
            val idx = Random.nextInt(minOf(remaining.size, 15))
            picked.add(remaining.removeAt(idx))
        }
        return picked
    }

    /**
     * Picks a random 15-second preview window between 15% and 70% of the song's duration
     * so users hear a representative hook rather than intro silence or outro fade.
     */
    fun computeRandomPreviewStartMs(durationMs: Long, previewLengthMs: Long = 15_000L): Long {
        if (durationMs <= previewLengthMs + 5_000L) return 0L
        val minStart = (durationMs * 0.15).toLong()
        val maxStart = ((durationMs * 0.70).toLong()).coerceAtMost(durationMs - previewLengthMs)
        if (maxStart <= minStart) return 0L
        return Random.nextLong(minStart, maxStart)
    }

    private fun labelFromQuery(query: String): String =
        query.split(" ").take(2).joinToString(" ").replaceFirstChar { it.uppercase() }

    private fun fallbackTracks(): List<TrackDto> = listOf(
        TrackDto("dQw4w9WgXcQ", "Never Gonna Give You Up", "Rick Astley", "Whenever You Need Somebody", 213_000L, "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg", "Pop Classics"),
        TrackDto("5qap5aO4i9A", "lofi hip hop radio", "Lofi Girl", "Beats to Relax", 240_000L, "https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg", "Lo-Fi"),
        TrackDto("kJQP7kiw5Fk", "Despacito", "Luis Fonsi ft. Daddy Yankee", "Vida", 281_000L, "https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg", "Urban"),
        TrackDto("fJ9rUzIMcZQ", "Bohemian Rhapsody", "Queen", "A Night at the Opera", 354_000L, "https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg", "Rock")
    )

    private fun fallbackMixes(likedIds: Set<String>): List<MixDto> {
        val tracks = fallbackTracks().map { it.copy(isLiked = it.videoId in likedIds) }
        return listOf(
            MixDto(
                id = "mix-offline-1",
                title = "Mix Diario #1",
                subtitle = "Selección inicial Strackthat",
                genre = "Mix Variado",
                accentColor = "#C8FF00",
                coverUrl = tracks.first().thumbnailUrl,
                tracks = tracks
            )
        )
    }
}
