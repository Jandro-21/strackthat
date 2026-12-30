import { Hono } from 'hono';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { AuthError, resolveGoogleProfile, signSessionToken, verifySessionToken } from './auth';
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
import { AccountSession, D1Repository } from './repo';
import { MixDto, SwipeCandidateDto, SwipeDirection, TrackDto, WorkerBindings } from './types';

type AppEnv = { Bindings: WorkerBindings };

const app = new Hono<AppEnv>();

/* ------------------------------------------------------------------ */
/* Security headers (every response)                                   */
/* ------------------------------------------------------------------ */

app.use('*', async (c, next) => {
  await next();
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set('Referrer-Policy', 'no-referrer');
  c.res.headers.set('X-Frame-Options', 'DENY');
  if (c.req.path.startsWith('/api/auth')) {
    c.res.headers.set('Cache-Control', 'no-store');
  }
});

/* ------------------------------------------------------------------ */
/* Auth configuration — fail closed                                     */
/* ------------------------------------------------------------------ */

/**
 * The session secret comes exclusively from the environment. There is no
 * hardcoded default: when SESSION_SECRET is missing or empty, every route
 * that relies on auth refuses to run (500) instead of silently accepting
 * unauthenticated writes or verifying tokens against a known key.
 */
function getSessionSecret(env: WorkerBindings): string | null {
  const secret = env.SESSION_SECRET?.trim();
  return secret ? secret : null;
}

app.use('/api/*', async (c, next) => {
  if (!getSessionSecret(c.env)) {
    return c.json({ error: 'Server auth not configured (SESSION_SECRET missing)' }, 500);
  }
  await next();
});

/* ------------------------------------------------------------------ */
/* CORS — allow-list from ALLOWED_ORIGINS                               */
/* ------------------------------------------------------------------ */

function getAllowedOrigins(env: WorkerBindings): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Returns the request origin only when it is explicitly listed in
 * ALLOWED_ORIGINS. Unlisted origins (and native mobile clients, which send
 * no Origin header) receive no Access-Control-Allow-Origin header at all.
 */
function resolveAllowedOrigin(env: WorkerBindings, requestOrigin: string | undefined): string | null {
  if (!requestOrigin) return null;
  return getAllowedOrigins(env).includes(requestOrigin) ? requestOrigin : null;
}

app.use(
  '*',
  cors({
    origin: (origin, c) => resolveAllowedOrigin(c.env, origin) ?? undefined,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'Range'],
    exposeHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
  })
);

/* ------------------------------------------------------------------ */
/* Best-effort in-memory rate limiting per client IP                    */
/*                                                                      */
/* Limitation: counters live in each Worker isolate's memory, so the    */
/* limits are per-isolate and approximate across Cloudflare's fleet     */
/* (there is no global counter). They blunt brute-force/abuse but are   */
/* not a hard guarantee. CF-Connecting-IP is set by Cloudflare's edge   */
/* and cannot be spoofed by clients.                                    */
/* ------------------------------------------------------------------ */

const RATE_WINDOW_MS = 60_000;
const MAX_TRACKED_IPS = 10_000;
const rateBuckets = new Map<string, { count: number; windowStart: number }>();

