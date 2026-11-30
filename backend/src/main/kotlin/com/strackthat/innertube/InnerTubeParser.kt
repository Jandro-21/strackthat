package com.strackthat.innertube

import com.strackthat.model.PlaylistDto
import com.strackthat.model.TrackDto
import kotlinx.serialization.json.*

/**
 * Traverses InnerTube JSON structures (WEB_REMIX / ANDROID_MUSIC) to extract tracks, playlists, and mixes.
 */
object InnerTubeParser {

    fun parseUserPlaylists(root: JsonObject): List<PlaylistDto> {
        val playlists = mutableListOf<PlaylistDto>()
        val seenIds = mutableSetOf<String>()

        val twoRowItems = mutableListOf<JsonObject>()
        collectObjectsByKey(root, "musicTwoRowItemRenderer", twoRowItems)
        for (item in twoRowItems) {
            val browseId = item["navigationEndpoint"]?.jsonObject
                ?.get("browseEndpoint")?.jsonObject
                ?.get("browseId")?.jsonPrimitive?.contentOrNull
                ?: continue
            if (!browseId.startsWith("VL") && browseId != "LM") continue
            val cleanId = browseId.removePrefix("VL")
            if (cleanId == "SE" || !seenIds.add(cleanId)) continue

            val title = item["title"]?.textRuns() ?: continue
            val subtitle = item["subtitle"]?.textRuns().orEmpty()
            val cover = extractBestThumbnail(
                item["thumbnailRenderer"]?.jsonObject?.get("musicThumbnailRenderer")?.jsonObject?.get("thumbnail")
            )
            val countMatch = Regex("""(\d+)""").find(subtitle)?.groupValues?.get(1)?.toIntOrNull() ?: 0

            playlists.add(
                PlaylistDto(
                    id = "yt-$cleanId",
                    title = title,
                    description = subtitle.ifBlank { "Playlist de YouTube Music" },
                    source = "YOUTUBE_MUSIC",
                    ytPlaylistId = cleanId,
                    trackCount = countMatch,
                    coverUrl = cover,
                    tracks = emptyList()
                )
            )
        }

        val listItems = mutableListOf<JsonObject>()
        collectObjectsByKey(root, "musicResponsiveListItemRenderer", listItems)
        for (item in listItems) {
            val browseId = item["navigationEndpoint"]?.jsonObject
                ?.get("browseEndpoint")?.jsonObject
                ?.get("browseId")?.jsonPrimitive?.contentOrNull
                ?: continue
            if (!browseId.startsWith("VL") && browseId != "LM") continue
            val cleanId = browseId.removePrefix("VL")
            if (cleanId == "SE" || !seenIds.add(cleanId)) continue

            val flexColumns = item["flexColumns"]?.jsonArray ?: continue
            val title = flexColumns.getOrNull(0)?.jsonObject
                ?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject
                ?.get("text")?.textRuns() ?: continue
            val subtitle = flexColumns.getOrNull(1)?.jsonObject
                ?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject
                ?.get("text")?.textRuns().orEmpty()
            val cover = extractBestThumbnail(
                item["thumbnail"]?.jsonObject?.get("musicThumbnailRenderer")?.jsonObject?.get("thumbnail")
            )
            val countMatch = Regex("""(\d+)""").find(subtitle)?.groupValues?.get(1)?.toIntOrNull() ?: 0

            playlists.add(
                PlaylistDto(
                    id = "yt-$cleanId",
                    title = title,
                    description = subtitle.ifBlank { "Playlist de YouTube Music" },
                    source = "YOUTUBE_MUSIC",
                    ytPlaylistId = cleanId,
                    trackCount = countMatch,
                    coverUrl = cover,
                    tracks = emptyList()
                )
            )
        }

        return playlists
    }

    fun parsePlaylistTracks(root: JsonObject): List<TrackDto> {
        val results = mutableListOf<TrackDto>()
        collectResponsiveItems(root, results)
        return results.distinctBy { it.videoId }
    }

    fun parseSearchSongs(root: JsonObject): List<TrackDto> {
        val results = mutableListOf<TrackDto>()
        collectResponsiveItems(root, results)
        return results.distinctBy { it.videoId }
    }

    fun parseHomeSections(root: JsonObject): List<Pair<String, List<TrackDto>>> {
        val sections = mutableListOf<Pair<String, List<TrackDto>>>()
        val shelves = mutableListOf<JsonObject>()
        collectObjectsByKey(root, "musicCarouselShelfRenderer", shelves)
        collectObjectsByKey(root, "musicShelfRenderer", shelves)

        for (shelf in shelves) {
            val headerTitle = shelf["header"]
                ?.jsonObject?.get("musicCarouselShelfBasicHeaderRenderer")
                ?.jsonObject?.get("title")?.textRuns()
                ?: shelf["title"]?.textRuns()
                ?: continue

            val tracks = mutableListOf<TrackDto>()
            val contents = shelf["contents"]?.jsonArray ?: continue
            for (item in contents) {
                val obj = item.jsonObject
                obj["musicResponsiveListItemRenderer"]?.jsonObject?.let {
                    parseResponsiveItem(it)?.let(tracks::add)
                }
                obj["musicTwoRowItemRenderer"]?.jsonObject?.let {
                    parseTwoRowItem(it)?.let(tracks::add)
                }
            }
            if (tracks.isNotEmpty()) {
                sections.add(headerTitle to tracks.distinctBy { it.videoId })
            }
        }
        return sections
    }

