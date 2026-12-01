import { MusicAccountOptionDto, PlaylistDto, SwipeDirection, TrackDto } from './types';

export interface AccountSession {
  cookie: string | null;
  oauthAccessToken: string | null;
  visitorData: string | null;
  dataSyncId: string | null;
  authUser: string;
  delegatedSessionId: string | null;
}

export class D1Repository {
  constructor(private readonly db: D1Database) {}

  async upsertUser(email: string, displayName: string, avatarUrl: string | null): Promise<string> {
    const existing = await this.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string }>();

    if (existing) {
      await this.db
        .prepare('UPDATE users SET display_name = ?, avatar_url = COALESCE(?, avatar_url) WHERE id = ?')
        .bind(displayName, avatarUrl, existing.id)
        .run();
      return existing.id;
    }

    const id = crypto.randomUUID();
    await this.db
      .prepare('INSERT INTO users (id, email, display_name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, email, displayName, avatarUrl, Date.now())
      .run();
    return id;
  }

  async ensureGuestUser(): Promise<string> {
    return this.upsertUser('guest@strackthat.app', 'Strackthat Guest', null);
  }

  async upsertAccounts(
    userId: string,
    accounts: MusicAccountOptionDto[],
    oauthToken?: string
  ): Promise<void> {
    for (const acc of accounts) {
      await this.db
        .prepare(
          `INSERT INTO music_accounts (id, user_id, channel_title, handle, avatar_url, is_default, oauth_access_token)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             channel_title = excluded.channel_title,
             handle = excluded.handle,
             avatar_url = excluded.avatar_url,
             is_default = excluded.is_default,
             oauth_access_token = COALESCE(excluded.oauth_access_token, music_accounts.oauth_access_token)`
        )
        .bind(
          acc.accountId,
          userId,
          acc.channelTitle,
          acc.handle ?? null,
          acc.avatarUrl ?? null,
          acc.isDefault ? 1 : 0,
          oauthToken ?? null
        )
        .run();
    }

    const userRow = await this.db
      .prepare('SELECT active_account_id FROM users WHERE id = ?')
      .bind(userId)
      .first<{ active_account_id: string | null }>();

    if (!userRow?.active_account_id && accounts.length > 0) {
      const defaultAcc = accounts.find((a) => a.isDefault) ?? accounts[0];
      await this.db
        .prepare('UPDATE users SET active_account_id = ? WHERE id = ?')
        .bind(defaultAcc.accountId, userId)
        .run();
    }
  }

  async getUserAccounts(
    userId: string
  ): Promise<{ activeAccountId: string | null; accounts: MusicAccountOptionDto[] }> {
    const userRow = await this.db
      .prepare('SELECT active_account_id FROM users WHERE id = ?')
      .bind(userId)
      .first<{ active_account_id: string | null }>();

    const rows = await this.db
      .prepare('SELECT * FROM music_accounts WHERE user_id = ?')
      .bind(userId)
      .all<Record<string, any>>();

    const accounts: MusicAccountOptionDto[] = (rows.results ?? []).map((r) => ({
      accountId: r.id,
      channelTitle: r.channel_title,
      handle: r.handle,
      avatarUrl: r.avatar_url,
      isDefault: Boolean(r.is_default),
      hasInnerTubeSession: Boolean(r.yt_music_cookie || r.oauth_access_token),
    }));

    return { activeAccountId: userRow?.active_account_id ?? null, accounts };
  }

  async selectAccount(
    userId: string,
    accountId: string,
    ytMusicCookie?: string,
    sessionMeta?: {
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
      delegatedSessionId?: string;
    }
  ): Promise<boolean> {
    const exists = await this.db
      .prepare('SELECT id FROM music_accounts WHERE id = ? AND user_id = ?')
      .bind(accountId, userId)
      .first();
    if (!exists) return false;

    await this.db
      .prepare('UPDATE users SET active_account_id = ? WHERE id = ?')
      .bind(accountId, userId)
      .run();

    if (ytMusicCookie) {
      await this.db
        .prepare(
          `UPDATE music_accounts
           SET yt_music_cookie = ?,
               visitor_data = COALESCE(?, visitor_data),
               data_sync_id = COALESCE(?, data_sync_id),
               auth_user = COALESCE(?, auth_user),
               delegated_session_id = COALESCE(?, delegated_session_id)
           WHERE id = ?`
        )
        .bind(
          ytMusicCookie,
          sessionMeta?.visitorData ?? null,
          sessionMeta?.dataSyncId ?? null,
          sessionMeta?.authUser ?? null,
          sessionMeta?.delegatedSessionId ?? null,
          accountId
        )
        .run();
    }
    return true;
  }