function checkRateLimit(key: string, limit: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > MAX_TRACKED_IPS) {
    for (const [k, v] of rateBuckets) {
      if (now - v.windowStart >= RATE_WINDOW_MS) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_WINDOW_MS) {
    rateBuckets.set(key, { count: 1, windowStart: now });
    return { allowed: true, retryAfterSec: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((bucket.windowStart + RATE_WINDOW_MS - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function clientIp(c: Context<AppEnv>): string {
  return c.req.header('CF-Connecting-IP') ?? 'unknown';
}

app.use('/api/auth/*', async (c, next) => {
  const rl = checkRateLimit(`auth:${clientIp(c)}`, 20);
  if (!rl.allowed) {
    return c.json({ error: 'Too many auth requests' }, 429, {
      'Retry-After': String(rl.retryAfterSec),
    });
  }
  await next();
});

app.use('/api/stream/audio/*', async (c, next) => {
  const rl = checkRateLimit(`stream:${clientIp(c)}`, 300);
  if (!rl.allowed) {
    return c.json({ error: 'Too many stream requests' }, 429, {
      'Retry-After': String(rl.retryAfterSec),
    });
  }
  await next();
});

/* ------------------------------------------------------------------ */
/* Shared constants and helpers                                         */
/* ------------------------------------------------------------------ */

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

function isValidVideoId(value: unknown): value is string {
  return typeof value === 'string' && VIDEO_ID_PATTERN.test(value);
}

const ANONYMOUS_SESSION: AccountSession = {
  cookie: null,
  oauthAccessToken: null,
  visitorData: null,
  dataSyncId: null,
  authUser: '0',
  delegatedSessionId: null,
};

/** Session of the user when authenticated; empty (public) session otherwise. */
async function sessionFor(repo: D1Repository, userId: string | null): Promise<AccountSession> {
  return userId ? repo.getActiveSession(userId) : ANONYMOUS_SESSION;
}

/**
 * Resolves the authenticated userId from the Bearer session token, or null
 * for anonymous requests. Anonymous users get no personalization; they are
 * never mapped to a shared guest account.
 */
async function resolveOptionalUser(c: Context<AppEnv>): Promise<string | null> {
  const secret = getSessionSecret(c.env);
  if (!secret) return null; // defensive; the fail-closed middleware rejects first
  return verifySessionToken(c.req.header('Authorization'), secret);
}

/** Write routes: a valid, unexpired session token is required (401 otherwise). */
async function requireUser(c: Context<AppEnv>): Promise<string | null> {
  return resolveOptionalUser(c);
}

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

app.get('/health', (c) =>
  c.json({ status: 'ok', service: 'strackthat-worker', runtime: 'cloudflare-workers' })
);

/* ------------------------------------------------------------------ */
/* Auth Routes                                                          */
/* ------------------------------------------------------------------ */

app.post('/api/auth/google', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    idToken?: string;
    accessToken?: string;
  };

  // Identity is established exclusively from a verified Google idToken;
  // email-only payloads are rejected (AuthError -> 401/500).
  let profile;
  try {
    profile = await resolveGoogleProfile({
      idToken: body.idToken,
      accessToken: body.accessToken,
      googleClientId: c.env.GOOGLE_CLIENT_ID,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return c.json({ error: err.message }, err.status);
    }
    throw err;
  }

  const repo = new D1Repository(c.env.DB);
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
  // The fail-closed middleware guarantees SESSION_SECRET is set for /api/*.
  const sessionToken = await signSessionToken(userId, getSessionSecret(c.env)!);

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

/* ------------------------------------------------------------------ */
/* Music Routes                                                         */
/* ------------------------------------------------------------------ */

app.get('/api/music/search', async (c) => {
  const query = c.req.query('q')?.trim();
  if (!query) return c.json({ error: "Query parameter 'q' is required" }, 400);

  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c);
  const [session, liked] = await Promise.all([
    sessionFor(repo, userId),
    userId ? repo.getLikedTracks(userId) : Promise.resolve([] as TrackDto[]),
  ]);
  const likedIds = new Set(liked.map((t) => t.videoId));
  const results = await searchSongs(query, session);
  return c.json(results.map((t) => ({ ...t, isLiked: likedIds.has(t.videoId) })));
});

app.get('/api/music/mixes', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c);
  const [session, seeds, localLiked] = await Promise.all([
    sessionFor(repo, userId),
    userId ? repo.getTopSeeds(userId, 5) : Promise.resolve([] as string[]),
    userId ? repo.getLikedTracks(userId) : Promise.resolve([] as TrackDto[]),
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
  const userId = await resolveOptionalUser(c);
  if (!userId) return c.json([]); // anonymous: likes are personal, no shared pool
  const [localLiked, session] = await Promise.all([
    repo.getLikedTracks(userId),
    repo.getActiveSession(userId),
  ]);
  const ytLiked = session.cookie || session.oauthAccessToken ? await getLikedVideos(session) : [];
  return c.json(mergeLikedPools(localLiked, ytLiked));
});

app.post('/api/music/like', async (c) => {
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const repo = new D1Repository(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { videoId?: string; track?: TrackDto };
  const videoId = body.videoId || body.track?.videoId;
  if (!videoId) return c.json({ error: 'videoId is required' }, 400);
  if (!isValidVideoId(videoId)) return c.json({ error: 'Invalid videoId' }, 400);

  const track: TrackDto = body.track
    ? { ...body.track, videoId }
    : {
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
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const repo = new D1Repository(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { videoId?: string };
  if (!body.videoId) return c.json({ error: 'videoId is required' }, 400);
  if (!isValidVideoId(body.videoId)) return c.json({ error: 'Invalid videoId' }, 400);

  await repo.unlikeTrack(userId, body.videoId);
  const session = await repo.getActiveSession(userId);
  const syncedToYtMusic = await unlikeTrack(body.videoId, session);
  return c.json({ unliked: true, syncedToYtMusic });
});

app.post('/api/music/history', async (c) => {
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const repo = new D1Repository(c.env.DB);
  const track = (await c.req.json()) as TrackDto;
  await repo.recordPlay(userId, track);
  return c.json({ recorded: true }, 202);
});

app.get('/api/music/stream/:videoId', async (c) => {
  const videoId = c.req.param('videoId');
  if (!isValidVideoId(videoId)) return c.json({ error: 'Invalid videoId' }, 400);

  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c);
  const session = await sessionFor(repo, userId);
  const resolved = await resolveAudioStream(videoId, session);
  if (!resolved) {
    return c.json({ error: `Could not resolve playable audio stream for ${videoId}` }, 404);
  }
  return c.json({
    videoId,
    proxyStreamUrl: `/api/stream/audio/${videoId}`,
    mimeType: resolved.mimeType,
    durationMs: resolved.durationMs,
    bitrate: resolved.bitrate,
    clientName: resolved.clientName,
  });
});

// --- Streaming Proxy with HTTP Range Support ---
app.get('/api/stream/audio/:videoId', async (c) => {
  const videoId = c.req.param('videoId');
  if (!isValidVideoId(videoId)) return c.json({ error: 'Invalid videoId' }, 400);

  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c);
  const session = await sessionFor(repo, userId);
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
  // Only allow-listed origins get an ACAO header (native apps send no Origin).
  const allowedOrigin = resolveAllowedOrigin(c.env, c.req.header('Origin'));
  if (allowedOrigin) respHeaders.set('Access-Control-Allow-Origin', allowedOrigin);

  return new Response(upstream.body, {
    status: upstream.status,
    headers: respHeaders,
  });
});

/* ------------------------------------------------------------------ */
/* Swipe Routes (Left = Match -> Me Gusta, Right = Skip)                */
/* ------------------------------------------------------------------ */

app.get('/api/swipe/deck', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c);
  const limit = Math.min(30, Math.max(1, Number(c.req.query('limit') ?? 15)));
  const genre = c.req.query('genre');
  if (genre && genre.length > 100) {
    return c.json({ error: 'genre query parameter too long (max 100 chars)' }, 400);
  }

  // Anonymous users get public sources only: no personal seeds, history or likes.
  const [session, swipedIds, localLiked, seeds] = await Promise.all([
    sessionFor(repo, userId),
    userId ? repo.getSwipedVideoIds(userId) : Promise.resolve(new Set<string>()),
    userId ? repo.getLikedTracks(userId) : Promise.resolve([] as TrackDto[]),
    userId ? repo.getTopSeeds(userId, 5) : Promise.resolve([] as string[]),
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
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const repo = new D1Repository(c.env.DB);
  const body = (await c.req.json()) as {
    videoId: string;
    direction: SwipeDirection;
    track?: TrackDto;
  };

  if (!body.videoId) return c.json({ error: 'videoId is required' }, 400);
  if (!isValidVideoId(body.videoId)) return c.json({ error: 'Invalid videoId' }, 400);
  if (body.direction !== 'LEFT' && body.direction !== 'RIGHT') {
    return c.json({ error: "direction must be 'LEFT' or 'RIGHT'" }, 400);
  }

  const track: TrackDto = body.track
    ? { ...body.track, videoId: body.videoId }
    : {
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

/* ------------------------------------------------------------------ */
/* Playlists (Spotify Python Exporter + Library + YT Music Sync/Export) */
/* ------------------------------------------------------------------ */

app.get('/api/playlists', async (c) => {
  const repo = new D1Repository(c.env.DB);
  const userId = await resolveOptionalUser(c);
  if (!userId) return c.json([]); // anonymous: no local library, no YT sync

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
  const userId = await resolveOptionalUser(c);
  const [local, liked, session] = await Promise.all([
    userId ? repo.getPlaylistById(userId, playlistId) : Promise.resolve(null),
    userId ? repo.getLikedTracks(userId) : Promise.resolve([] as TrackDto[]),
    sessionFor(repo, userId),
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
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const playlistId = c.req.param('playlistId');
  const repo = new D1Repository(c.env.DB);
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
  const userId = await requireUser(c);
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const repo = new D1Repository(c.env.DB);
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
  if (body.tracks.length > 500) {
    return c.json({ error: 'Too many tracks (max 500)' }, 400);
  }
  if (body.name.trim().length > 200) {
    return c.json({ error: 'Playlist name too long (max 200 chars)' }, 400);
  }
  if (body.description && body.description.length > 2000) {
    return c.json({ error: 'Description too long (max 2000 chars)' }, 400);
  }
  for (const t of body.tracks) {
    if (!t || !isValidVideoId(t.videoId)) {
      return c.json({ error: 'Every track requires a valid videoId' }, 400);
    }
    if (typeof t.title !== 'string' || t.title.length > 200) {
      return c.json({ error: 'Track title must be at most 200 chars' }, 400);
    }
    if (typeof t.artist !== 'string' || t.artist.length > 200) {
      return c.json({ error: 'Track artist must be at most 200 chars' }, 400);
    }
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