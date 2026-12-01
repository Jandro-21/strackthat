import {
  AudioPlayer,
  AudioSource,
  createAudioPlayer,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { Platform } from 'react-native';
import { strackthatApi } from '../api/client';
import { Track } from '../types/music';

export interface PlaybackStatusPayload {
  playing: boolean;
  isBuffering: boolean;
  currentTimeSec: number;
  durationSec: number;
  didJustFinish: boolean;
  error?: string | null;
}

const UA_ANDROID_VR_143 =
  'com.google.android.apps.youtube.vr.oculus/1.43.32 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1; Cronet/107.0.5284.2)';
const UA_VISIONOS =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const UA_IOS_PRODUCER =
  'com.google.ios.youtubeproducer/0.10 (iPhone16,2; U; CPU iOS 18_6_2 like Mac OS X;)';
const UA_IOS =
  'com.google.ios.youtube/21.26.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
const UA_WEB =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';

let cachedVisitorData: { value: string; expiresAt: number } | null = null;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 7000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getVisitorData(): Promise<string | null> {
  if (cachedVisitorData && cachedVisitorData.expiresAt > Date.now()) {
    return cachedVisitorData.value;
  }
  try {
    const res = await fetchWithTimeout(
      'https://www.youtube.com/sw.js_data',
      {
        headers: {
          'User-Agent': UA_WEB,
          Accept: 'application/json,text/plain,*/*',
        },
      },
      4000
    );
    if (res.ok) {
      const text = await res.text();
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
    // ignore
  }
  return null;
}

interface PlayerProfile {
  endpoint: string;
  origin: string;
  clientId: string;
  clientVersion: string;
  ua: string;
  client: Record<string, unknown>;
}

async function queryInnerTubePlayer(
  videoId: string,
  profile: PlayerProfile,
  visitorData: string | null
): Promise<AudioSource[]> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': profile.ua,
      'X-Goog-Api-Format-Version': '1',
      'X-YouTube-Client-Name': profile.clientId,
      'X-YouTube-Client-Version': profile.clientVersion,
      Origin: profile.origin,
      'X-Origin': profile.origin,
      Referer: `${profile.origin}/`,
    };
    if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;

    const res = await fetchWithTimeout(profile.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        context: {
          client: {
            hl: 'es',
            gl: 'ES',
            visitorData,
            ...profile.client,
          },
          request: { internalExperimentFlags: [], useSsl: true },
        },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      playabilityStatus?: { status?: string };
      streamingData?: {
        adaptiveFormats?: Array<{
          mimeType?: string;
          url?: string;
          bitrate?: number;
          drmFamilies?: unknown;
        }>;
        formats?: Array<{
          mimeType?: string;
          url?: string;
          bitrate?: number;
          drmFamilies?: unknown;
        }>;
        hlsManifestUrl?: string;
      };
    };

    if (data.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') {
      return [];
    }

    const adaptive = (data.streamingData?.adaptiveFormats ?? [])
      .filter((f) => f.mimeType?.startsWith('audio/') && f.url && !f.drmFamilies)
      .sort((a, b) => {
        const aMp4 = a.mimeType?.startsWith('audio/mp4') ? 1 : 0;
        const bMp4 = b.mimeType?.startsWith('audio/mp4') ? 1 : 0;
        if (aMp4 !== bMp4) return bMp4 - aMp4;
        return (b.bitrate ?? 0) - (a.bitrate ?? 0);
      })
      .map((f) => ({ uri: f.url!, headers: { 'User-Agent': profile.ua } }));

    const progressive = (data.streamingData?.formats ?? [])
      .filter((f) => f.url && !f.drmFamilies)
      .map((f) => ({ uri: f.url!, headers: { 'User-Agent': profile.ua } }));

    const hls = data.streamingData?.hlsManifestUrl
      ? [{ uri: data.streamingData.hlsManifestUrl, headers: { 'User-Agent': profile.ua } }]
      : [];

    return [...adaptive, ...hls, ...progressive];
  } catch {
    return [];
  }
}

