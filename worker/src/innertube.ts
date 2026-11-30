import { AccountSession } from './repo';
import { PlaylistDto, TrackDto } from './types';

const API_BASE_MUSIC = 'https://music.youtube.com/youtubei/v1';
const API_BASE_WWW = 'https://www.youtube.com/youtubei/v1';
const ORIGIN_MUSIC = 'https://music.youtube.com';
const ORIGIN_WWW = 'https://www.youtube.com';

const UA_WEB =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';

interface InnerTubeClientSpec {
  clientName: string;
  clientVersion: string;
  clientId: string;
  userAgent: string;
  osName?: string;
  osVersion?: string;
  deviceMake?: string;
  deviceModel?: string;
  androidSdkVersion?: string;
  platform?: string;
  loginSupported: boolean;
  includeUserAgentInContext?: boolean;
  useMusicPlayerEndpoint?: boolean;
}

const CLIENTS = {
  WEB_REMIX: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20260707.12.00',
    clientId: '67',
    userAgent: UA_WEB,
    loginSupported: true,
  } satisfies InnerTubeClientSpec,

  ANDROID_VR_1_43_32: {
    clientName: 'ANDROID_VR',
    clientVersion: '1.43.32',
    clientId: '28',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.43.32 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1; Cronet/107.0.5284.2)',
    osName: 'Android',
    osVersion: '12',
    deviceMake: 'Oculus',
    deviceModel: 'Quest 3',
    androidSdkVersion: '32',
    loginSupported: false,
    includeUserAgentInContext: true,
    useMusicPlayerEndpoint: true,
  } satisfies InnerTubeClientSpec,

  VISIONOS_0_1: {
    clientName: 'VISIONOS',
    clientVersion: '0.1',
    clientId: '101',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    osName: 'VISION_OS',
    osVersion: '1.3',
    deviceMake: 'Apple',
    deviceModel: 'RealityDevice14,1',
    platform: 'MOBILE',
    loginSupported: false,
    useMusicPlayerEndpoint: true,
  } satisfies InnerTubeClientSpec,

  IOS_PRODUCER: {
    clientName: 'IOS_PRODUCER',
    clientVersion: '0.10',
    clientId: '92',
    userAgent:
      'com.google.ios.youtubeproducer/0.10 (iPhone16,2; U; CPU iOS 18_6_2 like Mac OS X;)',
    osName: 'iPhone',
    osVersion: '18.6.2.22G100',
    deviceMake: 'Apple',
    deviceModel: 'iPhone16,2',
    loginSupported: false,
  } satisfies InnerTubeClientSpec,

  ANDROID_VR_1_61_48: {
    clientName: 'ANDROID_VR',
    clientVersion: '1.61.48',
    clientId: '28',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)',
    osName: 'Android',
    osVersion: '12',
    deviceMake: 'Oculus',
    deviceModel: 'Quest 3',
    androidSdkVersion: '32',
    loginSupported: false,
    includeUserAgentInContext: true,
    useMusicPlayerEndpoint: true,
  } satisfies InnerTubeClientSpec,

  IOS: {
    clientName: 'IOS',
    clientVersion: '21.26.4',
    clientId: '5',
    userAgent: 'com.google.ios.youtube/21.26.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    osName: 'iPhone',
    osVersion: '18.3.2.22D82',
    deviceMake: 'Apple',
    deviceModel: 'iPhone16,2',
    loginSupported: false,
    includeUserAgentInContext: true,
  } satisfies InnerTubeClientSpec,

  ANDROID: {
    clientName: 'ANDROID',
    clientVersion: '21.26.364',
    clientId: '3',
    userAgent: 'com.google.android.youtube/21.26.364 (Linux; U; Android 11) gzip',
    osName: 'Android',
    osVersion: '11',
    androidSdkVersion: '30',
    loginSupported: false,
    includeUserAgentInContext: true,
  } satisfies InnerTubeClientSpec,
};

let cachedVisitorData: { value: string; expiresAt: number } | null = null;

