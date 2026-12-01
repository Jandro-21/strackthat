import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { resolveGoogleProfile, signSessionToken, verifySessionToken } from './auth';
import {
  createYtPlaylist,
  getHomeSections,
  getLikedVideos,
  getPlaylistTracks,
  getRadioNext,
  getUserPlaylists,
  likeTrack,
  resolveAudioStream,
  searchSongs,
} from './innertube';
import { D1Repository } from './repo';
import { MixDto, SwipeCandidateDto, SwipeDirection, TrackDto, WorkerBindings } from './types';

const app = new Hono<{ Bindings: WorkerBindings }>();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'Range'],
    exposeHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
  })
);

const DEFAULT_SECRET = 'strackthat-dev-secret-change-in-prod';

const DEFAULT_GENRES: Array<[string, string]> = [
  ['Synthwave & Electronic', 'electronic synthwave indie dance'],
  ['Indie & Alt Rock', 'indie rock alternative hits'],
  ['Urban & Trap', 'urbano latin trap hip hop'],
  ['Lo-Fi & Chill Beats', 'lofi chill beats instrumental'],
];

const ACCENT_PALETTE = ['#C8FF00', '#FF4D8D', '#00E5FF', '#FFE600'];

function fallbackTracks(): TrackDto[] {
  return [
    {
      videoId: 'dQw4w9WgXcQ',
      title: 'Never Gonna Give You Up',
      artist: 'Rick Astley',
      album: 'Whenever You Need Somebody',
      durationMs: 213000,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      genre: 'Pop Classics',
    },
    {
      videoId: '5qap5aO4i9A',
      title: 'lofi hip hop radio',
      artist: 'Lofi Girl',
      album: 'Beats to Relax',
      durationMs: 240000,
      thumbnailUrl: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg',
      genre: 'Lo-Fi',
    },
    {
      videoId: 'kJQP7kiw5Fk',
      title: 'Despacito',
      artist: 'Luis Fonsi ft. Daddy Yankee',
      album: 'Vida',
      durationMs: 281000,
      thumbnailUrl: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg',
      genre: 'Urban',
    },
    {
      videoId: 'fJ9rUzIMcZQ',
      title: 'Bohemian Rhapsody',
      artist: 'Queen',
      album: 'A Night at the Opera',
      durationMs: 354000,
      thumbnailUrl: 'https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg',
      genre: 'Rock',
    },
  ];
}

function labelFromQuery(query: string): string {
  const words = query.split(/\s+/).slice(0, 2).join(' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Mix';
}

function computeRandomPreviewStartMs(durationMs: number, previewLengthMs = 15000): number {
  if (durationMs <= previewLengthMs + 5000) return 0;
  const minStart = Math.floor(durationMs * 0.15);
  const maxStart = Math.min(Math.floor(durationMs * 0.7), durationMs - previewLengthMs);
  if (maxStart <= minStart) return 0;
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  return minStart + (rand[0] % (maxStart - minStart));
}

async function resolveOptionalUser(c: any, repo: D1Repository): Promise<string> {
  const secret = c.env.SESSION_SECRET || DEFAULT_SECRET;
  const uid = await verifySessionToken(c.req.header('Authorization'), secret);
  if (uid) return uid;
  return repo.ensureGuestUser();
}

async function requireUser(c: any): Promise<string | null> {
  const secret = c.env.SESSION_SECRET || DEFAULT_SECRET;
  const uid = await verifySessionToken(c.req.header('Authorization'), secret);
  if (!uid) {
    return null;
  }
  return uid;
}

app.get('/health', (c) =>
  c.json({ status: 'ok', service: 'strackthat-worker', runtime: 'cloudflare-workers' })
);

// --- Auth Routes ---
app.post('/api/auth/google', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as {
    idToken?: string;
    accessToken?: string;
    email?: string;
    displayName?: string;
    avatarUrl?: string;
  };

  const profile = await resolveGoogleProfile({
    ...body,
    googleClientId: c.env.GOOGLE_CLIENT_ID,
  });

  const userId = await repo.upsertUser(profile.email, profile.displayName, profile.avatarUrl);
  const accounts =
    profile.accounts.length > 0
      ? profile.accounts
      : [
          {
            accountId: `ytm-primary-${userId}`,
            channelTitle: `${profile.displayName} (Principal)`,
            handle: `@${profile.email.split('@')[0]}`,
            avatarUrl: profile.avatarUrl,
            isDefault: true,
            hasInnerTubeSession: false,
          },
        ];

  await repo.upsertAccounts(userId, accounts, body.accessToken);
  const saved = await repo.getUserAccounts(userId);
  const sessionToken = await signSessionToken(userId, c.env.SESSION_SECRET || DEFAULT_SECRET);

  return c.json({
    sessionToken,
    userId,
    email: profile.email,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    accounts: saved.accounts,
    activeAccountId: saved.activeAccountId,
  });
});

