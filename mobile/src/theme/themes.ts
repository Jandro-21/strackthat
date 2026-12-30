import { ViewStyle } from 'react-native';
import {
  ColorMode,
  StrackTheme,
  ThemeId,
  VisualStyleId,
  VisualStyleMeta,
} from './types';
import { NEO_THEMES } from './styles/neo';
import { STREET_THEMES } from './styles/street';
import { MINIMAL_THEMES } from './styles/minimal';
import { NEUMORPHISM_THEMES } from './styles/neumorphism';

export type {
  ColorMode,
  StrackTheme,
  ThemeId,
  VisualStyleId,
  VisualStyleMeta,
} from './types';

/** Registro plano de los 8 temas (4 estéticas × 2 modos). */
export const STRACK_THEMES: Record<ThemeId, StrackTheme> = {
  'neo-dark': NEO_THEMES.dark,
  'neo-light': NEO_THEMES.light,
  'street-dark': STREET_THEMES.dark,
  'street-light': STREET_THEMES.light,
  'minimal-dark': MINIMAL_THEMES.dark,
  'minimal-light': MINIMAL_THEMES.light,
  'neumorphism-dark': NEUMORPHISM_THEMES.dark,
  'neumorphism-light': NEUMORPHISM_THEMES.light,
};

/** Estéticas visuales disponibles, en el orden en que se muestran en ajustes. */
export const VISUAL_STYLES: VisualStyleMeta[] = [
  {
    id: 'neo',
    label: 'Neobrutalista',
    description: 'Bordes gruesos, sombras duras y colores ácidos.',
  },
  {
    id: 'street',
    label: 'Street / Graffiti',
    description: 'Asfalto, spray y suciedad ordenada.',
  },
  {
    id: 'minimal',
    label: 'Minimalista',
    description: 'Limpio y plano, inspirado en Spotify.',
  },
  {
    id: 'neumorphism',
    label: 'Neumorfismo',
    description: 'Superficies suaves que brotan del fondo.',
  },
];

export const DEFAULT_THEME_ID: ThemeId = 'neo-dark';

/** Resuelve un tema a partir de estilo + modo, con salvaguardas. */
export function resolveTheme(style: VisualStyleId, mode: ColorMode): StrackTheme {
  const id: ThemeId = `${style}-${mode}`;
  return STRACK_THEMES[id] ?? STRACK_THEMES[DEFAULT_THEME_ID];
}

/**
 * Migra el id de tema antiguo ('black' | 'white' | 'darkBlue') al sistema
 * nuevo de estilo + modo. Los valores nuevos ('neo-dark', ...) se aceptan tal cual.
 */
export function parseSavedTheme(
  saved: string | null | undefined
): { styleId: VisualStyleId; mode: ColorMode } | null {
  if (!saved) return null;

  const legacy: Record<string, { styleId: VisualStyleId; mode: ColorMode }> = {
    black: { styleId: 'neo', mode: 'dark' },
    white: { styleId: 'neo', mode: 'light' },
    darkBlue: { styleId: 'neo', mode: 'dark' },
  };
  // hasOwnProperty evita que claves como 'constructor'/'__proto__' (heredadas del
  // prototipo) se cuelen como si fueran ids de tema válidos.
  if (Object.prototype.hasOwnProperty.call(legacy, saved)) return legacy[saved];

  const match = /^([a-z]+)-(light|dark)$/.exec(saved);
  if (match) {
    const styleId = match[1] as VisualStyleId;
    const mode = match[2] as ColorMode;
    if (STRACK_THEMES[`${styleId}-${mode}` as ThemeId]) {
      return { styleId, mode };
    }
  }
  return null;
}

// ------------------------------------------------------------------ helpers

/**
 * Estilo base de tarjeta/superficie, gobernado por los tokens del tema.
 * `shadowColor` permite recolorear la sombra (p. ej. al seleccionar un mix).
 */
export function cardStyle(theme: StrackTheme, shadowColor?: string): ViewStyle {
  return {
    backgroundColor: theme.surface,
    borderWidth: theme.cardBorderWidth,
    borderStyle: theme.cardBorderStyle,
    borderColor: theme.border,
    borderRadius: theme.cardRadius,
    shadowColor: shadowColor ?? theme.shadow,
    shadowOffset: theme.shadowOffset,
    shadowOpacity: theme.shadowOpacity,
    shadowRadius: theme.shadowRadius,
    elevation: theme.elevation,
  };
}

/** Estilo de fila de pista; `isActive` la resalta con el acento primario. */
export function rowStyle(theme: StrackTheme, isActive = false): ViewStyle {
  if (isActive) {
    return cardStyle(theme, theme.accentLime);
  }
  return {
    backgroundColor: theme.surface,
    borderWidth: theme.cardBorderWidth > 0 ? 1.5 : 0,
    borderStyle: theme.cardBorderStyle,
    borderColor: theme.borderSoft,
    borderRadius: theme.cardRadius,
  };
}

/**
 * Transformación de feedback al presionar:
 * desplazamiento duro en neobrutalista/street, escala sutil en el resto.
 */
export function pressTransform(theme: StrackTheme, pressed: boolean): ViewStyle['transform'] {
  if (!pressed) return [];
  if (theme.pressShift > 0) {
    return [{ translateX: theme.pressShift }, { translateY: theme.pressShift }];
  }
  return [{ scale: 0.98 }];
}