async function resolvePlayableCandidates(videoId: string): Promise<AudioSource[]> {
  const visitorData = await getVisitorData();
  const candidates: AudioSource[] = [];

  // Metrolist PlaybackClientCatalog healthy stream order:
  // ANDROID_VR 1.43.32 -> VISIONOS 0.1 -> IOS_PRODUCER (itag 18) -> IOS 21.26.4 -> Backend proxy
  const profiles: PlayerProfile[] = [
    {
      endpoint: 'https://music.youtube.com/youtubei/v1/player?prettyPrint=false',
      origin: 'https://music.youtube.com',
      clientId: '28',
      clientVersion: '1.43.32',
      ua: UA_ANDROID_VR_143,
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.43.32',
        userAgent: UA_ANDROID_VR_143,
        osName: 'Android',
        osVersion: '12',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        androidSdkVersion: '32',
      },
    },
    {
      endpoint: 'https://music.youtube.com/youtubei/v1/player?prettyPrint=false',
      origin: 'https://music.youtube.com',
      clientId: '101',
      clientVersion: '0.1',
      ua: UA_VISIONOS,
      client: {
        clientName: 'VISIONOS',
        clientVersion: '0.1',
        osName: 'VISION_OS',
        osVersion: '1.3',
        deviceMake: 'Apple',
        deviceModel: 'RealityDevice14,1',
        platform: 'MOBILE',
      },
    },
    {
      endpoint: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
      origin: 'https://www.youtube.com',
      clientId: '92',
      clientVersion: '0.10',
      ua: UA_IOS_PRODUCER,
      client: {
        clientName: 'IOS_PRODUCER',
        clientVersion: '0.10',
        osName: 'iPhone',
        osVersion: '18.6.2.22G100',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
      },
    },
    {
      endpoint: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
      origin: 'https://www.youtube.com',
      clientId: '5',
      clientVersion: '21.26.4',
      ua: UA_IOS,
      client: {
        clientName: 'IOS',
        clientVersion: '21.26.4',
        userAgent: UA_IOS,
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
      },
    },
  ];

  // Probe the top two healthy clients in parallel for snappy startup
  const [vrSources, visionSources] = await Promise.all([
    queryInnerTubePlayer(videoId, profiles[0], visitorData),
    queryInnerTubePlayer(videoId, profiles[1], visitorData),
  ]);
  candidates.push(...vrSources, ...visionSources);

  if (candidates.length === 0) {
    const producerSources = await queryInnerTubePlayer(videoId, profiles[2], visitorData);
    candidates.push(...producerSources);
  }
  if (candidates.length === 0) {
    const iosSources = await queryInnerTubePlayer(videoId, profiles[3], visitorData);
    candidates.push(...iosSources);
  }

  // Always include backend proxy as guaranteed fallback (also supports Range seeking & cookies)
  candidates.push({ uri: strackthatApi.getStreamUrl(videoId) });

  // Deduplicate by URI
  const seen = new Set<string>();
  return candidates.filter((c) => {
    const uri = typeof c === 'object' && c !== null && 'uri' in c ? c.uri : undefined;
    if (!uri || seen.has(uri)) return false;
    seen.add(uri);
    return true;
  });
}

/**
 * Unified background audio & Swipe preview engine built on expo-audio (SDK 58).
 * Creates clean AudioPlayer instances per track with automatic source fallback.
 */
class StrackAudioEngine {
  private mainPlayer: AudioPlayer | null = null;
  private previewPlayer: AudioPlayer | null = null;
  private previewTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;
  private mainPlayToken = 0;
  private previewPlayToken = 0;

