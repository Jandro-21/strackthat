package com.strackthat.db

import com.strackthat.model.MusicAccountOptionDto
import com.strackthat.model.PlaylistDto
import com.strackthat.model.SwipeDirection
import com.strackthat.model.TrackDto
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.transactions.transaction
import java.util.UUID

object UsersTable : Table("users") {
    val id = varchar("id", 64)
    val email = varchar("email", 255).uniqueIndex()
    val displayName = varchar("display_name", 255)
    val avatarUrl = varchar("avatar_url", 1024).nullable()
    val activeAccountId = varchar("active_account_id", 128).nullable()
    val createdAt = long("created_at")
    override val primaryKey = PrimaryKey(id)
}

object MusicAccountsTable : Table("music_accounts") {
    val id = varchar("id", 128)
    val userId = varchar("user_id", 64).references(UsersTable.id)
    val channelTitle = varchar("channel_title", 255)
    val handle = varchar("handle", 128).nullable()
    val avatarUrl = varchar("avatar_url", 1024).nullable()
    val isDefault = bool("is_default").default(false)
    val ytMusicCookie = text("yt_music_cookie").nullable()
    val oauthAccessToken = text("oauth_access_token").nullable()
    val visitorData = text("visitor_data").nullable()
    val dataSyncId = text("data_sync_id").nullable()
    val authUser = varchar("auth_user", 16).nullable()
    val delegatedSessionId = text("delegated_session_id").nullable()
    override val primaryKey = PrimaryKey(id)
}

data class AccountSession(
    val cookie: String? = null,
    val oauthAccessToken: String? = null,
    val visitorData: String? = null,
    val dataSyncId: String? = null,
    val authUser: String = "0",
    val delegatedSessionId: String? = null
)

object LikedTracksTable : Table("liked_tracks") {
    val userId = varchar("user_id", 64).references(UsersTable.id)
    val videoId = varchar("video_id", 32)
    val title = varchar("title", 512)
    val artist = varchar("artist", 255)
    val album = varchar("album", 255).nullable()
    val durationMs = long("duration_ms")
    val thumbnailUrl = varchar("thumbnail_url", 1024)
    val genre = varchar("genre", 128).nullable()
    val likedAt = long("liked_at")
    override val primaryKey = PrimaryKey(userId, videoId)
}

object SwipeHistoryTable : Table("swipe_history") {
    val userId = varchar("user_id", 64).references(UsersTable.id)
    val videoId = varchar("video_id", 32)
    val direction = varchar("direction", 16)
    val genre = varchar("genre", 128).nullable()
    val artist = varchar("artist", 255).nullable()
    val swipedAt = long("swiped_at")
    override val primaryKey = PrimaryKey(userId, videoId)
}

object ListeningHistoryTable : Table("listening_history") {
    val id = varchar("id", 64)
    val userId = varchar("user_id", 64).references(UsersTable.id)
    val videoId = varchar("video_id", 32)
    val title = varchar("title", 512)
    val artist = varchar("artist", 255)
    val genre = varchar("genre", 128).nullable()
    val playedAt = long("played_at")
    override val primaryKey = PrimaryKey(id)
}

object PlaylistsTable : Table("playlists") {
    val id = varchar("id", 64)
    val userId = varchar("user_id", 64).references(UsersTable.id)
    val title = varchar("title", 255)
    val description = text("description")
    val originSource = varchar("source", 32)
    val ytPlaylistId = varchar("yt_playlist_id", 128).nullable()
    val coverUrl = varchar("cover_url", 1024).nullable()
    val createdAt = long("created_at")
    override val primaryKey = PrimaryKey(id)
}

object PlaylistTracksTable : Table("playlist_tracks") {
    val playlistId = varchar("playlist_id", 64).references(PlaylistsTable.id)
    val position = integer("position")
    val videoId = varchar("video_id", 32)
    val title = varchar("title", 512)
    val artist = varchar("artist", 255)
    val album = varchar("album", 255).nullable()
    val durationMs = long("duration_ms")
    val thumbnailUrl = varchar("thumbnail_url", 1024)
    override val primaryKey = PrimaryKey(playlistId, position)
}

object DatabaseFactory {
    private var dataSource: HikariDataSource? = null