  async updateInnerTubeCookie(
    userId: string,
    accountId: string | undefined,
    cookie: string,
    sessionMeta?: {
      visitorData?: string;
      dataSyncId?: string;
      authUser?: string;
      delegatedSessionId?: string;
    }
  ): Promise<boolean> {
    let targetId = accountId;
    if (!targetId) {
      const userRow = await this.db
        .prepare('SELECT active_account_id FROM users WHERE id = ?')
        .bind(userId)
        .first<{ active_account_id: string | null }>();
      targetId = userRow?.active_account_id ?? undefined;
    }
    if (!targetId) return false;

    const res = await this.db
      .prepare(
        `UPDATE music_accounts
         SET yt_music_cookie = ?,
             visitor_data = COALESCE(?, visitor_data),
             data_sync_id = COALESCE(?, data_sync_id),
             auth_user = COALESCE(?, auth_user),
             delegated_session_id = COALESCE(?, delegated_session_id)
         WHERE id = ? AND user_id = ?`
      )
      .bind(
        cookie,
        sessionMeta?.visitorData ?? null,
        sessionMeta?.dataSyncId ?? null,
        sessionMeta?.authUser ?? null,
        sessionMeta?.delegatedSessionId ?? null,
        targetId,
        userId
      )
      .run();
    return (res.meta.changes ?? 0) > 0;
  }

  async updateUserAndAccountProfile(
    userId: string,
    accountId: string | undefined,
    profile: {
      displayName?: string | null;
      email?: string | null;
      avatarUrl?: string | null;
      handle?: string | null;
    }
  ): Promise<void> {
    const cleanName = profile.displayName?.trim() || null;
    const cleanAvatar = profile.avatarUrl?.trim() || null;
    const cleanHandle = profile.handle?.trim() || null;
    const cleanEmail = profile.email?.trim() || null;

    const currentUser = await this.db
      .prepare('SELECT email, display_name, avatar_url FROM users WHERE id = ?')
      .bind(userId)
      .first<{ email: string; display_name: string; avatar_url: string | null }>();

    if (currentUser) {
      const nextName = cleanName || currentUser.display_name;
      const nextAvatar = cleanAvatar || currentUser.avatar_url;
      let nextEmail = currentUser.email;
      if (
        cleanEmail &&
        cleanEmail.includes('@') &&
        currentUser.email.endsWith('@ytmusic.strackthat.app')
      ) {
        const collision = await this.db
          .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
          .bind(cleanEmail, userId)
          .first();
        if (!collision) nextEmail = cleanEmail;
      }

      await this.db
        .prepare('UPDATE users SET email = ?, display_name = ?, avatar_url = ? WHERE id = ?')
        .bind(nextEmail, nextName, nextAvatar, userId)
        .run();
    }

    let targetId = accountId;
    if (!targetId) {
      const userRow = await this.db
        .prepare('SELECT active_account_id FROM users WHERE id = ?')
        .bind(userId)
        .first<{ active_account_id: string | null }>();
      targetId = userRow?.active_account_id ?? undefined;
    }

    if (targetId && (cleanName || cleanAvatar || cleanHandle)) {
      await this.db
        .prepare(
          `UPDATE music_accounts
           SET channel_title = COALESCE(?, channel_title),
               handle = COALESCE(?, handle),
               avatar_url = COALESCE(?, avatar_url)
           WHERE id = ? AND user_id = ?`
        )
        .bind(cleanName, cleanHandle, cleanAvatar, targetId, userId)
        .run();
    }
  }

