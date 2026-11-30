import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Heart, Play } from 'lucide-react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { brutalCardStyle } from '../theme/themes';
import { Track } from '../types/music';

interface TrackRowProps {
  track: Track;
  isActive?: boolean;
  onPress: () => void;
  onLikePress?: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function TrackRow({ track, isActive = false, onPress, onLikePress }: TrackRowProps) {
  const theme = useSettingsStore((s) => s.getTheme());

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        brutalCardStyle(theme, isActive ? theme.accentLime : theme.shadow),
        styles.row,
        {
          backgroundColor: isActive ? theme.surfaceAlt : theme.surface,
          transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
        },
      ]}
    >
      <Image source={{ uri: track.thumbnailUrl }} style={[styles.cover, { borderColor: theme.border }]} />
      <View style={styles.meta}>
        <Text numberOfLines={1} style={[styles.title, { color: isActive ? theme.accentLime : theme.text }]}>
          {track.title}
        </Text>
        <Text numberOfLines={1} style={[styles.artist, { color: theme.textMuted }]}>
          {track.artist} • {formatDuration(track.durationMs)}
        </Text>
      </View>

      {onLikePress ? (
        <Pressable onPress={onLikePress} hitSlop={10} style={styles.actionBtn}>
          <Heart
            size={20}
            color={track.isLiked ? theme.accentPink : theme.text}
            fill={track.isLiked ? theme.accentPink : 'transparent'}
            strokeWidth={2.5}
          />
        </Pressable>
      ) : null}

      <View style={[styles.playBadge, { backgroundColor: theme.accentCyan, borderColor: theme.border }]}>
        <Play size={14} color="#0A0A0A" fill="#0A0A0A" strokeWidth={2.5} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    gap: 12,
    marginBottom: 10,
  },
  cover: {
    width: 52,
    height: 52,
    borderWidth: 2,
    borderRadius: 2,
  },
  meta: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  artist: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionBtn: {
    padding: 6,
  },
  playBadge: {
    width: 30,
    height: 30,
    borderWidth: 2,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