    fun init(jdbcUrl: String) {
        dataSource?.close()
        val config = HikariConfig().apply {
            this.jdbcUrl = jdbcUrl
            driverClassName = if (jdbcUrl.startsWith("jdbc:sqlite:")) "org.sqlite.JDBC" else "org.postgresql.Driver"
            maximumPoolSize = if (jdbcUrl.startsWith("jdbc:sqlite:")) 1 else 8
            isAutoCommit = false
            transactionIsolation = "TRANSACTION_SERIALIZABLE"
        }
        val ds = HikariDataSource(config)
        dataSource = ds
        Database.connect(ds)
        transaction {
            SchemaUtils.create(
                UsersTable,
                MusicAccountsTable,
                LikedTracksTable,
                SwipeHistoryTable,
                ListeningHistoryTable,
                PlaylistsTable,
                PlaylistTracksTable
            )
            // Safe column additions for existing local SQLite databases
            listOf(
                "ALTER TABLE music_accounts ADD COLUMN visitor_data TEXT",
                "ALTER TABLE music_accounts ADD COLUMN data_sync_id TEXT",
                "ALTER TABLE music_accounts ADD COLUMN auth_user VARCHAR(16)",
                "ALTER TABLE music_accounts ADD COLUMN delegated_session_id TEXT"
            ).forEach { ddl ->
                runCatching { exec(ddl) }
            }
        }
    }

    fun close() {
        dataSource?.close()
        dataSource = null
    }
}

class MusicRepository {

    fun upsertUser(email: String, displayName: String, avatarUrl: String?): String = transaction {
        val existing = UsersTable.selectAll().where { UsersTable.email eq email }.singleOrNull()
        if (existing != null) {
            val uid = existing[UsersTable.id]
            UsersTable.update({ UsersTable.id eq uid }) {
                it[UsersTable.displayName] = displayName
                if (avatarUrl != null) it[UsersTable.avatarUrl] = avatarUrl
            }
            uid
        } else {
            val uid = UUID.randomUUID().toString()
            UsersTable.insert {
                it[id] = uid
                it[UsersTable.email] = email
                it[UsersTable.displayName] = displayName
                it[UsersTable.avatarUrl] = avatarUrl
                it[createdAt] = System.currentTimeMillis()
            }
            uid
        }
    }

    fun upsertAccounts(userId: String, accounts: List<MusicAccountOptionDto>, oauthToken: String?) = transaction {
        accounts.forEach { acc ->
            val existing = MusicAccountsTable.selectAll().where { MusicAccountsTable.id eq acc.accountId }.singleOrNull()
            if (existing == null) {
                MusicAccountsTable.insert {
                    it[id] = acc.accountId
                    it[MusicAccountsTable.userId] = userId
                    it[channelTitle] = acc.channelTitle
                    it[handle] = acc.handle
                    it[avatarUrl] = acc.avatarUrl
                    it[isDefault] = acc.isDefault
                    it[oauthAccessToken] = oauthToken
                }
            } else {
                MusicAccountsTable.update({ MusicAccountsTable.id eq acc.accountId }) {
                    it[channelTitle] = acc.channelTitle
                    it[handle] = acc.handle
                    it[avatarUrl] = acc.avatarUrl
                    it[isDefault] = acc.isDefault
                    if (oauthToken != null) it[oauthAccessToken] = oauthToken
                }
            }
        }
        val currentActive = UsersTable.selectAll().where { UsersTable.id eq userId }.singleOrNull()?.get(UsersTable.activeAccountId)
        if (currentActive == null && accounts.isNotEmpty()) {
            val defaultId = accounts.firstOrNull { it.isDefault }?.accountId ?: accounts.first().accountId
            UsersTable.update({ UsersTable.id eq userId }) {
                it[activeAccountId] = defaultId
            }
        }
    }