  async getUserProfile(
    userId: string
  ): Promise<{ email: string; displayName: string; avatarUrl: string | null } | null> {
    const row = await this.db
      .prepare('SELECT email, display_name, avatar_url FROM users WHERE id = ?')
      .bind(userId)
      .first<{ email: string; display_name: string; avatar_url: string | null }>();
    if (!row) return null;
    return {
      email: row.email,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
    };
  }

  async getActiveSession(userId: string): Promise<AccountSession> {
    const row = await this.db
      .prepare(
        `SELECT m.yt_music_cookie, m.oauth_access_token, m.visitor_data, m.data_sync_id, m.auth_user, m.delegated_session_id
         FROM users u
         JOIN music_accounts m ON m.id = u.active_account_id
         WHERE u.id = ?`
      )
      .bind(userId)
      .first<Record<string, any>>();
    return {
      cookie: row?.yt_music_cookie ?? null,
      oauthAccessToken: row?.oauth_access_token ?? null,
      visitorData: row?.visitor_data ?? null,
      dataSyncId: row?.data_sync_id ?? null,
      authUser: row?.auth_user || '0',
      delegatedSessionId: row?.delegated_session_id ?? null,
    };
  }

  async getActiveCookie(userId: string): Promise<string | null> {
    return (await this.getActiveSession(userId)).cookie;
  }

