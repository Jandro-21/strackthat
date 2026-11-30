import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Pause, Play, SkipForward } from 'lucide-react-native';
import { usePlayerStore } from '../store/usePlayerStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { brutalCardStyle } from '../theme/themes';

export function MiniPlayer() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const { currentTrack, isPlaying, positionSec, durationSec, togglePlayPause, playNext } =
    usePlayerStore();

  if (!currentTrack) return null;

  const progressPct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;

  return (
    <Pressable
      onPress={() => router.push('/player')}
      style={[
        brutalCardStyle(theme, theme.accentPink),
        styles.container,
        { backgroundColor: theme.surface },
      ]}
    >
      <View style={styles.row}>
        <Image
          source={{ uri: currentTrack.thumbnailUrl }}
          style={[styles.cover, { borderColor: theme.border }]}
        />
        <View style={styles.info}>
          <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>
            {currentTrack.title}
          </Text>
          <Text numberOfLines={1} style={[styles.artist, { color: theme.textMuted }]}>
            {currentTrack.artist}
          </Text>
        </View>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            togglePlayPause();
          }}
          style={[styles.ctrlBtn, { backgroundColor: theme.accentLime, borderColor: '#0A0A0A' }]}
        >
          {isPlaying ? (
            <Pause size={18} color="#0A0A0A" strokeWidth={2.5} />
          ) : (
            <Play size={18} color="#0A0A0A" fill="#0A0A0A" strokeWidth={2.5} />
          )}
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            playNext();
          }}
          style={[styles.ctrlBtn, { backgroundColor: theme.accentCyan, borderColor: '#0A0A0A' }]}
        >
          <SkipForward size={18} color="#0A0A0A" strokeWidth={2.5} />
        </Pressable>
      </View>

      <View style={[styles.progressTrack, { backgroundColor: theme.surfaceAlt }]}>
        <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: theme.accentLime }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 12,
    marginBottom: 8,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    gap: 10,
  },
  cover: {
    width: 44,
    height: 44,
    borderWidth: 2,
    borderRadius: 2,
  },
  info: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '900',
  },
  artist: {
    fontSize: 11,
    fontWeight: '600',
  },
  ctrlBtn: {
    width: 36,
    height: 36,
    borderWidth: 2,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    width: '100%',
  },
  progressFill: {
    height: 4,
  },
});
