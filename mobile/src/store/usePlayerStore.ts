import { create } from 'zustand';
import { strackthatApi } from '../api/client';
import { audioEngine } from '../audio/AudioEngine';
import { Track } from '../types/music';

interface PlayerState {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  playTrack: (track: Track, newQueue?: Track[]) => Promise<void>;
  togglePlayPause: () => void;
  playNext: () => Promise<void>;
  playPrevious: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  queue: [],
  queueIndex: -1,
  isPlaying: false,
  positionSec: 0,
  durationSec: 0,

  playTrack: async (track, newQueue) => {
    const queue = newQueue && newQueue.length > 0 ? newQueue : get().queue.length > 0 ? get().queue : [track];
    const idx = queue.findIndex((t) => t.videoId === track.videoId);
    const resolvedQueue = idx >= 0 ? queue : [track, ...queue];
    const resolvedIndex = idx >= 0 ? idx : 0;

    set({
      currentTrack: track,
      queue: resolvedQueue,
      queueIndex: resolvedIndex,
      isPlaying: true,
      positionSec: 0,
      durationSec: track.durationMs / 1000,
    });

    strackthatApi.recordPlay(track).catch(() => undefined);

    await audioEngine.playTrack(track, (status) => {
      set({
        isPlaying: status.playing,
        positionSec: status.currentTimeSec,
        durationSec: status.durationSec > 0 ? status.durationSec : track.durationMs / 1000,
      });
      if (status.didJustFinish) {
        get().playNext().catch(() => undefined);
      }
    });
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
}));
