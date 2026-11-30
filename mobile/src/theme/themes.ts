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
  borderSoft: string;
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
    bg: '#09090B',
    surface: '#141418',
    surfaceAlt: '#1F1F26',
    text: '#FAFAFA',
    textMuted: '#A1A1AA',
    border: '#FAFAFA',
    borderSoft: '#2E2E38',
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
    bg: '#F4F3EC',
    surface: '#FFFFFF',
    surfaceAlt: '#E9E7DC',
    text: '#09090B',
    textMuted: '#52525B',
    border: '#09090B',
    borderSoft: '#09090B',
    shadow: '#09090B',
    accentLime: '#C8FF00',
    accentPink: '#FF4D8D',
    accentCyan: '#00E5FF',
    accentYellow: '#FFE600',
    statusBarStyle: 'dark',
  },
  darkBlue: {
    id: 'darkBlue',
    label: 'Azul Oscuro',
    bg: '#071024',
    surface: '#0E1C38',
    surfaceAlt: '#16294F',
    text: '#F0F6FF',
    textMuted: '#94B0DB',
    border: '#38BDF8',
    borderSoft: '#1F3B6D',
    shadow: '#00E5FF',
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
    borderWidth: 2,
    borderColor: theme.border,
    borderRadius: 6,
    shadowColor: shadowColor ?? theme.shadow,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  } as const;
}

export function brutalRowStyle(theme: StrackTheme, isActive = false) {
  if (isActive) {
    return brutalCardStyle(theme, theme.accentLime);
  }
  return {
    backgroundColor: theme.surface,
    borderWidth: 1.5,
    borderColor: theme.borderSoft,
    borderRadius: 6,
  } as const;
}