  async init() {
    if (this.initialized) return;
    this.initialized = true;
    try {
      if (Platform.OS === 'android') {
        await requestNotificationPermissionsAsync().catch(() => undefined);
      }
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
        allowsRecording: false,
        shouldRouteThroughEarpiece: false,
      });
    } catch (err) {
      console.warn('[AudioEngine] Failed to configure audio mode:', err);
    }
  }

  private releaseMainPlayer() {
    if (this.mainPlayer) {
      try {
        this.mainPlayer.clearLockScreenControls();
      } catch {
        // ignore
      }
      try {
        this.mainPlayer.removeAllListeners('playbackStatusUpdate');
        this.mainPlayer.pause();
        this.mainPlayer.remove();
      } catch {
        // ignore
      }
      this.mainPlayer = null;
    }
  }

  async playTrack(
    track: Track,
    onStatus?: (status: PlaybackStatusPayload) => void
  ): Promise<void> {
    const token = ++this.mainPlayToken;
    await this.init();
    this.stopPreview();
    this.releaseMainPlayer();

    const sources = await resolvePlayableCandidates(track.videoId);
    if (token !== this.mainPlayToken) return;

    if (sources.length === 0) {
      throw new Error('No se encontró ningún stream de audio compatible para esta canción.');
    }

    const startCandidate = (index: number) => {
      if (token !== this.mainPlayToken) return;
      const src = sources[index];
      if (!src) {
        onStatus?.({
          playing: false,
          isBuffering: false,
          currentTimeSec: 0,
          durationSec: track.durationMs / 1000,
          didJustFinish: false,
          error: 'El reproductor no pudo abrir el stream de audio.',
        });
        return;
      }

      this.releaseMainPlayer();
      const player = createAudioPlayer(
        { ...(src as Record<string, unknown>), name: track.title } as AudioSource,
        { updateInterval: 400, keepAudioSessionActive: true }
      );
      this.mainPlayer = player;

      let retried = false;
      let loadedOnce = false;
      const stallTimer = setTimeout(() => {
        if (token !== this.mainPlayToken || loadedOnce || retried) return;
        retried = true;
        if (index + 1 < sources.length) {
          startCandidate(index + 1);
        }
      }, 6500);

      player.addListener('playbackStatusUpdate', (status) => {
        if (token !== this.mainPlayToken) {
          clearTimeout(stallTimer);
          return;
        }
        if (status.isLoaded || status.playing) {
          loadedOnce = true;
          clearTimeout(stallTimer);
        }
        const errMsg = (status as unknown as { error?: string | null }).error;
        if (errMsg && !retried) {
          retried = true;
          clearTimeout(stallTimer);
          if (index + 1 < sources.length) {
            startCandidate(index + 1);
            return;
          }
        }
        onStatus?.({
          playing: status.playing,
          isBuffering: status.isBuffering,
          currentTimeSec: status.currentTime,
          durationSec: status.duration,
          didJustFinish: Boolean(status.didJustFinish),
          error: errMsg ?? null,
        });
      });

      player.play();

      // Activate lock-screen controls safely after starting playback
      try {
        player.setActiveForLockScreen(
          true,
          {
            title: track.title,
            artist: track.artist,
            albumTitle: track.album ?? 'Strackthat',
            artworkUrl: track.thumbnailUrl,
          },
          {
            showSeekForward: true,
            showSeekBackward: true,
          }
        );
      } catch {
        // Playback still works even if OS blocks lock-screen service
      }
    };

    startCandidate(0);
  }

  toggleMainPlayPause(): boolean {
    if (!this.mainPlayer) return false;
    if (this.mainPlayer.playing) {
      this.mainPlayer.pause();
      return false;
    }
    this.mainPlayer.play();
    return true;
  }

  async seekMain(seconds: number) {
    if (!this.mainPlayer) return;
    await this.mainPlayer.seekTo(Math.max(0, seconds));
  }

  async startSwipePreview(
    videoId: string,
    previewStartMs: number,
    previewDurationMs: number,
    onProgress?: (elapsedMs: number) => void,
    onError?: (err: string) => void
  ) {
    const token = ++this.previewPlayToken;
    await this.init();
    if (token !== this.previewPlayToken) return;

    if (this.mainPlayer?.playing) {
      this.mainPlayer.pause();
    }
    this.releasePreviewPlayer();

    const sources = await resolvePlayableCandidates(videoId);
    if (token !== this.previewPlayToken) return;
    if (sources.length === 0) {
      onError?.('Sin preview disponible');
      return;
    }

    const startSec = Math.max(0, previewStartMs / 1000);

    const startPreviewCandidate = (index: number) => {
      if (token !== this.previewPlayToken) return;
      const src = sources[index];
      if (!src) {
        onError?.('No se pudo reproducir el preview');
        return;
      }

      this.releasePreviewPlayer();
      const preview = createAudioPlayer(src, { updateInterval: 200 });
      this.previewPlayer = preview;

      let seekDone = false;
      let retried = false;
      let startedAt = 0;

      preview.addListener('playbackStatusUpdate', (status) => {
        if (token !== this.previewPlayToken) return;
        const errMsg = (status as unknown as { error?: string | null }).error;
        if (errMsg && !retried) {
          retried = true;
          if (index + 1 < sources.length) {
            startPreviewCandidate(index + 1);
            return;
          }
          onError?.(errMsg);
          return;
        }
        if (!seekDone && status.isLoaded) {
          seekDone = true;
          startedAt = Date.now();
          if (startSec > 0) {
            preview.seekTo(startSec).catch(() => undefined);
          }
        }
      });

      preview.play();

      this.previewTimer = setInterval(() => {
        if (token !== this.previewPlayToken) return;
        if (!startedAt || !preview.playing) return;
        const elapsed = Date.now() - startedAt;
        const loopedElapsed = elapsed % previewDurationMs;
        onProgress?.(loopedElapsed);
        if (elapsed > 0 && elapsed % previewDurationMs < 240 && preview.isLoaded) {
          preview.seekTo(startSec).catch(() => undefined);
        }
      }, 200);
    };

    startPreviewCandidate(0);
  }

  togglePreviewPlayPause(): boolean {
    if (!this.previewPlayer) return false;
    if (this.previewPlayer.playing) {
      this.previewPlayer.pause();
      return false;
    }
    this.previewPlayer.play();
    return true;
  }

  private releasePreviewPlayer() {
    if (this.previewTimer) {
      clearInterval(this.previewTimer);
      this.previewTimer = null;
    }
    if (this.previewPlayer) {
      try {
        this.previewPlayer.removeAllListeners('playbackStatusUpdate');
        this.previewPlayer.pause();
        this.previewPlayer.remove();
      } catch {
        // ignore
      }
      this.previewPlayer = null;
    }
  }

  stopPreview() {
    this.previewPlayToken++;
    this.releasePreviewPlayer();
  }
}

export const audioEngine = new StrackAudioEngine();
