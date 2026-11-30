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

    suspend fun getDailyMixes(userId: String): List<MixDto> = coroutineScope {
        val session = repo.getActiveSession(userId)
        val seeds = repo.getTopSeeds(userId, limit = 3)
        val likedIds = repo.getLikedTracks(userId).map { it.videoId }.toSet()

        val mixes = mutableListOf<MixDto>()

        // 1. Fetch YouTube Music Home sections when available
        val homeSections = innerTube.getHomeSections(session).take(2)
        homeSections.forEachIndexed { idx, (title, tracks) ->
            val enriched = tracks.take(12).map { it.copy(isLiked = it.videoId in likedIds) }
            if (enriched.isNotEmpty()) {
                mixes.add(
                    MixDto(
                        id = "yt-home-$idx",
                        title = title,
                        subtitle = "Desde tu feed de YouTube Music",
                        genre = "Para ti",
                        accentColor = accentPalette[idx % accentPalette.size],
                        coverUrl = enriched.first().thumbnailUrl,
                        tracks = enriched
                    )
                )
            }
        }

        // 2. Personalized Daily Mixes from user's top artists/genres + curated genre mixes
        val queries = (seeds.mapIndexed { idx, seed ->
            Triple("Mix Diario #${idx + 1}", "Inspirado en $seed", seed)
        } + defaultGenres.mapIndexed { idx, (label, query) ->
            Triple("Mix $label", "Géneros afines a tu perfil", query)
        }).take(5)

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
                    accentColor = accentPalette[(idx + homeSections.size) % accentPalette.size],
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

    suspend fun getSwipeDeck(userId: String, limit: Int = 15, genreFilter: String? = null): List<SwipeCandidateDto> {
        val session = repo.getActiveSession(userId)
        val swipedIds = repo.getSwipedVideoIds(userId)
        val likedTracks = repo.getLikedTracks(userId)
        val seeds = repo.getTopSeeds(userId, limit = 3)

        val candidates = mutableListOf<Pair<TrackDto, String>>()

        // Seed radio from user's most recent Match if no explicit genre filter
        if (genreFilter.isNullOrBlank() && likedTracks.isNotEmpty()) {
            val anchor = likedTracks.first()
            val radio = innerTube.getRadioNext(anchor.videoId, session)
            radio.forEach { t ->
                candidates.add(t.copy(genre = anchor.genre ?: "Recomendado") to "Similar a ${anchor.title}")
            }
        }

        val searchQueries = buildList {
            if (!genreFilter.isNullOrBlank()) {
                add(genreFilter)
            } else {
                addAll(seeds)
                add("top songs trending music")
                add("indie electronic pop discovery")
            }
        }.distinct().take(3)

        for (q in searchQueries) {
            val found = innerTube.searchSongs(q, session)
            found.forEach { t ->
                candidates.add(t.copy(genre = genreFilter ?: labelFromQuery(q)) to "Radar: ${labelFromQuery(q)}")
            }
        }

        val filtered = candidates
            .distinctBy { it.first.videoId }
            .filter { it.first.videoId !in swipedIds }
            .take(limit)

        val finalPool = if (filtered.isNotEmpty()) filtered else {
            fallbackTracks().filter { it.videoId !in swipedIds }.map { it to "Selección Strackthat" }
        }

        return finalPool.map { (track, reason) ->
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
