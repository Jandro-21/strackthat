import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ChevronDown,
  Heart,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Shuffle,
} from 'lucide-react-native';
import { strackthatApi } from '../src/api/client';
import { usePlayerStore } from '../src/store/usePlayerStore';
import { useSettingsStore } from '../src/store/useSettingsStore';
import { brutalCardStyle } from '../src/theme/themes';

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function FullPlayerModal() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    shuffle,
    positionSec,
    durationSec,
    playbackError,
    playTrack,
    togglePlayPause,
    toggleShuffle,
    updateCurrentTrackLike,
    playNext,
    playPrevious,
    seekTo,
  } = usePlayerStore();

  const [barWidth, setBarWidth] = useState(1);

  if (!currentTrack) {
    return (
      <SafeAreaView
        style={[styles.safe, { backgroundColor: theme.bg, justifyContent: 'center', alignItems: 'center' }]}
        edges={['top', 'bottom']}
      >
        <Text style={{ color: theme.text, fontWeight: '900' }}>No hay ninguna canción sonando</Text>
      </SafeAreaView>
    );
  }

  const pct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.back()}
            style={[brutalCardStyle(theme), styles.iconBtn, { backgroundColor: theme.surface }]}
          >
            <ChevronDown size={22} color={theme.text} strokeWidth={2.5} />
          </Pressable>
          <View style={[styles.badge, { backgroundColor: theme.accentYellow }]}>
            <Text style={styles.badgeText}>STRACKTHAT • SEGUNDO PLANO</Text>
          </View>
          <Pressable
            onPress={async () => {
              const nextLiked = !currentTrack.isLiked;
              updateCurrentTrackLike(nextLiked);
              try {
                if (nextLiked) {
                  await strackthatApi.likeTrack(currentTrack);
                } else {
                  await strackthatApi.unlikeTrack(currentTrack.videoId);
                }
              } catch {
                updateCurrentTrackLike(!nextLiked);
              }
            }}
            style={[
              brutalCardStyle(theme),
              styles.iconBtn,
              {
                backgroundColor: currentTrack.isLiked ? theme.accentPink : theme.surface,
                borderColor: currentTrack.isLiked ? '#09090B' : theme.border,
              },
            ]}
          >
            <Heart
              size={19}
              color={currentTrack.isLiked ? '#09090B' : theme.accentPink}
              fill={currentTrack.isLiked ? '#09090B' : 'transparent'}
              strokeWidth={2.5}
            />
          </Pressable>
        </View>

        <View style={[brutalCardStyle(theme, theme.accentLime), styles.artWrap]}>
          <Image source={{ uri: currentTrack.thumbnailUrl }} style={styles.artwork} />
        </View>

        <View style={styles.meta}>
          <Text numberOfLines={2} style={[styles.title, { color: theme.text }]}>
            {currentTrack.title}
          </Text>
          <Text numberOfLines={1} style={[styles.artist, { color: theme.textMuted }]}>
            {currentTrack.artist}
          </Text>
          {playbackError ? (
            <Pressable onPress={() => playTrack(currentTrack)} style={styles.errorPill}>
              <Text style={[styles.errorText, { color: theme.accentPink }]}>
                {playbackError} (Toca para reintentar)
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Seekable Progress Bar */}
        <View style={styles.progressSection}>
          <Pressable
            onLayout={(e: LayoutChangeEvent) => setBarWidth(Math.max(1, e.nativeEvent.layout.width))}
            onPress={(e) => {
              const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / barWidth));
              seekTo(ratio * durationSec);
            }}
            style={[
              styles.barTrack,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.borderSoft },
            ]}
          >
            <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: theme.accentLime }]} />
          </Pressable>
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>{formatSec(positionSec)}</Text>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>{formatSec(durationSec)}</Text>
          </View>
        </View>

        <View style={styles.controls}>
          <Pressable
            onPress={toggleShuffle}
            style={[
              brutalCardStyle(theme),
              styles.smallCtrl,
              {
                backgroundColor: shuffle ? theme.accentYellow : theme.surface,
                borderColor: shuffle ? '#09090B' : theme.border,
              },
            ]}
          >
            <Shuffle size={18} color={shuffle ? '#09090B' : theme.text} strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={() => seekTo(positionSec - 10)}
            style={[brutalCardStyle(theme), styles.smallCtrl, { backgroundColor: theme.surface }]}
          >
            <RotateCcw size={18} color={theme.text} strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={playPrevious}
            style={[brutalCardStyle(theme), styles.medCtrl, { backgroundColor: theme.accentCyan, borderColor: '#09090B' }]}
          >
            <SkipBack size={21} color="#09090B" strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={togglePlayPause}
            style={[brutalCardStyle(theme), styles.bigCtrl, { backgroundColor: theme.accentLime, borderColor: '#09090B' }]}
          >
            {isBuffering && !isPlaying ? (
              <ActivityIndicator size="large" color="#09090B" />
            ) : isPlaying ? (
              <Pause size={28} color="#09090B" strokeWidth={2.5} />
            ) : (
              <Play size={28} color="#09090B" fill="#09090B" strokeWidth={2.5} />
            )}
          </Pressable>

          <Pressable
            onPress={playNext}
            style={[brutalCardStyle(theme), styles.medCtrl, { backgroundColor: theme.accentCyan, borderColor: '#09090B' }]}
          >
            <SkipForward size={21} color="#09090B" strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={() => seekTo(positionSec + 10)}
            style={[brutalCardStyle(theme), styles.smallCtrl, { backgroundColor: theme.surface }]}
          >
            <RotateCw size={19} color={theme.text} strokeWidth={2.5} />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 20, paddingVertical: 14, justifyContent: 'space-between' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  iconBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  badge: {
    borderWidth: 1.5,
    borderColor: '#09090B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  badgeText: { fontSize: 10, fontWeight: '900', color: '#09090B', letterSpacing: 0.5 },
  artWrap: { overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 320 },
  artwork: { width: '100%', aspectRatio: 1 },
  meta: { gap: 4 },
  title: { fontSize: 21, fontWeight: '900', letterSpacing: -0.3 },
  artist: { fontSize: 14, fontWeight: '700' },
  errorPill: { marginTop: 4 },
  errorText: { fontSize: 12, fontWeight: '800' },
  progressSection: { gap: 6 },
  barTrack: { height: 14, borderWidth: 1.5, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%' },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 6 },
  smallCtrl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  medCtrl: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  bigCtrl: { width: 70, height: 70, alignItems: 'center', justifyContent: 'center' },
});
