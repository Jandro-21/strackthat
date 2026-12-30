import { ColorMode, StrackTheme } from '../types';

/**
 * Neumorfismo: las tarjetas SON del mismo color que el fondo (surface = bg)
 * y "brotan" de él mediante una única sombra suave dirigida (azul-grisácea en
 * light, casi negra en dark) + elevación, ya que React Native solo permite una
 * sombra por vista. Sin bordes visibles (cardBorderWidth 0), esquinas muy
 * redondeadas y acentos desaturados que encajan sobre el soft-UI.
 *
 * Nota: `borderSoft` se dibuja con 1.5px en algunas portadas/badges (los
 * componentes lo usan con grosor fijo), por eso se elige un tono casi idéntico
 * al fondo: la línea se funde en vez de cortar el suave degradado.
 */
const shared = {
  style: 'neumorphism' as const,
  cardRadius: 18,
  coverRadius: 14,
  accentRadius: 16,
  cardBorderWidth: 0,
  cardBorderStyle: 'solid' as const,
  accentBorderWidth: 0,
  accentBorderColor: 'transparent',
  shadowRadius: 10,
  shadowOpacity: 0.55,
  elevation: 6,
  pressShift: 0,
  titleTransform: 'none' as const,
};

export const NEUMORPHISM_THEMES: Record<ColorMode, StrackTheme> = {
  dark: {
    ...shared,
    id: 'neumorphism-dark',
    mode: 'dark',
    label: 'Neumorfismo Oscuro',
    bg: '#262A32',
    surface: '#262A32',
    surfaceAlt: '#22252C',
    text: '#E4E8F0',
    textMuted: '#8E97A9',
    border: '#30343D',
    borderSoft: '#30343D',
    shadow: '#191C21',
    shadowOffset: { width: 6, height: 6 },
    accentLime: '#7FB069',
    accentPink: '#D97B96',
    accentCyan: '#6EA8C9',
    accentYellow: '#D9B36C',
    onAccent: '#1E222A',
    statusBarStyle: 'light',
  },
  light: {
    ...shared,
    id: 'neumorphism-light',
    mode: 'light',
    label: 'Neumorfismo Claro',
    bg: '#E0E5EC',
    surface: '#E0E5EC',
    surfaceAlt: '#D6DCE4',
    text: '#3B4351',
    // Oscurecido de #7C8698 (daba 2.9:1 sobre el fondo): ahora ≥4.5:1.
    textMuted: '#525B69',
    border: '#CDD5DF',
    borderSoft: '#D6DCE4',
    shadow: '#A3B1C6',
    shadowOffset: { width: 6, height: 6 },
    accentLime: '#6C9E4F',
    accentPink: '#C96A85',
    accentCyan: '#4F8FAD',
    accentYellow: '#C99A3F',
    // Oscurecido de #2D343E (mínimo 3.5:1 sobre los acentos): ahora ≥4.5:1 en los 4.
    onAccent: '#191F27',
    statusBarStyle: 'dark',
  },
};