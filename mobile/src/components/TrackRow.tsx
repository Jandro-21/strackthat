import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { AudioLines, Heart, Play } from 'lucide-react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { brutalRowStyle } from '../theme/themes';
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
        brutalRowStyle(theme, isActive),
        styles.row,
        {
          backgroundColor: isActive ? theme.surfaceAlt : theme.surface,
          transform: pressed ? [{ scale: 0.99 }] : [],
        },
      ]}
    >
      <Image
        source={{ uri: track.thumbnailUrl }}
        style={[styles.cover, { borderColor: isActive ? theme.accentLime : theme.borderSoft }]}
      />
      <View style={styles.meta}>
        <Text numberOfLines={1} style={[styles.title, { color: isActive ? theme.accentLime : theme.text }]}>
          {track.title}
        </Text>
        <View style={styles.subRow}>
          <Text numberOfLines={1} style={[styles.artist, { color: theme.textMuted }]}>
            {track.artist}
          </Text>
          <Text style={[styles.duration, { color: theme.textMuted }]}>
            {formatDuration(track.durationMs)}
          </Text>
        </View>
      </View>

      {onLikePress ? (
        <Pressable onPress={onLikePress} hitSlop={10} style={styles.actionBtn}>
          <Heart
            size={19}
            color={track.isLiked ? theme.accentPink : theme.textMuted}
            fill={track.isLiked ? theme.accentPink : 'transparent'}
            strokeWidth={2.3}
          />
        </Pressable>
      ) : null}

      <View
        style={[
          styles.playBadge,
          {
            backgroundColor: isActive ? theme.accentLime : theme.surfaceAlt,
            borderColor: isActive ? '#09090B' : theme.borderSoft,
          },
        ]}
      >
        {isActive ? (
          <AudioLines size={15} color="#09090B" strokeWidth={2.5} />
        ) : (
          <Play size={13} color={theme.text} fill={theme.text} strokeWidth={2.5} />
        )}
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
    marginBottom: 9,
  },
  cover: {
    width: 52,
    height: 52,
    borderWidth: 1.5,
    borderRadius: 4,
  },
  meta: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  artist: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  duration: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  actionBtn: {
    padding: 6,
  },
  playBadge: {
    width: 32,
    height: 32,
    borderWidth: 1.5,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
