import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Disc3 } from 'lucide-react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { cardStyle, pressTransform } from '../theme/themes';
import { Mix } from '../types/music';

interface MixCardProps {
  mix: Mix;
  selected?: boolean;
  onPress: () => void;
}

export function MixCard({ mix, selected = false, onPress }: MixCardProps) {
  const theme = useSettingsStore((s) => s.getTheme());
  const accent = selected ? mix.accentColor : theme.surface;
  const fg = selected ? theme.onAccent : theme.text;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        cardStyle(theme, selected ? mix.accentColor : theme.shadow),
        styles.card,
        {
          backgroundColor: accent,
          borderColor: selected ? theme.accentBorderColor : theme.border,
          borderWidth: selected ? theme.accentBorderWidth : theme.cardBorderWidth,
          transform: pressTransform(theme, pressed),
        },
      ]}
    >
      <View style={styles.coverWrap}>
        <Image
          source={{ uri: mix.coverUrl }}
          style={[
            styles.cover,
            {
              borderColor: theme.cardBorderWidth > 0 ? theme.accentBorderColor : 'transparent',
              borderWidth: theme.cardBorderWidth > 0 ? 2 : 0,
              borderRadius: theme.coverRadius,
            },
          ]}
        />
        <View
          style={[
            styles.genrePill,
            {
              backgroundColor: mix.accentColor,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              borderRadius: theme.accentRadius,
            },
          ]}
        >
          <Disc3 size={11} color={theme.onAccent} strokeWidth={2.5} />
          <Text numberOfLines={1} style={[styles.genreText, { color: theme.onAccent }]}>
            {mix.genre}
          </Text>
        </View>
      </View>

      <Text numberOfLines={1} style={[styles.title, { color: fg }]}>
        {mix.title}
      </Text>
      <Text numberOfLines={2} style={[styles.subtitle, { color: selected ? theme.onAccent : theme.textMuted }]}>
        {mix.subtitle}
      </Text>
      <Text style={[styles.countTag, { color: selected ? theme.onAccent : mix.accentColor }]}>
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
    maxWidth: 130,
  },
  genreText: {
    fontSize: 9,
    fontWeight: '900',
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