    fun parseNextRadio(root: JsonObject): List<TrackDto> {
        val results = mutableListOf<TrackDto>()
        val panels = mutableListOf<JsonObject>()
        collectObjectsByKey(root, "playlistPanelVideoRenderer", panels)
        for (panel in panels) {
            val videoId = panel["videoId"]?.jsonPrimitive?.contentOrNull ?: continue
            val title = panel["title"]?.textRuns() ?: continue
            val artist = panel["shortBylineText"]?.textRuns()
                ?: panel["longBylineText"]?.textRuns()
                ?: "Unknown Artist"
            val durationMs = parseDurationTextMs(panel["lengthText"]?.textRuns()) ?: 180_000L
            val thumb = extractBestThumbnail(panel["thumbnail"])
                ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
            results.add(
                TrackDto(
                    videoId = videoId,
                    title = title,
                    artist = artist,
                    durationMs = durationMs,
                    thumbnailUrl = thumb
                )
            )
        }
        return results.distinctBy { it.videoId }
    }

    private fun collectResponsiveItems(element: JsonElement, out: MutableList<TrackDto>) {
        when (element) {
            is JsonObject -> {
                element["musicResponsiveListItemRenderer"]?.jsonObject?.let { item ->
                    parseResponsiveItem(item)?.let(out::add)
                }
                element.values.forEach { collectResponsiveItems(it, out) }
            }
            is JsonArray -> element.forEach { collectResponsiveItems(it, out) }
            else -> Unit
        }
    }

    private fun parseResponsiveItem(item: JsonObject): TrackDto? {
        val videoId = item["playlistItemData"]?.jsonObject?.get("videoId")?.jsonPrimitive?.contentOrNull
            ?: item["overlay"]?.jsonObject
                ?.get("musicItemThumbnailOverlayRenderer")?.jsonObject
                ?.get("content")?.jsonObject
                ?.get("musicPlayButtonRenderer")?.jsonObject
                ?.get("playNavigationEndpoint")?.jsonObject
                ?.get("watchEndpoint")?.jsonObject
                ?.get("videoId")?.jsonPrimitive?.contentOrNull
            ?: return null

        val flexColumns = item["flexColumns"]?.jsonArray ?: return null
        val title = flexColumns.getOrNull(0)?.jsonObject
            ?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject
            ?.get("text")?.textRuns() ?: return null

        val subtitleParts = flexColumns.getOrNull(1)?.jsonObject
            ?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject
            ?.get("text")?.jsonObject?.get("runs")?.jsonArray
            ?.mapNotNull { it.jsonObject["text"]?.jsonPrimitive?.contentOrNull }
            ?.filter { it.isNotBlank() && it != " • " && it != "•" }
            ?: emptyList()

        val artist = subtitleParts.firstOrNull { !looksLikeDuration(it) && !it.endsWith("plays") } ?: "YouTube Music"
        val durationStr = subtitleParts.lastOrNull { looksLikeDuration(it) }
        val durationMs = parseDurationTextMs(durationStr) ?: 195_000L

        val thumb = extractBestThumbnail(
            item["thumbnail"]?.jsonObject?.get("musicThumbnailRenderer")?.jsonObject?.get("thumbnail")
        ) ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"

        return TrackDto(
            videoId = videoId,
            title = title,
            artist = artist,
            durationMs = durationMs,
            thumbnailUrl = thumb
        )
    }

    private fun parseTwoRowItem(item: JsonObject): TrackDto? {
        val videoId = item["navigationEndpoint"]?.jsonObject
            ?.get("watchEndpoint")?.jsonObject
            ?.get("videoId")?.jsonPrimitive?.contentOrNull
            ?: return null
        val title = item["title"]?.textRuns() ?: return null
        val artist = item["subtitle"]?.textRuns()?.split("•")?.lastOrNull()?.trim() ?: "YouTube Music"
        val thumb = extractBestThumbnail(
            item["thumbnailRenderer"]?.jsonObject?.get("musicThumbnailRenderer")?.jsonObject?.get("thumbnail")
        ) ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"

        return TrackDto(
            videoId = videoId,
            title = title,
            artist = artist,
            durationMs = 190_000L,
            thumbnailUrl = thumb
        )
    }

    private fun collectObjectsByKey(element: JsonElement, key: String, out: MutableList<JsonObject>) {
        when (element) {
            is JsonObject -> {
                element[key]?.jsonObject?.let(out::add)
                element.values.forEach { collectObjectsByKey(it, key, out) }
            }
            is JsonArray -> element.forEach { collectObjectsByKey(it, key, out) }
            else -> Unit
        }
    }

    private fun extractBestThumbnail(thumbnailObj: JsonElement?): String? {
        val thumbs = thumbnailObj?.jsonObject?.get("thumbnails")?.jsonArray ?: return null
        return thumbs.lastOrNull()?.jsonObject?.get("url")?.jsonPrimitive?.contentOrNull
    }

    private fun JsonElement.textRuns(): String? {
        val obj = this as? JsonObject ?: return null
        obj["simpleText"]?.jsonPrimitive?.contentOrNull?.let { return it }
        val runs = obj["runs"]?.jsonArray ?: return null
        return runs.mapNotNull { it.jsonObject["text"]?.jsonPrimitive?.contentOrNull }
            .joinToString("")
            .takeIf { it.isNotBlank() }
    }

    private fun looksLikeDuration(text: String): Boolean =
        Regex("^\\d{1,2}:\\d{2}(:\\d{2})?$").matches(text.trim())

    fun parseDurationTextMs(text: String?): Long? {
        if (text.isNullOrBlank()) return null
        val parts = text.trim().split(":").mapNotNull { it.toLongOrNull() }
        return when (parts.size) {
            2 -> (parts[0] * 60 + parts[1]) * 1000L
            3 -> (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000L
            else -> null
        }
    }
}
