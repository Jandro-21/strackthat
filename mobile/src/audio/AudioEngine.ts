import { AudioPlayer, createAudioPlayer, requestNotificationPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { strackthatApi } from '../api/client';
import { Track } from '../types/music';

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
    const url = strackthatApi.getStreamUrl(track.videoId);

    player.replace({ uri: url, name: track.title });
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
    const url = strackthatApi.getStreamUrl(videoId);
    const startSec = Math.max(0, previewStartMs / 1000);

    preview.replace({ uri: url });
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
