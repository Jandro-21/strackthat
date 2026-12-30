import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Pause, Play, SkipForward } from 'lucide-react-native';
import { usePlayerStore } from '../store/usePlayerStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { cardStyle } from '../theme/themes';

export function MiniPlayer() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    positionSec,
    durationSec,
    playbackError,
    togglePlayPause,
    playNext,
  } = usePlayerStore();

  if (!currentTrack) return null;

  const progressPct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;

  return (
    <Pressable
      onPress={() => router.push('/player')}
      style={[
        cardStyle(theme, playbackError ? theme.accentPink : theme.accentLime),
        styles.container,
        { backgroundColor: theme.surface },
      ]}
    >
      <View style={styles.row}>
        <Image
          source={{ uri: currentTrack.thumbnailUrl }}
          style={[styles.cover, { borderColor: theme.borderSoft, borderRadius: theme.coverRadius }]}
        />
        <View style={styles.info}>
          <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>
            {currentTrack.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.artist, { color: playbackError ? theme.accentPink : theme.textMuted }]}
          >
            {playbackError ? playbackError : currentTrack.artist}
          </Text>
        </View>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            togglePlayPause();
          }}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: theme.accentLime,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              borderRadius: theme.accentRadius,
            },
          ]}
        >
          {isBuffering && !isPlaying ? (
            <ActivityIndicator size="small" color={theme.onAccent} />
          ) : isPlaying ? (
            <Pause size={17} color={theme.onAccent} strokeWidth={2.5} />
          ) : (
            <Play size={17} color={theme.onAccent} fill={theme.onAccent} strokeWidth={2.5} />
          )}
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            playNext();
          }}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: theme.accentCyan,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              borderRadius: theme.accentRadius,
            },
          ]}
        >
          <SkipForward size={17} color={theme.onAccent} strokeWidth={2.5} />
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
    borderWidth: 1.5,
  },
  info: {
    flex: 1,
    gap: 2,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3,
    width: '100%',
  },
  progressFill: {
    height: 3,
  },
});