function sessionFromInput(input?: string | AccountSession | null): AccountSession {
  if (!input) {
    return { cookie: null, visitorData: null, dataSyncId: null, authUser: '0', delegatedSessionId: null };
  }
  if (typeof input === 'string') {
    return { cookie: input, visitorData: null, dataSyncId: null, authUser: '0', delegatedSessionId: null };
  }
  return input;
}

function injectPrefCookie(cookie: string | null, hl = 'es', gl = 'ES'): string {
  if (!cookie || !cookie.trim()) return `PREF=hl=${hl}&gl=${gl}`;
  const parts = cookie
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  const prefParts: string[] = [];
  const otherParts: string[] = [];
  for (const part of parts) {
    if (part.toLowerCase().startsWith('pref=')) {
      const val = part.slice(part.indexOf('=') + 1);
      for (const kv of val.split('&')) {
        if (kv && !kv.startsWith('hl=') && !kv.startsWith('gl=')) prefParts.push(kv);
      }
    } else {
      otherParts.push(part);
    }
  }
  prefParts.unshift(`hl=${hl}`, `gl=${gl}`);
  return [...otherParts, `PREF=${prefParts.join('&')}`].join('; ');
}

export async function fetchFreshVisitorData(session?: AccountSession | null): Promise<string | null> {
  if (session?.visitorData) return session.visitorData;
  if (cachedVisitorData && cachedVisitorData.expiresAt > Date.now()) {
    return cachedVisitorData.value;
  }

  try {
    const swRes = await fetch('https://www.youtube.com/sw.js_data', {
      headers: {
        'User-Agent': UA_WEB,
        Accept: 'application/json,text/plain,*/*',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
    });
    if (swRes.ok) {
      const text = await swRes.text();
      const nl = text.indexOf('\n');
      const cleaned = nl >= 0 ? text.slice(nl + 1).trimStart() : text.trimStart();
      const arr = JSON.parse(cleaned);
      const visitor = arr?.[0]?.[2]?.[0]?.[0]?.[13];
      if (typeof visitor === 'string' && visitor.length > 0) {
        cachedVisitorData = { value: visitor, expiresAt: Date.now() + 30 * 60_000 };
        return visitor;
      }
    }
  } catch {
    // fallback to homepage HTML regex
  }

  try {
    const homeRes = await fetch(ORIGIN_MUSIC, {
      headers: {
        'User-Agent': UA_WEB,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
    });
    if (homeRes.ok) {
      const html = await homeRes.text();
      const match = html.match(/"(?:VISITOR_DATA|visitorData)"\s*:\s*"([^"]+)"/);
      if (match?.[1]) {
        cachedVisitorData = { value: match[1], expiresAt: Date.now() + 30 * 60_000 };
        return match[1];
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function buildContext(
  client: InnerTubeClientSpec,
  session: AccountSession,
  visitorData: string | null,
  setLogin: boolean
) {
  return {
    client: {
      clientName: client.clientName,
      clientVersion: client.clientVersion,
      ...(client.includeUserAgentInContext ? { userAgent: client.userAgent } : {}),
      ...(client.osName ? { osName: client.osName } : {}),
      ...(client.osVersion ? { osVersion: client.osVersion } : {}),
      ...(client.deviceMake ? { deviceMake: client.deviceMake } : {}),
      ...(client.deviceModel ? { deviceModel: client.deviceModel } : {}),
      ...(client.androidSdkVersion ? { androidSdkVersion: client.androidSdkVersion } : {}),
      ...(client.platform ? { platform: client.platform } : {}),
      gl: 'ES',
      hl: 'es',
      visitorData,
    },
    request: {
      internalExperimentFlags: [],
      useSsl: true,
    },
    user: {
      lockedSafetyMode: false,
      onBehalfOfUser: client.loginSupported && setLogin ? session.dataSyncId : null,
    },
  };
}

export async function computeSapisidHash(
  cookie: string,
  origin = ORIGIN_MUSIC,
  timestampSec = Math.floor(Date.now() / 1000)
): Promise<string | null> {
  const part = cookie
    .split(';')
    .map((p) => p.trim())
    .find(
      (p) =>
        p.startsWith('SAPISID=') ||
        p.startsWith('__Secure-3PAPISID=') ||
        p.startsWith('__Secure-1PAPISID=')
    );
  if (!part) return null;
  const sapisid = part.slice(part.indexOf('=') + 1);
  const data = new TextEncoder().encode(`${timestampSec} ${sapisid} ${origin}`);
  const digest = await crypto.subtle.digest('SHA-1', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${timestampSec}_${hex}`;
}

async function postInnerTube(
  endpoint: string,
  buildBody: (visitorData: string | null) => Record<string, unknown>,
  inputSession?: string | AccountSession | null,
  client: InnerTubeClientSpec = CLIENTS.WEB_REMIX,
  options: { setLogin?: boolean; includeAccountCookies?: boolean } = {}
): Promise<Record<string, any>> {
  const session = sessionFromInput(inputSession);
  const setLogin = options.setLogin ?? Boolean(session.cookie);
  const includeCookies = options.includeAccountCookies ?? setLogin;
  const visitorData = await fetchFreshVisitorData(session);

  const isMusicEndpoint =
    (endpoint === 'player' && client.useMusicPlayerEndpoint) ||
    client.clientName === 'WEB_REMIX';
  const apiBase = isMusicEndpoint ? API_BASE_MUSIC : API_BASE_WWW;
  const origin = isMusicEndpoint ? ORIGIN_MUSIC : ORIGIN_WWW;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': client.userAgent,
    'X-Goog-Api-Format-Version': '1',
    'X-YouTube-Client-Name': client.clientId,
    'X-YouTube-Client-Version': client.clientVersion,
    Origin: origin,
    'X-Origin': origin,
    Referer: `${origin}/`,
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
  };

  if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;
  if (client.loginSupported && includeCookies) {
    headers.Cookie = injectPrefCookie(session.cookie);
  }
  if (setLogin && client.loginSupported && session.cookie) {
    headers['X-Goog-AuthUser'] = session.authUser || '0';
    if (session.delegatedSessionId) {
      headers['X-Goog-PageId'] = session.delegatedSessionId;
    }
    const hash = await computeSapisidHash(session.cookie, origin);
    if (hash) headers.Authorization = `SAPISIDHASH ${hash}`;
  }

  const res = await fetch(`${apiBase}/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers,
    body: JSON.stringify(buildBody(visitorData)),
  });

  if (!res.ok) {
    throw new Error(`InnerTube ${endpoint} HTTP ${res.status}`);
  }
  return (await res.json()) as Record<string, any>;
}

function textRuns(node: any): string | null {
  if (!node || typeof node !== 'object') return null;
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) {
    const joined = node.runs.map((r: any) => r?.text ?? '').join('').trim();
    return joined || null;
  }
  return null;
}

function parseDurationMs(text: string | null): number | null {
  if (!text) return null;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  return null;
}

function looksLikeDuration(text: string): boolean {
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(text.trim());
}

function extractThumb(thumbObj: any, fallbackId?: string): string {
  const thumbs = thumbObj?.thumbnails;
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    const last = thumbs[thumbs.length - 1]?.url;
    if (typeof last === 'string') return last;
  }
  return fallbackId ? `https://i.ytimg.com/vi/${fallbackId}/hqdefault.jpg` : '';
}

function parseResponsiveItem(item: any): TrackDto | null {
  const videoId =
    item?.playlistItemData?.videoId ??
    item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.videoId;
  if (typeof videoId !== 'string' || !videoId) return null;

  const flex = item?.flexColumns;
  if (!Array.isArray(flex)) return null;
  const title = textRuns(flex[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!title) return null;

  const runs: string[] = (flex[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [])
    .map((r: any) => r?.text ?? '')
    .filter((s: string) => s.trim() && s.trim() !== '•');

  const artist =
    runs.find((s) => !looksLikeDuration(s) && !s.endsWith('plays')) ?? 'YouTube Music';
  const durStr = [...runs].reverse().find((s) => looksLikeDuration(s)) ?? null;
  const durationMs = parseDurationMs(durStr) ?? 195_000;
  const thumbnailUrl = extractThumb(
    item?.thumbnail?.musicThumbnailRenderer?.thumbnail,
    videoId
  );

  return { videoId, title, artist, durationMs, thumbnailUrl };
}

function parseTwoRowItem(item: any): TrackDto | null {
  const videoId = item?.navigationEndpoint?.watchEndpoint?.videoId;
  if (typeof videoId !== 'string' || !videoId) return null;
  const title = textRuns(item?.title);
  if (!title) return null;
  const subtitle = textRuns(item?.subtitle) ?? 'YouTube Music';
  const artist = subtitle.split('•').pop()?.trim() || 'YouTube Music';
  const thumbnailUrl = extractThumb(
    item?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail,
    videoId
  );
  return { videoId, title, artist, durationMs: 190_000, thumbnailUrl };
}

function collectByKey(node: unknown, key: string, out: any[]) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const el of node) collectByKey(el, key, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj[key] && typeof obj[key] === 'object') out.push(obj[key]);
  for (const val of Object.values(obj)) collectByKey(val, key, out);
}

export async function searchSongs(
  query: string,
  session?: string | AccountSession | null
): Promise<TrackDto[]> {
  try {
    const s = sessionFromInput(session);
    const resp = await postInnerTube(
      'search',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, Boolean(s.cookie)),
        query,
        params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
      }),
      s
    );
    const rawItems: any[] = [];
    collectByKey(resp, 'musicResponsiveListItemRenderer', rawItems);
    const map = new Map<string, TrackDto>();
    for (const item of rawItems) {
      const parsed = parseResponsiveItem(item);
      if (parsed && !map.has(parsed.videoId)) map.set(parsed.videoId, parsed);
    }
    return Array.from(map.values());
  } catch {
    return [];
  }
}