app.get('/api/auth/accounts', async (c) => {
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const repo = new D1Repository(c.env.DB);
  return c.json(await repo.getUserAccounts(userId));
});

app.post('/api/auth/select-account', async (c) => {
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const repo = new D1Repository(c.env.DB);
  const body = (await c.req.json()) as {
    accountId: string;
    ytMusicCookie?: string;
    visitorData?: string;
    dataSyncId?: string;
    authUser?: string;
    delegatedSessionId?: string;
  };
  const ok = await repo.selectAccount(userId, body.accountId, body.ytMusicCookie, body);
  if (!ok) return c.json({ error: 'Account not found for user' }, 404);
  return c.json(await repo.getUserAccounts(userId));
});

app.post('/api/auth/ytmusic-cookie', async (c) => {
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const repo = new D1Repository(c.env.DB);
  const body = (await c.req.json()) as {
    cookie: string;
    accountId?: string;
    visitorData?: string;
    dataSyncId?: string;
    authUser?: string;
    delegatedSessionId?: string;
  };
  if (!body.cookie?.trim()) return c.json({ error: 'Cookie string cannot be empty' }, 400);
  const ok = await repo.updateInnerTubeCookie(userId, body.accountId, body.cookie.trim(), body);
  if (!ok) return c.json({ error: 'No active account found' }, 404);
  return c.json({ linked: true });
});

// --- Music Routes ---
app.get('/api/music/search', async (c) => {
  const query = c.req.query('q')?.trim();
  if (!query) return c.json({ error: "Query parameter 'q' is required" }, 400);

  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const [session, liked] = await Promise.all([
    repo.getActiveSession(userId),
    repo.getLikedTracks(userId),
  ]);
  const likedIds = new Set(liked.map((t) => t.videoId));
  const results = await searchSongs(query, session);
  return c.json(results.map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) })));
});

app.get('/api/music/mixes', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const [session, seeds, liked] = await Promise.all([
    repo.getActiveSession(userId),
    repo.getTopSeeds(userId, 3),
    repo.getLikedTracks(userId),
  ]);
  const likedIds = new Set(liked.map((t) => t.videoId));
  const mixes: MixDto[] = [];

  const homeSections = (await getHomeSections(session)).slice(0, 2);
  homeSections.forEach((sec, idx) => {
    const enriched = sec.tracks.slice(0, 12).map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) }));
    if (enriched.length > 0) {
      mixes.push({
        id: `yt-home-${idx}`,
        title: sec.title,
        subtitle: 'Desde tu feed de YouTube Music',
        genre: 'Para ti',
        accentColor: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
        coverUrl: enriched[0].thumbnailUrl,
        tracks: enriched,
      });
    }
  });

  const queries = [
    ...seeds.map((seed, idx) => ({
      title: `Mix Diario #${idx + 1}`,
      subtitle: `Inspirado en ${seed}`,
      query: seed,
    })),
    ...DEFAULT_GENRES.map(([label, query]) => ({
      title: `Mix ${label}`,
      subtitle: 'Géneros afines a tu perfil',
      query,
    })),
  ].slice(0, 5);

  const generated = await Promise.all(
    queries.map(async (q, idx) => {
      const tracks = (await searchSongs(q.query, session))
        .slice(0, 10)
        .map((t) => ({ ...t, genre: labelFromQuery(q.query), isLiked: likedIds.has(t.videoId) }));
      if (tracks.length === 0) return null;
      return {
        id: `daily-mix-${idx}`,
        title: q.title,
        subtitle: q.subtitle,
        genre: labelFromQuery(q.query),
        accentColor: ACCENT_PALETTE[(idx + homeSections.length) % ACCENT_PALETTE.length],
        coverUrl: tracks[0].thumbnailUrl,
        tracks,
      } satisfies MixDto;
    })
  );

  for (const m of generated) {
    if (m) mixes.push(m);
  }

  if (mixes.length === 0) {
    const fallback = fallbackTracks().map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) }));
    mixes.push({
      id: 'mix-fallback-1',
      title: 'Mix Diario #1',
      subtitle: 'Selección inicial Strackthat',
      genre: 'Mix Variado',
      accentColor: '#C8FF00',
      coverUrl: fallback[0].thumbnailUrl,
      tracks: fallback,
    });
  }

  return c.json(mixes);
});

