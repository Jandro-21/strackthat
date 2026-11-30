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
          borderColor: selected ? '#09090B' : theme.border,
          transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
        },
      ]}
    >
      <View style={styles.coverWrap}>
        <Image source={{ uri: mix.coverUrl }} style={[styles.cover, { borderColor: '#09090B' }]} />
        <View style={[styles.genrePill, { backgroundColor: mix.accentColor }]}>
          <Disc3 size={11} color="#09090B" strokeWidth={2.5} />
          <Text numberOfLines={1} style={styles.genreText}>
            {mix.genre}
          </Text>
        </View>
      </View>

      <Text numberOfLines={1} style={[styles.title, { color: selected ? '#09090B' : theme.text }]}>
        {mix.title}
      </Text>
      <Text numberOfLines={2} style={[styles.subtitle, { color: selected ? '#18181B' : theme.textMuted }]}>
        {mix.subtitle}
      </Text>
      <Text style={[styles.countTag, { color: selected ? '#09090B' : mix.accentColor }]}>
        {mix.tracks.length} CANCIONES
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 196,
    padding: 12,
    marginRight: 14,
    gap: 6,
  },
  coverWrap: {
    position: 'relative',
    marginBottom: 4,
  },
  cover: {
    width: '100%',
    height: 112,
    borderWidth: 2,
    borderRadius: 4,
  },
  genrePill: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1.5,
    borderColor: '#09090B',
    borderRadius: 3,
    maxWidth: 130,
  },
  genreText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#09090B',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  countTag: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginTop: 2,
  },
});
