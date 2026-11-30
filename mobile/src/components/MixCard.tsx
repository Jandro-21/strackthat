import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Disc3 } from 'lucide-react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { brutalCardStyle } from '../theme/themes';
import { Mix } from '../types/music';

interface MixCardProps {
  mix: Mix;
  selected?: boolean;
  onPress: () => void;
}

export function MixCard({ mix, selected = false, onPress }: MixCardProps) {
  const theme = useSettingsStore((s) => s.getTheme());

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        brutalCardStyle(theme, selected ? mix.accentColor : theme.shadow),
        styles.card,
        {
          backgroundColor: selected ? mix.accentColor : theme.surface,
          transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
        },
      ]}
    >
      <View style={styles.topRow}>
        <Image source={{ uri: mix.coverUrl }} style={[styles.cover, { borderColor: theme.border }]} />
        <View style={[styles.genrePill, { backgroundColor: mix.accentColor, borderColor: '#0A0A0A' }]}>
          <Disc3 size={12} color="#0A0A0A" strokeWidth={2.5} />
          <Text numberOfLines={1} style={styles.genreText}>
            {mix.genre}
          </Text>
        </View>
      </View>

      <Text numberOfLines={1} style={[styles.title, { color: selected ? '#0A0A0A' : theme.text }]}>
        {mix.title}
      </Text>
      <Text numberOfLines={2} style={[styles.subtitle, { color: selected ? '#1A1A1A' : theme.textMuted }]}>
        {mix.subtitle} ({mix.tracks.length} tracks)
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 215,
    padding: 12,
    marginRight: 14,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  cover: {
    width: 68,
    height: 68,
    borderWidth: 2,
    borderRadius: 2,
  },
  genrePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 2,
    borderRadius: 2,
    maxWidth: 112,
  },
  genreText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0A0A0A',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
  },
});