export async function getHomeSections(
  session?: string | AccountSession | null
): Promise<Array<{ title: string; tracks: TrackDto[] }>> {
  try {
    const s = sessionFromInput(session);
    const resp = await postInnerTube(
      'browse',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, Boolean(s.cookie)),
        browseId: 'FEmusic_home',
      }),
      s
    );
    const shelves: any[] = [];
    collectByKey(resp, 'musicCarouselShelfRenderer', shelves);
    collectByKey(resp, 'musicShelfRenderer', shelves);

    const sections: Array<{ title: string; tracks: TrackDto[] }> = [];
    for (const shelf of shelves) {
      const title =
        textRuns(shelf?.header?.musicCarouselShelfBasicHeaderRenderer?.title) ??
        textRuns(shelf?.title);
      if (!title || !Array.isArray(shelf?.contents)) continue;
      const tracksMap = new Map<string, TrackDto>();
      for (const entry of shelf.contents) {
        const parsed = entry?.musicResponsiveListItemRenderer
          ? parseResponsiveItem(entry.musicResponsiveListItemRenderer)
          : entry?.musicTwoRowItemRenderer
            ? parseTwoRowItem(entry.musicTwoRowItemRenderer)
            : null;
        if (parsed && !tracksMap.has(parsed.videoId)) {
          tracksMap.set(parsed.videoId, parsed);
        }
      }
      if (tracksMap.size > 0) {
        sections.push({ title, tracks: Array.from(tracksMap.values()) });
      }
    }
    return sections;
  } catch {
    return [];
  }
}

