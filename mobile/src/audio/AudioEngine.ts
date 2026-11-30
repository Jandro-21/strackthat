import { AudioPlayer, createAudioPlayer, requestNotificationPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { strackthatApi } from '../api/client';
import { useSettingsStore } from '../store/useSettingsStore';
import { Track } from '../types/music';

async function resolvePlayableUrl(videoId: string): Promise<{ uri: string; headers?: Record<string, string> }> {
  const apiUrl = useSettingsStore.getState().apiUrl;
  try {
    const check = await fetch(`${apiUrl}/api/music/stream/${videoId}`);
    if (check.ok) {
      return { uri: strackthatApi.getStreamUrl(videoId) };
    }
  } catch {
    // Fall through to direct mobile IP InnerTube resolution
  }

  // Fallback: resolve directly from the phone's residential/4G IP via InnerTube IOS client
  const ua = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
  const res = await fetch('https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': ua,
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'IOS',
          clientVersion: '20.10.4',
          deviceModel: 'iPhone16,2',
          hl: 'es',
          gl: 'ES',
        },
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
    }),
  });

  if (!res.ok) {
    throw new Error(`No audio stream available for ${videoId}`);
  }

  const data = (await res.json()) as {
    streamingData?: {
      adaptiveFormats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
    };
  };
  const formats = (data.streamingData?.adaptiveFormats ?? [])
    .filter((f) => f.mimeType?.startsWith('audio/') && f.url)
    .sort((a, b) => {
      const aMp4 = a.mimeType?.startsWith('audio/mp4') ? 1 : 0;
      const bMp4 = b.mimeType?.startsWith('audio/mp4') ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      return (b.bitrate ?? 0) - (a.bitrate ?? 0);
    });

  const bestUrl = formats[0]?.url;
  if (!bestUrl) {
    throw new Error(`No playable audio format found for ${videoId}`);
  }
  return { uri: bestUrl, headers: { 'User-Agent': ua } };
}

/**
 * Unified background audio & Swipe preview engine built on expo-audio (SDK 58).
 * Configures persistent background focus and lock-screen controls.
 */
class StrackAudioEngine {
  private mainPlayer: AudioPlayer | null = null;
  private previewPlayer: AudioPlayer | null = null;
  private previewTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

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
        interruptionMode: 'doNotMixPersistent',
        allowsRecording: false,
        shouldRouteThroughEarpiece: false,
      });
    } catch (err) {
      console.warn('[AudioEngine] Failed to configure background audio mode:', err);
    }
  }

  private ensureMainPlayer(): AudioPlayer {
    if (!this.mainPlayer) {
      this.mainPlayer = createAudioPlayer(null, { updateInterval: 500 });
    }
    return this.mainPlayer;
  }

  private ensurePreviewPlayer(): AudioPlayer {
    if (!this.previewPlayer) {
      this.previewPlayer = createAudioPlayer(null, { updateInterval: 250 });
    }
    return this.previewPlayer;
  }

  async playTrack(
    track: Track,
    onStatus?: (status: { playing: boolean; currentTimeSec: number; durationSec: number; didJustFinish: boolean }) => void
  ) {
    await this.init();
    this.stopPreview();

    const player = this.ensureMainPlayer();
    const source = await resolvePlayableUrl(track.videoId);

    player.replace({ ...source, name: track.title });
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

    if (onStatus) {
      player.removeAllListeners('playbackStatusUpdate');
      player.addListener('playbackStatusUpdate', (status) => {
        onStatus({
          playing: status.playing,
          currentTimeSec: status.currentTime,
          durationSec: status.duration,
          didJustFinish: Boolean(status.didJustFinish),
        });
      });
    }

    player.play();
  }

  toggleMainPlayPause(): boolean {
    const player = this.ensureMainPlayer();
    if (player.playing) {
      player.pause();
      return false;
    }
    player.play();
    return true;
  }

  async seekMain(seconds: number) {
    const player = this.ensureMainPlayer();
    await player.seekTo(Math.max(0, seconds));
  }

  async startSwipePreview(
    videoId: string,
    previewStartMs: number,
    previewDurationMs: number,
    onProgress?: (elapsedMs: number) => void
  ) {
    await this.init();
    // Pause main player so preview is clear
    if (this.mainPlayer?.playing) {
      this.mainPlayer.pause();
    }
    this.stopPreview();

    const preview = this.ensurePreviewPlayer();
    const source = await resolvePlayableUrl(videoId);
    const startSec = Math.max(0, previewStartMs / 1000);

    preview.replace(source);
    preview.loop = false;

    let seekDone = false;
    preview.removeAllListeners('playbackStatusUpdate');
    preview.addListener('playbackStatusUpdate', (status) => {
      if (!seekDone && status.isLoaded && startSec > 0) {
        seekDone = true;
        preview.seekTo(startSec).catch(() => undefined);
      }
    });

    preview.play();

    const startedAt = Date.now();
    this.previewTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const loopedElapsed = elapsed % previewDurationMs;
      onProgress?.(loopedElapsed);
      if (elapsed > 0 && elapsed % previewDurationMs < 260 && preview.isLoaded) {
        preview.seekTo(startSec).catch(() => undefined);
      }
    }, 200);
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
    if (this.previewPlayer?.playing) {
      this.previewPlayer.pause();
    }
  }
}

export const audioEngine = new StrackAudioEngine();
