import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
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
    positionSec,
    durationSec,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
  } = usePlayerStore();

  if (!currentTrack) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: theme.text, fontWeight: '900' }}>No hay ninguna canción sonando</Text>
      </SafeAreaView>
    );
  }

  const pct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.container}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.back()}
            style={[brutalCardStyle(theme), styles.iconBtn, { backgroundColor: theme.surface }]}
          >
            <ChevronDown size={22} color={theme.text} strokeWidth={2.5} />
          </Pressable>
          <View style={[styles.badge, { backgroundColor: theme.accentYellow, borderColor: theme.border }]}>
            <Text style={styles.badgeText}>STRACKTHAT • SEGUNDO PLANO ACTIVO</Text>
          </View>
          <Pressable
            onPress={() =>
              strackthatApi.sendSwipeAction(currentTrack.videoId, 'LEFT', currentTrack).catch(() => undefined)
            }
            style={[brutalCardStyle(theme), styles.iconBtn, { backgroundColor: theme.accentPink }]}
          >
            <Heart size={20} color="#0A0A0A" strokeWidth={2.5} />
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
        </View>

        {/* Progress Bar */}
        <View style={styles.progressSection}>
          <View style={[styles.barTrack, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: theme.accentLime }]} />
          </View>
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>{formatSec(positionSec)}</Text>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>{formatSec(durationSec)}</Text>
          </View>
        </View>

        {/* Playback Controls */}
        <View style={styles.controls}>
          <Pressable
            onPress={() => seekTo(positionSec - 10)}
            style={[brutalCardStyle(theme), styles.smallCtrl, { backgroundColor: theme.surface }]}
          >
            <RotateCcw size={20} color={theme.text} strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={playPrevious}
            style={[brutalCardStyle(theme), styles.medCtrl, { backgroundColor: theme.accentCyan }]}
          >
            <SkipBack size={22} color="#0A0A0A" strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={togglePlayPause}
            style={[brutalCardStyle(theme), styles.bigCtrl, { backgroundColor: theme.accentLime }]}
          >
            {isPlaying ? (
              <Pause size={30} color="#0A0A0A" strokeWidth={2.5} />
            ) : (
              <Play size={30} color="#0A0A0A" fill="#0A0A0A" strokeWidth={2.5} />
            )}
          </Pressable>

          <Pressable
            onPress={playNext}
            style={[brutalCardStyle(theme), styles.medCtrl, { backgroundColor: theme.accentCyan }]}
          >
            <SkipForward size={22} color="#0A0A0A" strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={() => seekTo(positionSec + 10)}
            style={[brutalCardStyle(theme), styles.smallCtrl, { backgroundColor: theme.surface }]}
          >
            <RotateCw size={20} color={theme.text} strokeWidth={2.5} />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 20, justifyContent: 'space-between' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  iconBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  badge: { borderWidth: 2, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 2 },
  badgeText: { fontSize: 10, fontWeight: '900', color: '#0A0A0A' },
  artWrap: { overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 340 },
  artwork: { width: '100%', aspectRatio: 1 },
  meta: { gap: 4 },
  title: { fontSize: 22, fontWeight: '900' },
  artist: { fontSize: 15, fontWeight: '700' },
  progressSection: { gap: 6 },
  barTrack: { height: 12, borderWidth: 2, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%' },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { fontSize: 12, fontWeight: '800' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 10 },
  smallCtrl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  medCtrl: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  bigCtrl: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
});