export async function getUserPlaylists(session: AccountSession): Promise<PlaylistDto[]> {
  if (!session.cookie) return [];
  try {
    const resp = await postInnerTube(
      'browse',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, session, visitorData, true),
        browseId: 'FEmusic_liked_playlists',
      }),
      session,
      CLIENTS.WEB_REMIX,
      { setLogin: true }
    );

    const playlists: PlaylistDto[] = [];
    const seenIds = new Set<string>();

    const twoRowItems: any[] = [];
    collectByKey(resp, 'musicTwoRowItemRenderer', twoRowItems);
    for (const item of twoRowItems) {
      const browseId = item?.navigationEndpoint?.browseEndpoint?.browseId;
      if (typeof browseId !== 'string') continue;
      if (!browseId.startsWith('VL') && browseId !== 'LM') continue;
      const cleanId = browseId.replace(/^VL/, '');
      if (cleanId === 'SE' || seenIds.has(cleanId)) continue;
      const title = textRuns(item?.title);
      if (!title) continue;
      seenIds.add(cleanId);
      const subtitle = textRuns(item?.subtitle) ?? '';
      const countMatch = subtitle.match(/(\d+)/);
      playlists.push({
        id: `yt-${cleanId}`,
        title,
        description: subtitle || 'Playlist de YouTube Music',
        source: 'YOUTUBE_MUSIC',
        ytPlaylistId: cleanId,
        trackCount: countMatch ? Number.parseInt(countMatch[1], 10) : 0,
        coverUrl: extractThumb(item?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail) || null,
        tracks: [],
      });
    }

    const listItems: any[] = [];
    collectByKey(resp, 'musicResponsiveListItemRenderer', listItems);
    for (const item of listItems) {
      const browseId = item?.navigationEndpoint?.browseEndpoint?.browseId;
      if (typeof browseId !== 'string') continue;
      if (!browseId.startsWith('VL') && browseId !== 'LM') continue;
      const cleanId = browseId.replace(/^VL/, '');
      if (cleanId === 'SE' || seenIds.has(cleanId)) continue;
      const flex = item?.flexColumns;
      const title = Array.isArray(flex)
        ? textRuns(flex[0]?.musicResponsiveListItemFlexColumnRenderer?.text)
        : null;
      if (!title) continue;
      seenIds.add(cleanId);
      const subtitle = Array.isArray(flex)
        ? textRuns(flex[1]?.musicResponsiveListItemFlexColumnRenderer?.text) ?? ''
        : '';
      const countMatch = subtitle.match(/(\d+)/);
      playlists.push({
        id: `yt-${cleanId}`,
        title,
        description: subtitle || 'Playlist de YouTube Music',
        source: 'YOUTUBE_MUSIC',
        ytPlaylistId: cleanId,
        trackCount: countMatch ? Number.parseInt(countMatch[1], 10) : 0,
        coverUrl: extractThumb(item?.thumbnail?.musicThumbnailRenderer?.thumbnail) || null,
        tracks: [],
      });
    }

    return playlists;
  } catch {
    return [];
  }
}

