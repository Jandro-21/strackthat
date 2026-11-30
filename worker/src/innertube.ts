import { TrackDto } from './types';

const BASE_URL = 'https://music.youtube.com/youtubei/v1';
const YT_API_BASE = 'https://youtubei.googleapis.com/youtubei/v1';
const ORIGIN = 'https://music.youtube.com';
const UA_WEB =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export const UA_ANDROID_MUSIC =
  'com.google.android.apps.youtube.music/7.16.53 (Linux; U; Android 14) gzip';
export const UA_IOS =
  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';

function webRemixContext() {
  return {
    client: {
      clientName: 'WEB_REMIX',
      clientVersion: '1.20241204.01.00',
      hl: 'es',
      gl: 'ES',
    },
  };
}

function androidMusicContext() {
  return {
    client: {
      clientName: 'ANDROID_MUSIC',
      clientVersion: '7.16.53',
      androidSdkVersion: 34,
      hl: 'es',
      gl: 'ES',
    },
  };
}

export async function computeSapisidHash(
  cookie: string,
  timestampSec = Math.floor(Date.now() / 1000)
): Promise<string | null> {
  const part = cookie
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith('SAPISID=') || p.startsWith('__Secure-3PAPISID='));
  if (!part) return null;
  const sapisid = part.slice(part.indexOf('=') + 1);
  const data = new TextEncoder().encode(`${timestampSec} ${sapisid} ${ORIGIN}`);
  const digest = await crypto.subtle.digest('SHA-1', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${timestampSec}_${hex}`;
}

async function postInnerTube(
  endpoint: string,
  body: unknown,
  cookie?: string | null,
  userAgent = UA_WEB
): Promise<Record<string, any>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': userAgent,
    Origin: ORIGIN,
    Referer: `${ORIGIN}/`,
    'X-YouTube-Client-Name': userAgent === UA_ANDROID_MUSIC ? '21' : '67',
    'X-YouTube-Client-Version':
      userAgent === UA_ANDROID_MUSIC ? '7.16.53' : '1.20241204.01.00',
  };

  if (cookie) {
    headers.Cookie = cookie;
    const hash = await computeSapisidHash(cookie);
    if (hash) headers.Authorization = `SAPISIDHASH ${hash}`;
  }

  const res = await fetch(`${BASE_URL}/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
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

function extractThumb(thumbObj: any, videoId: string): string {
  const thumbs = thumbObj?.thumbnails;
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    const last = thumbs[thumbs.length - 1]?.url;
    if (typeof last === 'string') return last;
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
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

export async function searchSongs(query: string, cookie?: string | null): Promise<TrackDto[]> {
  try {
    const resp = await postInnerTube(
      'search',
      {
        context: webRemixContext(),
        query,
        params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
      },
      cookie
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
  cookie?: string | null
): Promise<Array<{ title: string; tracks: TrackDto[] }>> {
  try {
    const resp = await postInnerTube(
      'browse',
      { context: webRemixContext(), browseId: 'FEmusic_home' },
      cookie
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

export async function getRadioNext(videoId: string, cookie?: string | null): Promise<TrackDto[]> {
  try {
    const resp = await postInnerTube(
      'next',
      {
        context: webRemixContext(),
        videoId,
        playlistId: `RDAMVM${videoId}`,
        isAudioOnly: true,
      },
      cookie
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

function iosContext() {
  return {
    client: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceModel: 'iPhone16,2',
      hl: 'es',
      gl: 'ES',
    },
  };
}

export async function resolveAudioStream(
  videoId: string,
  cookie?: string | null
): Promise<{ url: string; mimeType: string; bitrate: number; durationMs: number; userAgent: string } | null> {
  const attempts: Array<{ url: string; context: unknown; ua: string; useCookie: boolean }> = [];
  if (cookie) {
    attempts.push({
      url: `${BASE_URL}/player?prettyPrint=false`,
      context: androidMusicContext(),
      ua: UA_ANDROID_MUSIC,
      useCookie: true,
    });
  }
  attempts.push({
    url: `${YT_API_BASE}/player?prettyPrint=false`,
    context: iosContext(),
    ua: UA_IOS,
    useCookie: false,
  });

  for (const attempt of attempts) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': attempt.ua,
      };
      if (attempt.useCookie && cookie) {
        headers.Cookie = cookie;
        headers.Origin = ORIGIN;
        const hash = await computeSapisidHash(cookie);
        if (hash) headers.Authorization = `SAPISIDHASH ${hash}`;
      }
      const res = await fetch(attempt.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          context: attempt.context,
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!res.ok) continue;
      const resp = (await res.json()) as Record<string, any>;
      const adaptive = resp?.streamingData?.adaptiveFormats;
      if (!Array.isArray(adaptive)) continue;

      const audio = adaptive
        .filter(
          (f: any) =>
            typeof f?.mimeType === 'string' &&
            f.mimeType.startsWith('audio/') &&
            typeof f?.url === 'string'
        )
        .map((f: any) => ({
          url: f.url as string,
          mimeType: (f.mimeType as string).split(';')[0],
          bitrate: Number(f.bitrate ?? 128000),
          durationMs: Number(f.approxDurationMs ?? 180000),
          userAgent: attempt.ua,
        }))
        .sort((a, b) => {
          if (a.mimeType === 'audio/mp4' && b.mimeType !== 'audio/mp4') return -1;
          if (b.mimeType === 'audio/mp4' && a.mimeType !== 'audio/mp4') return 1;
          return b.bitrate - a.bitrate;
        });

      if (audio[0]) return audio[0];
    } catch {
      // try next client profile
    }
  }
  return null;
}

export async function likeTrack(videoId: string, cookie?: string | null): Promise<boolean> {
  if (!cookie) return false;
  try {
    await postInnerTube(
      'like/like',
      { context: webRemixContext(), target: { videoId } },
      cookie
    );
    return true;
  } catch {
    return false;
  }
}

export async function createYtPlaylist(
  title: string,
  description: string,
  videoIds: string[],
  cookie?: string | null
): Promise<string | null> {
  if (!cookie || videoIds.length === 0) return null;
  try {
    const resp = await postInnerTube(
      'playlist/create',
      {
        context: webRemixContext(),
        title,
        description,
        privacyStatus: 'PRIVATE',
        videoIds: Array.from(new Set(videoIds)),
      },
      cookie
    );
    return typeof resp?.playlistId === 'string' ? resp.playlistId : null;
  } catch {
    return null;
  }
}