    fun getUserAccounts(userId: String): Pair<String?, List<MusicAccountOptionDto>> = transaction {
        val active = UsersTable.selectAll().where { UsersTable.id eq userId }.singleOrNull()?.get(UsersTable.activeAccountId)
        val list = MusicAccountsTable.selectAll().where { MusicAccountsTable.userId eq userId }.map { row ->
            MusicAccountOptionDto(
                accountId = row[MusicAccountsTable.id],
                channelTitle = row[MusicAccountsTable.channelTitle],
                handle = row[MusicAccountsTable.handle],
                avatarUrl = row[MusicAccountsTable.avatarUrl],
                isDefault = row[MusicAccountsTable.isDefault],
                hasInnerTubeSession = !row[MusicAccountsTable.ytMusicCookie].isNullOrBlank() ||
                    !row[MusicAccountsTable.oauthAccessToken].isNullOrBlank()
            )
        }
        active to list
    }

    fun selectAccount(
        userId: String,
        accountId: String,
        ytMusicCookie: String?,
        visitorData: String? = null,
        dataSyncId: String? = null,
        authUser: String? = null,
        delegatedSessionId: String? = null
    ): Boolean = transaction {
        val exists = MusicAccountsTable.selectAll()
            .where { (MusicAccountsTable.id eq accountId) and (MusicAccountsTable.userId eq userId) }
            .any()
        if (!exists) return@transaction false

        UsersTable.update({ UsersTable.id eq userId }) {
            it[activeAccountId] = accountId
        }
        if (!ytMusicCookie.isNullOrBlank()) {
            MusicAccountsTable.update({ MusicAccountsTable.id eq accountId }) {
                it[MusicAccountsTable.ytMusicCookie] = ytMusicCookie
                if (!visitorData.isNullOrBlank()) it[MusicAccountsTable.visitorData] = visitorData
                if (!dataSyncId.isNullOrBlank()) it[MusicAccountsTable.dataSyncId] = dataSyncId
                if (!authUser.isNullOrBlank()) it[MusicAccountsTable.authUser] = authUser
                if (!delegatedSessionId.isNullOrBlank()) it[MusicAccountsTable.delegatedSessionId] = delegatedSessionId
            }
        }
        true
    }

    fun updateInnerTubeCookie(
        userId: String,
        accountId: String?,
        cookie: String,
        visitorData: String? = null,
        dataSyncId: String? = null,
        authUser: String? = null,
        delegatedSessionId: String? = null
    ): Boolean = transaction {
        val targetId = accountId ?: UsersTable.selectAll()
            .where { UsersTable.id eq userId }
            .singleOrNull()
            ?.get(UsersTable.activeAccountId)
            ?: return@transaction false

        val updated = MusicAccountsTable.update({
            (MusicAccountsTable.id eq targetId) and (MusicAccountsTable.userId eq userId)
        }) {
            it[ytMusicCookie] = cookie
            if (!visitorData.isNullOrBlank()) it[MusicAccountsTable.visitorData] = visitorData
            if (!dataSyncId.isNullOrBlank()) it[MusicAccountsTable.dataSyncId] = dataSyncId
            if (!authUser.isNullOrBlank()) it[MusicAccountsTable.authUser] = authUser
            if (!delegatedSessionId.isNullOrBlank()) it[MusicAccountsTable.delegatedSessionId] = delegatedSessionId
        }
        updated > 0
    }

    fun getActiveCookie(userId: String): String? = getActiveSession(userId).cookie

    /**
     * Resolves the active YT Music session for [userId]. Anonymous callers (null)
     * get an empty session: no cookies, no OAuth token, public InnerTube requests only.
     */
    fun getActiveSession(userId: String?): AccountSession {
        if (userId == null) return AccountSession()
        return transaction {
            val activeId = UsersTable.selectAll().where { UsersTable.id eq userId }
                .singleOrNull()?.get(UsersTable.activeAccountId) ?: return@transaction AccountSession()
            val row = MusicAccountsTable.selectAll().where { MusicAccountsTable.id eq activeId }
                .singleOrNull() ?: return@transaction AccountSession()
            AccountSession(
                cookie = row[MusicAccountsTable.ytMusicCookie],
                oauthAccessToken = row[MusicAccountsTable.oauthAccessToken],
                visitorData = row[MusicAccountsTable.visitorData],
                dataSyncId = row[MusicAccountsTable.dataSyncId],
                authUser = row[MusicAccountsTable.authUser] ?: "0",
                delegatedSessionId = row[MusicAccountsTable.delegatedSessionId]
            )
        }
    }