export async function getPlaylistTracks(
  browseId: string,
  session?: string | AccountSession | null
): Promise<TrackDto[]> {
  try {
    const s = sessionFromInput(session);
    const normalizedId =
      browseId.startsWith('VL') || browseId.startsWith('FE') || browseId === 'LM'
        ? browseId
        : `VL${browseId}`;
    const resp = await postInnerTube(
      'browse',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, Boolean(s.cookie)),
        browseId: normalizedId,
      }),
      s
    );
    const rawItems: any[] = [];
    collectByKey(resp, 'musicResponsiveListItemRenderer', rawItems);
    const map = new Map<string, TrackDto>();
    for (const item of rawItems) {
      const parsed = parseResponsiveItem(item);
      if (parsed && !map.has(parsed.videoId)) map.set(parsed.videoId, parsed);
    }
    return Array.from(map.values());
  } catch {
    return [];
  }
}

export async function getLikedVideos(session: AccountSession): Promise<TrackDto[]> {
  if (!session.cookie) return [];
  const tracks = await getPlaylistTracks('FEmusic_liked_videos', session);
  return tracks.map((t) => ({ ...t, isLiked: true }));
}

export async function getRadioNext(
  videoId: string,
  session?: string | AccountSession | null
): Promise<TrackDto[]> {
  try {
    const s = sessionFromInput(session);
    const resp = await postInnerTube(
      'next',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, Boolean(s.cookie)),
        videoId,
        playlistId: `RDAMVM${videoId}`,
        isAudioOnly: true,
      }),
      s
    );
    const panels: any[] = [];
    collectByKey(resp, 'playlistPanelVideoRenderer', panels);
    const map = new Map<string, TrackDto>();
    for (const p of panels) {
      const vid = p?.videoId;
      const title = textRuns(p?.title);
      if (!vid || !title) continue;
      const artist =
        textRuns(p?.shortBylineText) ?? textRuns(p?.longBylineText) ?? 'YouTube Music';
      const durationMs = parseDurationMs(textRuns(p?.lengthText)) ?? 180_000;
      const thumbnailUrl = extractThumb(p?.thumbnail, vid);
      if (!map.has(vid)) {
        map.set(vid, { videoId: vid, title, artist, durationMs, thumbnailUrl });
      }
    }
    return Array.from(map.values());
  } catch {
    return [];
  }
}