app.get('/api/music/liked', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const [localLiked, session] = await Promise.all([
    repo.getLikedTracks(userId),
    repo.getActiveSession(userId),
  ]);
  const ytLiked = session.cookie || session.oauthAccessToken ? await getLikedVideos(session) : [];
  const merged = new Map<string, TrackDto>();
  for (const t of [...localLiked, ...ytLiked]) {
    if (!merged.has(t.videoId)) merged.set(t.videoId, { ...t, isLiked: true });
  }
  return c.json(Array.from(merged.values()));
});

app.post('/api/music/history', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const track = (await c.req.json()) as TrackDto;
  await repo.recordPlay(userId, track);
  return c.json({ recorded: true }, 202);
});

app.get('/api/music/stream/:videoId', async (c) => {
  const videoId = c.req.param('videoId');
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const session = await repo.getActiveSession(userId);
  const resolved = await resolveAudioStream(videoId, session);
  if (!resolved) {
    return c.json({ error: `Could not resolve playable audio stream for ${videoId}` }, 404);
  }
  return c.json({
    videoId,
    proxyStreamUrl: `/api/stream/audio/${videoId}`,
    directStreamUrl: resolved.url,
    mimeType: resolved.mimeType,
    durationMs: resolved.durationMs,
    bitrate: resolved.bitrate,
    clientName: resolved.clientName,
  });
});

// --- Streaming Proxy with HTTP Range Support ---
app.get('/api/stream/audio/:videoId', async (c) => {
  const videoId = c.req.param('videoId');
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const session = await repo.getActiveSession(userId);
  const resolved = await resolveAudioStream(videoId, session);
  if (!resolved) {
    return c.json({ error: `Stream unavailable for ${videoId}` }, 404);
  }

  const upstreamHeaders: Record<string, string> = {
    'User-Agent': resolved.userAgent,
  };
  const range = c.req.header('Range');
  if (range) upstreamHeaders.Range = range;

  const upstream = await fetch(resolved.url, { headers: upstreamHeaders });
  const respHeaders = new Headers();
  respHeaders.set('Content-Type', resolved.mimeType || 'audio/mp4');
  respHeaders.set('Accept-Ranges', upstream.headers.get('Accept-Ranges') || 'bytes');
  const contentRange = upstream.headers.get('Content-Range');
  if (contentRange) respHeaders.set('Content-Range', contentRange);
  const contentLength = upstream.headers.get('Content-Length');
  if (contentLength) respHeaders.set('Content-Length', contentLength);
  respHeaders.set('Access-Control-Allow-Origin', '*');

  return new Response(upstream.body, {
    status: upstream.status,
    headers: respHeaders,
  });
});

// --- Swipe Routes (Left = Match -> Me Gusta, Right = Skip) ---
app.get('/api/swipe/deck', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const limit = Math.min(30, Math.max(1, Number(c.req.query('limit') ?? 15)));
  const genre = c.req.query('genre');

  const [session, swipedIds, likedTracks, seeds] = await Promise.all([
    repo.getActiveSession(userId),
    repo.getSwipedVideoIds(userId),
    repo.getLikedTracks(userId),
    repo.getTopSeeds(userId, 3),
  ]);

  const pool: Array<{ track: TrackDto; reason: string }> = [];

  if (!genre && likedTracks.length > 0) {
    const anchor = likedTracks[0];
    const radio = await getRadioNext(anchor.videoId, session);
    for (const t of radio) {
      pool.push({
        track: { ...t, genre: anchor.genre ?? 'Recomendado' },
        reason: `Similar a ${anchor.title}`,
      });
    }
  }

  const queries = genre
    ? [genre]
    : Array.from(new Set([...seeds, 'top songs trending music', 'indie electronic pop discovery'])).slice(
        0,
        3
      );

  const searchBatches = await Promise.all(queries.map((q) => searchSongs(q, session)));
  searchBatches.forEach((tracks, idx) => {
    const q = queries[idx];
    for (const t of tracks) {
      pool.push({
        track: { ...t, genre: genre || labelFromQuery(q) },
        reason: `Radar: ${labelFromQuery(q)}`,
      });
    }
  });

  const seen = new Set<string>();
  const filtered = pool
    .filter(({ track }) => {
      if (seen.has(track.videoId) || swipedIds.has(track.videoId)) return false;
      seen.add(track.videoId);
      return true;
    })
    .slice(0, limit);

  const finalPool =
    filtered.length > 0
      ? filtered
      : fallbackTracks()
          .filter((t) => !swipedIds.has(t.videoId))
          .map((track) => ({ track, reason: 'Selección Strackthat' }));

  const deck: SwipeCandidateDto[] = finalPool.map(({ track, reason }) => ({
    track,
    previewStartMs: computeRandomPreviewStartMs(track.durationMs),
    previewDurationMs: 15000,
    streamUrl: `/api/stream/audio/${track.videoId}`,
    reason,
  }));

  return c.json(deck);
});