    fun recordSwipe(userId: String, direction: SwipeDirection, track: TrackDto) = transaction {
        val now = System.currentTimeMillis()
        SwipeHistoryTable.upsert {
            it[SwipeHistoryTable.userId] = userId
            it[videoId] = track.videoId
            it[SwipeHistoryTable.direction] = direction.name
            it[genre] = track.genre
            it[artist] = track.artist
            it[swipedAt] = now
        }
        if (direction == SwipeDirection.LEFT) {
            LikedTracksTable.upsert {
                it[LikedTracksTable.userId] = userId
                it[videoId] = track.videoId
                it[title] = track.title
                it[artist] = track.artist
                it[album] = track.album
                it[durationMs] = track.durationMs
                it[thumbnailUrl] = track.thumbnailUrl
                it[genre] = track.genre
                it[likedAt] = now
            }
        }
    }

    fun getSwipedVideoIds(userId: String?): Set<String> = transaction {
        if (userId == null) return@transaction emptySet()
        SwipeHistoryTable.selectAll().where { SwipeHistoryTable.userId eq userId }
            .map { it[SwipeHistoryTable.videoId] }
            .toSet()
    }

    fun unlikeTrack(userId: String, videoId: String) = transaction {
        LikedTracksTable.deleteWhere {
            (LikedTracksTable.userId eq userId) and (LikedTracksTable.videoId eq videoId)
        }
        SwipeHistoryTable.update({
            (SwipeHistoryTable.userId eq userId) and
                (SwipeHistoryTable.videoId eq videoId) and
                (SwipeHistoryTable.direction eq SwipeDirection.LEFT.name)
        }) {
            it[direction] = SwipeDirection.RIGHT.name
        }
    }

    fun getLikedTracks(userId: String?): List<TrackDto> = transaction {
        if (userId == null) return@transaction emptyList()
        LikedTracksTable.selectAll()
            .where { LikedTracksTable.userId eq userId }
            .orderBy(LikedTracksTable.likedAt, SortOrder.DESC)
            .map {
                TrackDto(
                    videoId = it[LikedTracksTable.videoId],
                    title = it[LikedTracksTable.title],
                    artist = it[LikedTracksTable.artist],
                    album = it[LikedTracksTable.album],
                    durationMs = it[LikedTracksTable.durationMs],
                    thumbnailUrl = it[LikedTracksTable.thumbnailUrl],
                    genre = it[LikedTracksTable.genre],
                    isLiked = true
                )
            }
    }

    fun recordPlay(userId: String, track: TrackDto) = transaction {
        ListeningHistoryTable.insert {
            it[id] = UUID.randomUUID().toString()
            it[ListeningHistoryTable.userId] = userId
            it[videoId] = track.videoId
            it[title] = track.title
            it[artist] = track.artist
            it[genre] = track.genre
            it[playedAt] = System.currentTimeMillis()
        }
    }

    fun getTopSeeds(userId: String?, limit: Int = 5): List<String> = transaction {
        if (userId == null) return@transaction emptyList()
        val fromLikes = LikedTracksTable.selectAll()
            .where { LikedTracksTable.userId eq userId }
            .orderBy(LikedTracksTable.likedAt, SortOrder.DESC)
            .limit(limit)
            .map { "${it[LikedTracksTable.artist]} ${it[LikedTracksTable.genre].orEmpty()}".trim() }

        val fromHistory = ListeningHistoryTable.selectAll()
            .where { ListeningHistoryTable.userId eq userId }
            .orderBy(ListeningHistoryTable.playedAt, SortOrder.DESC)
            .limit(limit)
            .map { "${it[ListeningHistoryTable.artist]} ${it[ListeningHistoryTable.genre].orEmpty()}".trim() }

        (fromLikes + fromHistory).filter { it.isNotBlank() }.distinct().take(limit)
    }

