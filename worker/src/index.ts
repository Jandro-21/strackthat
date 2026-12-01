import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { resolveGoogleProfile, signSessionToken, verifySessionToken } from './auth';
import {
  createYtPlaylist,
  getAccountInfo,
  getHomeSections,
  getLikedVideos,
  getPlaylistTracks,
  getRadioNext,
  getUserPlaylists,
  likeTrack,
  resolveAudioStream,
  searchSongs,
  unlikeTrack,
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

function pickRandomSeeds(tracks: TrackDto[], count: number): TrackDto[] {
  if (tracks.length <= count) return tracks;
  const copy = [...tracks];
  const picked: TrackDto[] = [copy.shift()!];
  while (picked.length < count && copy.length > 0) {
    const rand = new Uint32Array(1);
    crypto.getRandomValues(rand);
    const idx = rand[0] % Math.min(copy.length, 15);
    picked.push(copy.splice(idx, 1)[0]);
  }
  return picked;
}

function mergeLikedPools(localLiked: TrackDto[], ytLiked: TrackDto[]): TrackDto[] {
  const map = new Map<string, TrackDto>();
  for (const t of [...localLiked, ...ytLiked]) {
    if (!map.has(t.videoId)) map.set(t.videoId, { ...t, isLiked: true });
  }
  return Array.from(map.values());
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

  const session = await repo.getActiveSession(userId);
  const ytProfile = await getAccountInfo(session);
  if (ytProfile && (ytProfile.name || ytProfile.avatarUrl || ytProfile.email || ytProfile.channelHandle)) {
    await repo.updateUserAndAccountProfile(userId, body.accountId, {
      displayName: ytProfile.name,
      email: ytProfile.email,
      avatarUrl: ytProfile.avatarUrl,
      handle: ytProfile.channelHandle,
    });
  }

  const [savedAccounts, profile] = await Promise.all([
    repo.getUserAccounts(userId),
    repo.getUserProfile(userId),
  ]);

  return c.json({
    linked: true,
    email: profile?.email ?? undefined,
    displayName: profile?.displayName ?? undefined,
    avatarUrl: profile?.avatarUrl ?? null,
    accounts: savedAccounts.accounts,
    activeAccountId: savedAccounts.activeAccountId,
  });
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
  const [session, seeds, localLiked] = await Promise.all([
    repo.getActiveSession(userId),
    repo.getTopSeeds(userId, 5),
    repo.getLikedTracks(userId),
  ]);

  const [rawHomeSections, ytLiked] = await Promise.all([
    getHomeSections(session),
    session.cookie || session.oauthAccessToken ? getLikedVideos(session) : Promise.resolve([]),
  ]);

  const allLiked = mergeLikedPools(localLiked, ytLiked);
  const likedIds = new Set(allLiked.map((t) => t.videoId));
  const mixes: MixDto[] = [];

  // 1. Real YouTube Music Home sections from the user's account cookies
  const homeSections = rawHomeSections.slice(0, 4);
  homeSections.forEach((sec, idx) => {
    const enriched = sec.tracks.slice(0, 14).map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) }));
    if (enriched.length > 0) {
      mixes.push({
        id: `yt-home-${idx}`,
        title: sec.title,
        subtitle: session.cookie ? 'Sincronizado de tu cuenta YT Music' : 'Tendencias YouTube Music',
        genre: 'Para ti',
        accentColor: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
        coverUrl: enriched[0].thumbnailUrl,
        tracks: enriched,
      });
    }
  });

  // 2. Personalized radio mixes anchored on the user's real liked tracks (YT Music + Strackthat)
  const seedTracks = pickRandomSeeds(allLiked, 3);
  const radioMixes = await Promise.all(
    seedTracks.map(async (anchor, idx) => {
      const radio = (await getRadioNext(anchor.videoId, session))
        .filter((t) => t.videoId !== anchor.videoId)
        .slice(0, 12)
        .map((t) => ({
          ...t,
          genre: anchor.genre ?? anchor.artist,
          isLiked: likedIds.has(t.videoId),
        }));
      if (radio.length === 0) return null;
      return {
        id: `radio-mix-${idx}`,
        title: `Radio ${anchor.artist}`,
        subtitle: `Basado en tu Me gusta: ${anchor.title}`,
        genre: anchor.artist,
        accentColor: ACCENT_PALETTE[(idx + mixes.length) % ACCENT_PALETTE.length],
        coverUrl: radio[0].thumbnailUrl,
        tracks: radio,
      } satisfies MixDto;
    })
  );
  for (const rm of radioMixes) {
    if (rm) mixes.push(rm);
  }

  // 3. Artist/history search mixes, falling back to curated genres only if needed
  const likedArtists = Array.from(
    new Set(allLiked.map((t) => t.artist).filter((a) => a && a !== 'YouTube Music'))
  ).slice(0, 3);
  const personalQueries = [
    ...likedArtists.map((artist, idx) => ({
      title: `Esenciales ${artist}`,
      subtitle: 'Inspirado en tus artistas favoritos',
      query: `${artist} top songs`,
      label: artist,
      idx,
    })),
    ...seeds.map((seed, idx) => ({
      title: `Radar ${labelFromQuery(seed)}`,
      subtitle: `Según tu historial reciente`,
      query: seed,
      label: labelFromQuery(seed),
      idx: idx + 10,
    })),
  ];

  const remainingSlots = Math.max(0, 6 - mixes.length);
  const searchCandidates =
    personalQueries.length > 0
      ? personalQueries.slice(0, Math.max(remainingSlots, 2))
      : DEFAULT_GENRES.slice(0, Math.max(remainingSlots, 3)).map(([label, query], idx) => ({
          title: `Mix ${label}`,
          subtitle: 'Géneros para descubrir',
          query,
          label,
          idx,
        }));

  const generated = await Promise.all(
    searchCandidates.map(async (q, idx) => {
      const tracks = (await searchSongs(q.query, session))
        .slice(0, 10)
        .map((t) => ({ ...t, genre: q.label, isLiked: likedIds.has(t.videoId) }));
      if (tracks.length === 0) return null;
      return {
        id: `daily-mix-${idx}`,
        title: q.title,
        subtitle: q.subtitle,
        genre: q.label,
        accentColor: ACCENT_PALETTE[(idx + mixes.length) % ACCENT_PALETTE.length],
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
  return c.json(mergeLikedPools(localLiked, ytLiked));
});

app.post('/api/music/like', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const body = (await c.req.json().catch(() => ({}))) as { videoId?: string; track?: TrackDto };
  const videoId = body.videoId || body.track?.videoId;
  if (!videoId) return c.json({ error: 'videoId is required' }, 400);

  const track: TrackDto = body.track ?? {
    videoId,
    title: `Track ${videoId}`,
    artist: 'YouTube Music',
    durationMs: 180000,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
  await repo.recordSwipe(userId, 'LEFT', track);
  const session = await repo.getActiveSession(userId);
  const syncedToYtMusic = await likeTrack(videoId, session);
  return c.json({ liked: true, syncedToYtMusic });
});

app.post('/api/music/unlike', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c, repo);
  const body = (await c.req.json().catch(() => ({}))) as { videoId?: string };
  if (!body.videoId) return c.json({ error: 'videoId is required' }, 400);

  await repo.unlikeTrack(userId, body.videoId);
  const session = await repo.getActiveSession(userId);
  const syncedToYtMusic = await unlikeTrack(body.videoId, session);
  return c.json({ unliked: true, syncedToYtMusic });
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

  const [session, swipedIds, localLiked, seeds] = await Promise.all([
    repo.getActiveSession(userId),
    repo.getSwipedVideoIds(userId),
    repo.getLikedTracks(userId),
    repo.getTopSeeds(userId, 5),
  ]);

  const [ytLiked, homeSections] = await Promise.all([
    !genre && (session.cookie || session.oauthAccessToken)
      ? getLikedVideos(session)
      : Promise.resolve([]),
    !genre ? getHomeSections(session) : Promise.resolve([]),
  ]);

  const allLiked = mergeLikedPools(localLiked, ytLiked);
  const likedIds = new Set(allLiked.map((t) => t.videoId));
  const buckets: Array<Array<{ track: TrackDto; reason: string }>> = [];

  if (!genre) {
    // 1. Personalized radios anchored on multiple liked songs (YT Music + Strackthat)
    const anchors = pickRandomSeeds(allLiked, 3);
    const radios = await Promise.all(anchors.map((a) => getRadioNext(a.videoId, session)));
    radios.forEach((tracks, idx) => {
      const anchor = anchors[idx];
      if (tracks.length > 0) {
        buckets.push(
          tracks.map((t) => ({
            track: { ...t, genre: anchor.genre ?? anchor.artist },
            reason: `Porque te gusta ${anchor.artist}`,
          }))
        );
      }
    });

    // 2. Account's personalized YouTube Music Home sections
    for (const sec of homeSections.slice(0, 3)) {
      if (sec.tracks.length > 0) {
        buckets.push(
          sec.tracks.map((t) => ({
            track: { ...t, genre: sec.title },
            reason: `Tu feed YT Music: ${sec.title}`,
          }))
        );
      }
    }
  }

  // 3. Targeted artist/seed searches (and fallback discovery only when account has sparse data)
  const likedArtists = Array.from(
    new Set(allLiked.map((t) => t.artist).filter((a) => a && a !== 'YouTube Music'))
  );
  const queries = genre
    ? [genre]
    : Array.from(
        new Set([
          ...likedArtists.slice(0, 2),
          ...seeds,
          ...(allLiked.length === 0 && homeSections.length === 0
            ? ['top songs trending music', 'indie electronic pop discovery']
            : []),
        ])
      ).slice(0, 3);

  const searchBatches = await Promise.all(queries.map((q) => searchSongs(q, session)));
  searchBatches.forEach((tracks, idx) => {
    const q = queries[idx];
    if (tracks.length > 0) {
      buckets.push(
        tracks.map((t) => ({
          track: { ...t, genre: genre || labelFromQuery(q) },
          reason: genre
            ? `Género: ${genre}`
            : likedArtists.includes(q)
              ? `Afín a ${q}`
              : `Radar: ${labelFromQuery(q)}`,
        }))
      );
    }
  });

  // Interleave candidates across radios, home feed, and searches for variety
  const pool: Array<{ track: TrackDto; reason: string }> = [];
  const maxLen = buckets.reduce((acc, b) => Math.max(acc, b.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const b of buckets) {
      if (i < b.length) pool.push(b[i]);
    }
  }

  const seen = new Set<string>();
  const filtered = pool
    .filter(({ track }) => {
      if (seen.has(track.videoId) || swipedIds.has(track.videoId) || likedIds.has(track.videoId)) {
        return false;
      }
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
  const [local, liked, session] = await Promise.all([
    repo.getPlaylistById(userId, playlistId),
    repo.getLikedTracks(userId),
    repo.getActiveSession(userId),
  ]);
  const likedIds = new Set(liked.map((t) => t.videoId));
  if (local && local.tracks.length > 0) {
    return c.json(local.tracks.map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) })));
  }
  const browseId = playlistId.replace(/^yt-/, '');
  const tracks = await getPlaylistTracks(browseId, session);
  return c.json(tracks.map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) })));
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