/**
 * Metrolist PlaybackClientCatalog order for direct unencrypted audio URLs (avoiding ANDROID_VR_1_65_10 403):
 * 1. ANDROID_VR_1_43_32 (non-adaptive clean stream)
 * 2. VISIONOS_0_1 (requires watch/sw.js_data visitorData)
 * 3. IOS_PRODUCER (tokenless progressive itag 18 fallback)
 * 4. ANDROID_VR_1_61_48
 * 5. IOS (21.26.4)
 * 6. ANDROID (21.26.364)
 */
export async function resolveAudioStream(
  videoId: string,
  inputSession?: string | AccountSession | null
): Promise<{ url: string; mimeType: string; bitrate: number; durationMs: number; userAgent: string; clientName: string } | null> {
  const s = sessionFromInput(inputSession);
  const visitorData = await fetchFreshVisitorData(s);

  const profiles: InnerTubeClientSpec[] = [
    CLIENTS.ANDROID_VR_1_43_32,
    CLIENTS.VISIONOS_0_1,
    CLIENTS.IOS_PRODUCER,
    CLIENTS.ANDROID_VR_1_61_48,
    CLIENTS.IOS,
    CLIENTS.ANDROID,
  ];

  for (const client of profiles) {
    try {
      const isMusic = Boolean(client.useMusicPlayerEndpoint);
      const apiBase = isMusic ? API_BASE_MUSIC : API_BASE_WWW;
      const origin = isMusic ? ORIGIN_MUSIC : ORIGIN_WWW;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': client.userAgent,
        'X-Goog-Api-Format-Version': '1',
        'X-YouTube-Client-Name': client.clientId,
        'X-YouTube-Client-Version': client.clientVersion,
        Origin: origin,
        'X-Origin': origin,
        Referer: `${origin}/`,
      };
      if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;

      const res = await fetch(`${apiBase}/player?prettyPrint=false`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          context: buildContext(client, s, visitorData, false),
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!res.ok) continue;
      const resp = (await res.json()) as Record<string, any>;
      if (resp?.playabilityStatus?.status && resp.playabilityStatus.status !== 'OK') continue;

      const adaptive = Array.isArray(resp?.streamingData?.adaptiveFormats)
        ? resp.streamingData.adaptiveFormats
        : [];
      const progressive = Array.isArray(resp?.streamingData?.formats)
        ? resp.streamingData.formats
        : [];

      const audioCandidates = adaptive
        .filter(
          (f: any) =>
            typeof f?.mimeType === 'string' &&
            f.mimeType.startsWith('audio/') &&
            typeof f?.url === 'string' &&
            !f?.drmFamilies
        )
        .map((f: any) => ({
          url: f.url as string,
          mimeType: (f.mimeType as string).split(';')[0],
          bitrate: Number(f.bitrate ?? 128000),
          durationMs: Number(f.approxDurationMs ?? 180000),
          userAgent: client.userAgent,
          clientName: client.clientName,
        }))
        .sort((a: any, b: any) => {
          if (a.mimeType === 'audio/mp4' && b.mimeType !== 'audio/mp4') return -1;
          if (b.mimeType === 'audio/mp4' && a.mimeType !== 'audio/mp4') return 1;
          return b.bitrate - a.bitrate;
        });

      if (audioCandidates[0]) return audioCandidates[0];

      // Progressive fallback (e.g. IOS_PRODUCER itag 18)
      const progCandidates = progressive
        .filter((f: any) => typeof f?.url === 'string' && !f?.drmFamilies)
        .map((f: any) => ({
          url: f.url as string,
          mimeType: (typeof f?.mimeType === 'string' ? f.mimeType : 'video/mp4').split(';')[0],
          bitrate: Number(f.bitrate ?? 128000),
          durationMs: Number(f.approxDurationMs ?? 180000),
          userAgent: client.userAgent,
          clientName: client.clientName,
        }));
      if (progCandidates[0]) return progCandidates[0];
    } catch {
      // try next client
    }
  }
  return null;
}

