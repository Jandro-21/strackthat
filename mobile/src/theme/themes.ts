export type BackgroundThemeId = 'black' | 'white' | 'darkBlue';

export interface StrackTheme {
  id: BackgroundThemeId;
  label: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  shadow: string;
  accentLime: string;
  accentPink: string;
  accentCyan: string;
  accentYellow: string;
  statusBarStyle: 'light' | 'dark';
}

export const STRACK_THEMES: Record<BackgroundThemeId, StrackTheme> = {
  black: {
    id: 'black',
    label: 'Negro',
    bg: '#0A0A0A',
    surface: '#161616',
    surfaceAlt: '#222222',
    text: '#FFFFFF',
    textMuted: '#B3B3B3',
    border: '#FFFFFF',
    shadow: '#C8FF00',
    accentLime: '#C8FF00',
    accentPink: '#FF4D8D',
    accentCyan: '#00E5FF',
    accentYellow: '#FFE600',
    statusBarStyle: 'light',
  },
  white: {
    id: 'white',
    label: 'Blanco',
    bg: '#F7F7F2',
    surface: '#FFFFFF',
    surfaceAlt: '#EAEAE0',
    text: '#0A0A0A',
    textMuted: '#4A4A4A',
    border: '#000000',
    shadow: '#000000',
    accentLime: '#C8FF00',
    accentPink: '#FF4D8D',
    accentCyan: '#00E5FF',
    accentYellow: '#FFE600',
    statusBarStyle: 'dark',
  },
  darkBlue: {
    id: 'darkBlue',
    label: 'Azul Oscuro',
    bg: '#081126',
    surface: '#102042',
    surfaceAlt: '#172C59',
    text: '#F0F6FF',
    textMuted: '#9FB6E0',
    border: '#00E5FF',
    shadow: '#000000',
    accentLime: '#C8FF00',
    accentPink: '#FF4D8D',
    accentCyan: '#00E5FF',
    accentYellow: '#FFE600',
    statusBarStyle: 'light',
  },
};

export function brutalCardStyle(theme: StrackTheme, shadowColor?: string) {
  return {
    backgroundColor: theme.surface,
    borderWidth: 2.5,
    borderColor: theme.border,
    borderRadius: 4,
    shadowColor: shadowColor ?? theme.shadow,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  } as const;
}
