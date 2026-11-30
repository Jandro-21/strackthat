import {
  AudioPlayer,
  AudioSource,
  createAudioPlayer,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { Platform } from 'react-native';
import { strackthatApi } from '../api/client';
import { useSettingsStore } from '../store/useSettingsStore';
import { Track } from '../types/music';

export interface PlaybackStatusPayload {
  playing: boolean;
  isBuffering: boolean;
  currentTimeSec: number;
  durationSec: number;
  didJustFinish: boolean;
  error?: string | null;
}

const UA_ANDROID_VR =
  'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const UA_IOS =
  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
const UA_ANDROID =
  'com.google.android.apps.youtube/20.10.38 (Linux; U; Android 14) gzip';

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

async function queryInnerTubePlayer(
  videoId: string,
  ua: string,
  client: Record<string, unknown>
): Promise<AudioSource[]> {
  try {
    const res = await fetchWithTimeout(
      'https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': ua,
        },
        body: JSON.stringify({
          context: { client: { hl: 'es', gl: 'ES', ...client } },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      streamingData?: {
        adaptiveFormats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
        formats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
        hlsManifestUrl?: string;
      };
    };

    const adaptive = (data.streamingData?.adaptiveFormats ?? [])
      .filter((f) => f.mimeType?.startsWith('audio/') && f.url)
      .sort((a, b) => {
        const aMp4 = a.mimeType?.startsWith('audio/mp4') ? 1 : 0;
        const bMp4 = b.mimeType?.startsWith('audio/mp4') ? 1 : 0;
        if (aMp4 !== bMp4) return bMp4 - aMp4;
        return (b.bitrate ?? 0) - (a.bitrate ?? 0);
      })
      .map((f) => ({ uri: f.url! }));

    const progressive = (data.streamingData?.formats ?? [])
      .filter((f) => f.url)
      .map((f) => ({ uri: f.url! }));

    const hls = data.streamingData?.hlsManifestUrl
      ? [{ uri: data.streamingData.hlsManifestUrl }]
      : [];

    return [...adaptive, ...hls, ...progressive];
  } catch {
    return [];
  }
}

async function resolvePlayableCandidates(videoId: string): Promise<AudioSource[]> {
  const candidates: AudioSource[] = [];

  // 1. Direct residential/mobile IP InnerTube resolution (ANDROID_VR -> IOS -> ANDROID)
  const [vrSources, iosSources] = await Promise.all([
    queryInnerTubePlayer(videoId, UA_ANDROID_VR, {
      clientName: 'ANDROID_VR',
      clientVersion: '1.62.27',
      androidSdkVersion: 32,
      deviceModel: 'Quest 3',
      osName: 'Android',
      osVersion: '12L',
    }),
    queryInnerTubePlayer(videoId, UA_IOS, {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceModel: 'iPhone16,2',
    }),
  ]);

  candidates.push(...vrSources, ...iosSources);

  if (candidates.length === 0) {
    const androidSources = await queryInnerTubePlayer(videoId, UA_ANDROID, {
      clientName: 'ANDROID',
      clientVersion: '20.10.38',
      androidSdkVersion: 34,
    });
    candidates.push(...androidSources);
  }

  // 2. Backend Worker / Kotlin proxy fallback (when YT Music cookies are linked or local backend)
  if (candidates.length === 0) {
    const apiUrl = useSettingsStore.getState().apiUrl;
    try {
      const check = await fetchWithTimeout(`${apiUrl}/api/music/stream/${videoId}`, {}, 4000);
      if (check.ok) {
        candidates.push({ uri: strackthatApi.getStreamUrl(videoId) });
      }
    } catch {
      // ignore
    }
  }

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
  private activePlayToken = 0;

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
    const token = ++this.activePlayToken;
    await this.init();
    this.stopPreview();
    this.releaseMainPlayer();

    const sources = await resolvePlayableCandidates(track.videoId);
    if (token !== this.activePlayToken) return;

    if (sources.length === 0) {
      throw new Error('No se encontró ningún stream de audio compatible para esta canción.');
    }

    const startCandidate = (index: number) => {
      if (token !== this.activePlayToken) return;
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
      player.addListener('playbackStatusUpdate', (status) => {
        if (token !== this.activePlayToken) return;
        const errMsg = (status as unknown as { error?: string | null }).error;
        if (errMsg && !retried) {
          retried = true;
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
    const token = ++this.activePlayToken;
    await this.init();

    if (this.mainPlayer?.playing) {
      this.mainPlayer.pause();
    }
    this.stopPreview();

    const sources = await resolvePlayableCandidates(videoId);
    if (token !== this.activePlayToken) return;
    if (sources.length === 0) {
      onError?.('Sin preview disponible');
      return;
    }

    const startSec = Math.max(0, previewStartMs / 1000);

    const startPreviewCandidate = (index: number) => {
      if (token !== this.activePlayToken) return;
      const src = sources[index];
      if (!src) {
        onError?.('No se pudo reproducir el preview');
        return;
      }

      this.stopPreview();
      const preview = createAudioPlayer(src, { updateInterval: 200 });
      this.previewPlayer = preview;

      let seekDone = false;
      let retried = false;
      let startedAt = 0;

      preview.addListener('playbackStatusUpdate', (status) => {
        if (token !== this.activePlayToken) return;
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

  stopPreview() {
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
}

export const audioEngine = new StrackAudioEngine();