    fun savePlaylist(
        userId: String,
        title: String,
        description: String,
        source: String,
        ytPlaylistId: String?,
        tracks: List<TrackDto>
    ): PlaylistDto = transaction {
        val pid = UUID.randomUUID().toString()
        val cover = tracks.firstOrNull()?.thumbnailUrl
        PlaylistsTable.insert {
            it[id] = pid
            it[PlaylistsTable.userId] = userId
            it[PlaylistsTable.title] = title
            it[PlaylistsTable.description] = description
            it[PlaylistsTable.originSource] = source
            it[PlaylistsTable.ytPlaylistId] = ytPlaylistId
            it[coverUrl] = cover
            it[createdAt] = System.currentTimeMillis()
        }
        tracks.forEachIndexed { idx, track ->
            PlaylistTracksTable.insert {
                it[playlistId] = pid
                it[position] = idx
                it[videoId] = track.videoId
                it[PlaylistTracksTable.title] = track.title
                it[artist] = track.artist
                it[album] = track.album
                it[durationMs] = track.durationMs
                it[thumbnailUrl] = track.thumbnailUrl
            }
        }
        PlaylistDto(
            id = pid,
            title = title,
            description = description,
            source = source,
            ytPlaylistId = ytPlaylistId,
            trackCount = tracks.size,
            coverUrl = cover,
            tracks = tracks
        )
    }

    fun updateYtPlaylistId(userId: String, playlistId: String, ytPlaylistId: String): Boolean = transaction {
        val updated = PlaylistsTable.update({
            (PlaylistsTable.id eq playlistId) and (PlaylistsTable.userId eq userId)
        }) {
            it[PlaylistsTable.ytPlaylistId] = ytPlaylistId
        }
        updated > 0
    }

    fun getPlaylistById(userId: String?, playlistId: String): PlaylistDto? = transaction {
        if (userId == null) return@transaction null
        val pRow = PlaylistsTable.selectAll()
            .where { (PlaylistsTable.id eq playlistId) and (PlaylistsTable.userId eq userId) }
            .singleOrNull() ?: return@transaction null
        val tracks = PlaylistTracksTable.selectAll()
            .where { PlaylistTracksTable.playlistId eq playlistId }
            .orderBy(PlaylistTracksTable.position, SortOrder.ASC)
            .map { tRow ->
                TrackDto(
                    videoId = tRow[PlaylistTracksTable.videoId],
                    title = tRow[PlaylistTracksTable.title],
                    artist = tRow[PlaylistTracksTable.artist],
                    album = tRow[PlaylistTracksTable.album],
                    durationMs = tRow[PlaylistTracksTable.durationMs],
                    thumbnailUrl = tRow[PlaylistTracksTable.thumbnailUrl]
                )
            }
        PlaylistDto(
            id = playlistId,
            title = pRow[PlaylistsTable.title],
            description = pRow[PlaylistsTable.description],
            source = pRow[PlaylistsTable.originSource],
            ytPlaylistId = pRow[PlaylistsTable.ytPlaylistId],
            trackCount = tracks.size,
            coverUrl = pRow[PlaylistsTable.coverUrl] ?: tracks.firstOrNull()?.thumbnailUrl,
            tracks = tracks
        )
    }

    fun getPlaylists(userId: String?): List<PlaylistDto> = transaction {
        if (userId == null) return@transaction emptyList()
        PlaylistsTable.selectAll()
            .where { PlaylistsTable.userId eq userId }
            .orderBy(PlaylistsTable.createdAt, SortOrder.DESC)
            .map { pRow ->
                val pid = pRow[PlaylistsTable.id]
                val tracks = PlaylistTracksTable.selectAll()
                    .where { PlaylistTracksTable.playlistId eq pid }
                    .orderBy(PlaylistTracksTable.position, SortOrder.ASC)
                    .map { tRow ->
                        TrackDto(
                            videoId = tRow[PlaylistTracksTable.videoId],
                            title = tRow[PlaylistTracksTable.title],
                            artist = tRow[PlaylistTracksTable.artist],
                            album = tRow[PlaylistTracksTable.album],
                            durationMs = tRow[PlaylistTracksTable.durationMs],
                            thumbnailUrl = tRow[PlaylistTracksTable.thumbnailUrl]
                        )
                    }
                PlaylistDto(
                    id = pid,
                    title = pRow[PlaylistsTable.title],
                    description = pRow[PlaylistsTable.description],
                    source = pRow[PlaylistsTable.originSource],
                    ytPlaylistId = pRow[PlaylistsTable.ytPlaylistId],
                    trackCount = tracks.size,
                    coverUrl = pRow[PlaylistsTable.coverUrl] ?: tracks.firstOrNull()?.thumbnailUrl,
                    tracks = tracks
                )
            }
    }
}