app.post('/api/swipe/action', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const body = (await c.req.json()) as {
    videoId: string;
    direction: SwipeDirection;
    track?: TrackDto;
  };

  if (!body.videoId) return c.json({ error: 'videoId is required' }, 400);

  const track: TrackDto = body.track ?? {
    videoId: body.videoId,
    title: `Track ${body.videoId}`,
    artist: 'YouTube Music',
    durationMs: 180000,
    thumbnailUrl: `https://i.ytimg.com/vi/${body.videoId}/hqdefault.jpg`,
  };

  await repo.recordSwipe(userId, body.direction, track);
  const matched = body.direction === 'LEFT';
  let syncedToYtMusic = false;
  if (matched) {
    const session = await repo.getActiveSession(userId);
    syncedToYtMusic = await likeTrack(body.videoId, session);
  }

  return c.json({
    recorded: true,
    matched,
    syncedToYtMusic,
    message: matched ? 'MATCH! Añadida a tu playlist de Me gusta' : 'Canción descartada',
  });
});

// --- Playlists (Spotify Python Exporter + Library + YT Music Sync/Export) ---
app.get('/api/playlists', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const [localPlaylists, session] = await Promise.all([
    repo.getPlaylists(userId),
    repo.getActiveSession(userId),
  ]);

  if (!session.cookie && !session.oauthAccessToken) {
    return c.json(localPlaylists);
  }

  const syncedYtIds = new Set(localPlaylists.map((p) => p.ytPlaylistId).filter(Boolean));
  const ytPlaylists = (await getUserPlaylists(session)).filter(
    (p) => !p.ytPlaylistId || !syncedYtIds.has(p.ytPlaylistId)
  );
  return c.json([...localPlaylists, ...ytPlaylists]);
});

app.get('/api/playlists/:playlistId/tracks', async (c) => {
  const playlistId = c.req.param('playlistId');
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const local = await repo.getPlaylistById(userId, playlistId);
  if (local && local.tracks.length > 0) {
    return c.json(local.tracks);
  }
  const session = await repo.getActiveSession(userId);
  const browseId = playlistId.replace(/^yt-/, '');
  return c.json(await getPlaylistTracks(browseId, session));
});

app.post('/api/playlists/:playlistId/export', async (c) => {
  const playlistId = c.req.param('playlistId');
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const local = await repo.getPlaylistById(userId, playlistId);
  if (!local) return c.json({ error: 'Playlist not found' }, 404);

  const session = await repo.getActiveSession(userId);
  if (!session.cookie && !session.oauthAccessToken) {
    return c.json({ error: 'Link your YouTube Music account first' }, 401);
  }

  const ytPlaylistId = await createYtPlaylist(
    local.title,
    local.description,
    local.tracks.map((t) => t.videoId),
    session
  );
  if (!ytPlaylistId) {
    return c.json({ error: 'Could not export playlist to YouTube Music' }, 502);
  }
  await repo.updateYtPlaylistId(userId, playlistId, ytPlaylistId);
  return c.json({ ...local, ytPlaylistId });
});

app.post('/api/playlists/import', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const body = (await c.req.json()) as {
    name: string;
    description?: string;
    source?: string;
    createOnYtMusic?: boolean;
    tracks: TrackDto[];
  };

  if (!body.name?.trim() || !Array.isArray(body.tracks) || body.tracks.length === 0) {
    return c.json({ error: 'Playlist name and at least one track are required' }, 400);
  }

  let ytPlaylistId: string | null = null;
  if (body.createOnYtMusic !== false) {
    const session = await repo.getActiveSession(userId);
    ytPlaylistId = await createYtPlaylist(
      body.name,
      body.description || 'Exported from Spotify via Strackthat',
      body.tracks.map((t) => t.videoId),
      session
    );
  }

  const saved = await repo.savePlaylist(
    userId,
    body.name.trim(),
    body.description || 'Exported from Spotify via Strackthat',
    body.source || 'SPOTIFY',
    ytPlaylistId,
    body.tracks
  );

  return c.json(saved, 201);
});

export default app;