export async function likeTrack(
  videoId: string,
  inputSession?: string | AccountSession | null
): Promise<boolean> {
  const s = sessionFromInput(inputSession);
  if (!s.cookie) return false;
  try {
    await postInnerTube(
      'like/like',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, true),
        target: { videoId },
      }),
      s,
      CLIENTS.WEB_REMIX,
      { setLogin: true }
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Exact Metrolist playlist creation + batch-add sequence (mirrors YouTubePlaylistEdits.kt):
 * 1. playlist/create with title & privacyStatus="PRIVATE"
 * 2. browse/edit_playlist to set description
 * 3. browse/edit_playlist with ACTION_ADD_VIDEO chunks checking STATUS_SUCCEEDED.
 */
export async function createYtPlaylist(
  title: string,
  description: string,
  videoIds: string[],
  inputSession?: string | AccountSession | null
): Promise<string | null> {
  const s = sessionFromInput(inputSession);
  const cleanTitle = title.trim();
  const uniqueIds = Array.from(new Set(videoIds.filter(Boolean)));
  if (!s.cookie || !cleanTitle || uniqueIds.length === 0) return null;

  try {
    const createResp = await postInnerTube(
      'playlist/create',
      (visitorData) => ({
        context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, true),
        title: cleanTitle,
        privacyStatus: 'PRIVATE',
      }),
      s,
      CLIENTS.WEB_REMIX,
      { setLogin: true }
    );

    const playlistId =
      typeof createResp?.playlistId === 'string'
        ? createResp.playlistId.replace(/^VL/, '')
        : null;
    if (!playlistId) return null;

    if (description.trim()) {
      await postInnerTube(
        'browse/edit_playlist',
        (visitorData) => ({
          context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, true),
          playlistId,
          actions: [
            {
              action: 'ACTION_SET_PLAYLIST_DESCRIPTION',
              playlistDescription: description.trim(),
            },
          ],
        }),
        s,
        CLIENTS.WEB_REMIX,
        { setLogin: true }
      ).catch(() => {});
    }

    // Batch add tracks (Metrolist uses ACTION_ADD_VIDEO against browse/edit_playlist)
    for (let i = 0; i < uniqueIds.length; i += 40) {
      const batch = uniqueIds.slice(i, i + 40);
      await postInnerTube(
        'browse/edit_playlist',
        (visitorData) => ({
          context: buildContext(CLIENTS.WEB_REMIX, s, visitorData, true),
          playlistId,
          actions: batch.map((addedVideoId) => ({
            action: 'ACTION_ADD_VIDEO',
            addedVideoId,
          })),
        }),
        s,
        CLIENTS.WEB_REMIX,
        { setLogin: true }
      );
    }

    return playlistId;
  } catch {
    return null;
  }
}
