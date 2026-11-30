import { create } from 'zustand';
import { strackthatApi } from '../api/client';
import { audioEngine } from '../audio/AudioEngine';
import { Track } from '../types/music';

interface PlayerState {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  playbackError: string | null;
  playTrack: (track: Track, newQueue?: Track[]) => Promise<void>;
  togglePlayPause: () => void;
  playNext: () => Promise<void>;
  playPrevious: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  clearError: () => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  queue: [],
  queueIndex: -1,
  isPlaying: false,
  isBuffering: false,
  positionSec: 0,
  durationSec: 0,
  playbackError: null,

  playTrack: async (track, newQueue) => {
    const queue =
      newQueue && newQueue.length > 0
        ? newQueue
        : get().queue.length > 0
          ? get().queue
          : [track];
    const idx = queue.findIndex((t) => t.videoId === track.videoId);
    const resolvedQueue = idx >= 0 ? queue : [track, ...queue];
    const resolvedIndex = idx >= 0 ? idx : 0;

    set({
      currentTrack: track,
      queue: resolvedQueue,
      queueIndex: resolvedIndex,
      isPlaying: true,
      isBuffering: true,
      positionSec: 0,
      durationSec: track.durationMs / 1000,
      playbackError: null,
    });

    strackthatApi.recordPlay(track).catch(() => undefined);

    try {
      await audioEngine.playTrack(track, (status) => {
        set({
          isPlaying: status.playing,
          isBuffering: status.isBuffering,
          positionSec: status.currentTimeSec,
          durationSec: status.durationSec > 0 ? status.durationSec : track.durationMs / 1000,
          playbackError: status.error ?? null,
        });
        if (status.didJustFinish) {
          get().playNext().catch(() => undefined);
        }
      });
    } catch (err) {
      set({
        isPlaying: false,
        isBuffering: false,
        playbackError: err instanceof Error ? err.message : 'Error al reproducir la canción',
      });
    }
  },

  togglePlayPause: () => {
    if (!get().currentTrack) return;
    const playing = audioEngine.toggleMainPlayPause();
    set({ isPlaying: playing });
  },

  playNext: async () => {
    const { queue, queueIndex } = get();
    if (queue.length === 0) return;
    const nextIdx = (queueIndex + 1) % queue.length;
    await get().playTrack(queue[nextIdx], queue);
  },

  playPrevious: async () => {
    const { queue, queueIndex, positionSec } = get();
    if (queue.length === 0) return;
    if (positionSec > 4) {
      await get().seekTo(0);
      return;
    }
    const prevIdx = (queueIndex - 1 + queue.length) % queue.length;
    await get().playTrack(queue[prevIdx], queue);
  },

  seekTo: async (seconds) => {
    await audioEngine.seekMain(seconds);
    set({ positionSec: seconds });
  },

  clearError: () => set({ playbackError: null }),
}));
