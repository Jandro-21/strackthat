import { ColorMode, StrackTheme } from '../types';

/**
 * Neobrutalista: la estética original de Strackthat (tema por defecto de la app).
 *
 * Rasgos del estilo:
 * - Bordes gruesos y sombras DURAS desplazadas sin desenfoque (offset 4/4,
 *   radio 0, opacidad 1): la sombra es una copia sólida del elemento.
 * - Colores ácidos (lima primario, rosa, cian, amarillo) sobre negro casi puro
 *   (modo oscuro) o papel cálido (modo claro).
 * - Esquinas poco redondeadas (4-6 px) y desplazamiento duro al presionar.
 *
 * En el modo oscuro los bordes de tarjeta se invierten a casi blanco (#FAFAFA):
 * es parte del carácter neo original sobre fondo negro. La sombra dura sigue
 * siendo lima, ya que una sombra negra sobre fondo casi negro no se vería.
 */
const shared = {
  style: 'neo' as const,
  text: '#FAFAFA',
  textMuted: '#A1A1AA',
  shadow: '#C8FF00',
  accentLime: '#C8FF00',
  accentPink: '#FF4D8D',
  accentCyan: '#00E5FF',
  accentYellow: '#FFE600',
  /** Negro casi puro: legible sobre los 4 acentos (contraste mínimo ~6:1 con el rosa). */
  onAccent: '#09090B',
  cardRadius: 6,
  coverRadius: 4,
  accentRadius: 4,
  cardBorderWidth: 2,
  cardBorderStyle: 'solid' as const,
  /** Contorno casi negro alrededor de pills/badges/botones de acento. */
  accentBorderWidth: 2,
  accentBorderColor: '#09090B',
  shadowOffset: { width: 4, height: 4 },
  shadowRadius: 0,
  shadowOpacity: 1,
  elevation: 4,
  pressShift: 2,
  titleTransform: 'uppercase' as const,
};

export const NEO_THEMES: Record<ColorMode, StrackTheme> = {
  dark: {
    ...shared,
    id: 'neo-dark',
    mode: 'dark',
    label: 'Neobrutalista Oscuro',
    bg: '#09090B',
    surface: '#141418',
    surfaceAlt: '#1F1F26',
    /** Bordes de tarjeta claros: carácter neo original sobre fondo casi negro. */
    border: '#FAFAFA',
    borderSoft: '#2E2E38',
    statusBarStyle: 'light',
  },
  light: {
    ...shared,
    id: 'neo-light',
    mode: 'light',
    label: 'Neobrutalista Claro',
    /** Papel cálido: el neo clásico imprimido, no un blanco frío. */
    bg: '#F4F3EC',
    surface: '#FFFFFF',
    surfaceAlt: '#E9E7DC',
    text: '#09090B',
    textMuted: '#52525B',
    /** Bordes y sombra dura negros: todo el contorno es negro casi puro. */
    border: '#09090B',
    borderSoft: '#09090B',
    shadow: '#09090B',
    statusBarStyle: 'dark',
  },
};