import { ColorMode, StrackTheme } from '../types';

/**
 * Minimalista inspirado en Spotify:
 * fondos casi negros, superficies planas sin bordes, verde acento,
 * botones pill, sombras suaves y tipografía en caso normal (no mayúsculas).
 */
const shared = {
  style: 'minimal' as const,
  accentLime: '#1DB954',
  accentPink: '#ED4E70',
  accentCyan: '#4F9CF9',
  accentYellow: '#FFB438',
  onAccent: '#06120A',
  cardRadius: 10,
  coverRadius: 8,
  accentRadius: 999,
  cardBorderWidth: 0,
  cardBorderStyle: 'solid' as const,
  accentBorderWidth: 0,
  accentBorderColor: 'transparent',
  shadowOffset: { width: 0, height: 6 },
  shadowRadius: 14,
  shadowOpacity: 0.35,
  elevation: 4,
  pressShift: 0,
  titleTransform: 'none' as const,
};

export const MINIMAL_THEMES: Record<ColorMode, StrackTheme> = {
  dark: {
    ...shared,
    id: 'minimal-dark',
    mode: 'dark',
    label: 'Minimalista Oscuro',
    bg: '#121212',
    surface: '#181818',
    surfaceAlt: '#23272A',
    text: '#FFFFFF',
    textMuted: '#B3B3B3',
    border: '#2A2A2A',
    borderSoft: '#2A2A2A',
    shadow: '#000000',
    statusBarStyle: 'light',
  },
  light: {
    ...shared,
    id: 'minimal-light',
    mode: 'light',
    label: 'Minimalista Claro',
    bg: '#FFFFFF',
    surface: '#F5F5F6',
    surfaceAlt: '#E8EAEC',
    /** Verde algo más oscuro que el de Spotify: mejor contraste sobre el fondo blanco. */
    accentLime: '#169C46',
    text: '#0E0F10',
    textMuted: '#5C6066',
    border: '#E2E4E6',
    borderSoft: '#E2E4E6',
    shadow: '#9AA0A6',
    shadowOpacity: 0.22,
    statusBarStyle: 'dark',
  },
};