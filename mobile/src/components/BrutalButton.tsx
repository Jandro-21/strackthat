import React from 'react';
import { Pressable, StyleSheet, Text, ViewStyle } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { cardStyle, pressTransform } from '../theme/themes';

interface BrutalButtonProps {
  label: string;
  onPress: () => void;
  bgColor?: string;
  textColor?: string;
  icon?: React.ReactNode;
  style?: ViewStyle;
  disabled?: boolean;
}

export function BrutalButton({
  label,
  onPress,
  bgColor,
  textColor,
  icon,
  style,
  disabled = false,
}: BrutalButtonProps) {
  const theme = useSettingsStore((s) => s.getTheme());
  const background = bgColor ?? theme.accentLime;
  const fg = textColor ?? theme.onAccent;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        cardStyle(theme),
        styles.btn,
        {
          backgroundColor: background,
          borderColor: theme.accentBorderColor,
          borderWidth: theme.accentBorderWidth,
          borderRadius: theme.accentRadius,
          opacity: disabled ? 0.5 : 1,
          transform: pressTransform(theme, pressed),
        },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.label, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
});