  async recordSwipe(userId: string, direction: SwipeDirection, track: TrackDto): Promise<void> {
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO swipe_history (user_id, video_id, direction, genre, artist, swiped_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, video_id) DO UPDATE SET
           direction = excluded.direction,
           swiped_at = excluded.swiped_at`
      )
      .bind(userId, track.videoId, direction, track.genre ?? null, track.artist, now)
      .run();

    if (direction === 'LEFT') {
      await this.db
        .prepare(
          `INSERT INTO liked_tracks (user_id, video_id, title, artist, album, duration_ms, thumbnail_url, genre, liked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, video_id) DO UPDATE SET liked_at = excluded.liked_at`
        )
        .bind(
          userId,
          track.videoId,
          track.title,
          track.artist,
          track.album ?? null,
          track.durationMs || 180000,
          track.thumbnailUrl,
          track.genre ?? null,
          now
        )
        .run();
    }
  }

  async getSwipedVideoIds(userId: string): Promise<Set<string>> {
    const rows = await this.db
      .prepare('SELECT video_id FROM swipe_history WHERE user_id = ?')
      .bind(userId)
      .all<{ video_id: string }>();
    return new Set((rows.results ?? []).map((r) => r.video_id));
  }

  async unlikeTrack(userId: string, videoId: string): Promise<void> {
    await this.db
      .prepare('DELETE FROM liked_tracks WHERE user_id = ? AND video_id = ?')
      .bind(userId, videoId)
      .run();
    await this.db
      .prepare(
        "UPDATE swipe_history SET direction = 'RIGHT' WHERE user_id = ? AND video_id = ? AND direction = 'LEFT'"
      )
      .bind(userId, videoId)
      .run();
  }

  async getLikedTracks(userId: string): Promise<TrackDto[]> {
    const rows = await this.db
      .prepare('SELECT * FROM liked_tracks WHERE user_id = ? ORDER BY liked_at DESC')
      .bind(userId)
      .all<Record<string, any>>();

    return (rows.results ?? []).map((r) => ({
      videoId: r.video_id,
      title: r.title,
      artist: r.artist,
      album: r.album,
      durationMs: Number(r.duration_ms),
      thumbnailUrl: r.thumbnail_url,
      genre: r.genre,
      isLiked: true,
    }));
  }

  async recordPlay(userId: string, track: TrackDto): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO listening_history (id, user_id, video_id, title, artist, genre, played_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        crypto.randomUUID(),
        userId,
        track.videoId,
        track.title,
        track.artist,
        track.genre ?? null,
        Date.now()
      )
      .run();
  }

  async getTopSeeds(userId: string, limit = 5): Promise<string[]> {
    const likes = await this.db
      .prepare('SELECT artist, genre FROM liked_tracks WHERE user_id = ? ORDER BY liked_at DESC LIMIT ?')
      .bind(userId, limit)
      .all<{ artist: string; genre: string | null }>();

    const plays = await this.db
      .prepare('SELECT artist, genre FROM listening_history WHERE user_id = ? ORDER BY played_at DESC LIMIT ?')
      .bind(userId, limit)
      .all<{ artist: string; genre: string | null }>();

    const seeds = [...(likes.results ?? []), ...(plays.results ?? [])]
      .map((r) => `${r.artist} ${r.genre ?? ''}`.trim())
      .filter(Boolean);

    return Array.from(new Set(seeds)).slice(0, limit);
  }

  async savePlaylist(
    userId: string,
    title: string,
    description: string,
    source: string,
    ytPlaylistId: string | null,
    tracks: TrackDto[]
  ): Promise<PlaylistDto> {
    const pid = crypto.randomUUID();
    const cover = tracks[0]?.thumbnailUrl ?? null;

    await this.db
      .prepare(
        'INSERT INTO playlists (id, user_id, title, description, source, yt_playlist_id, cover_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(pid, userId, title, description, source, ytPlaylistId, cover, Date.now())
      .run();

    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      await this.db
        .prepare(
          'INSERT INTO playlist_tracks (playlist_id, position, video_id, title, artist, album, duration_ms, thumbnail_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(
          pid,
          i,
          t.videoId,
          t.title,
          t.artist,
          t.album ?? null,
          t.durationMs || 180000,
          t.thumbnailUrl
        )
        .run();
    }

    return {
      id: pid,
      title,
      description,
      source,
      ytPlaylistId,
      trackCount: tracks.length,
      coverUrl: cover,
      tracks,
    };
  }

  async updateYtPlaylistId(userId: string, playlistId: string, ytPlaylistId: string): Promise<boolean> {
    const res = await this.db
      .prepare('UPDATE playlists SET yt_playlist_id = ? WHERE id = ? AND user_id = ?')
      .bind(ytPlaylistId, playlistId, userId)
      .run();
    return (res.meta.changes ?? 0) > 0;
  }

  async getPlaylistById(userId: string, playlistId: string): Promise<PlaylistDto | null> {
    const p = await this.db
      .prepare('SELECT * FROM playlists WHERE id = ? AND user_id = ?')
      .bind(playlistId, userId)
      .first<Record<string, any>>();
    if (!p) return null;

    const trackRows = await this.db
      .prepare('SELECT * FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC')
      .bind(playlistId)
      .all<Record<string, any>>();

    const tracks: TrackDto[] = (trackRows.results ?? []).map((t) => ({
      videoId: t.video_id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      durationMs: Number(t.duration_ms),
      thumbnailUrl: t.thumbnail_url,
    }));

    return {
      id: p.id,
      title: p.title,
      description: p.description,
      source: p.source,
      ytPlaylistId: p.yt_playlist_id,
      trackCount: tracks.length,
      coverUrl: p.cover_url ?? tracks[0]?.thumbnailUrl ?? null,
      tracks,
    };
  }

  async getPlaylists(userId: string): Promise<PlaylistDto[]> {
    const rows = await this.db
      .prepare('SELECT * FROM playlists WHERE user_id = ? ORDER BY created_at DESC')
      .bind(userId)
      .all<Record<string, any>>();

    const playlists: PlaylistDto[] = [];
    for (const p of rows.results ?? []) {
      const trackRows = await this.db
        .prepare('SELECT * FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC')
        .bind(p.id)
        .all<Record<string, any>>();

      const tracks: TrackDto[] = (trackRows.results ?? []).map((t) => ({
        videoId: t.video_id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationMs: Number(t.duration_ms),
        thumbnailUrl: t.thumbnail_url,
      }));

      playlists.push({
        id: p.id,
        title: p.title,
        description: p.description,
        source: p.source,
        ytPlaylistId: p.yt_playlist_id,
        trackCount: tracks.length,
        coverUrl: p.cover_url ?? tracks[0]?.thumbnailUrl ?? null,
        tracks,
      });
    }
    return playlists;
  }
}
