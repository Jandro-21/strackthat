import { ColorMode, StrackTheme } from '../types';

/**
 * Street / Graffiti: "suciedad ordenada".
 *
 * Modo oscuro: asfalto y hormigón (grises sucios) con carteles pegados en hueso.
 * Modo claro: papel de póster envejecido (collage/wheatpaste) con tinta negra.
 * Acentos de spray potentes y limpios (lima safety, magenta, cian eléctrico,
 * amarillo) — nunca pasteles turbios. Esquinas apenas redondeadas como corte de
 * estarcido (stencil), bordes gruesos y sombra dura negra desplazada sin
 * desenfoque, como una plantilla rociada sobre la pared.
 */
const shared = {
  style: 'street' as const,
  // Esquinas apenas redondeadas: corte de estarcido, nunca suave.
  cardRadius: 3,
  coverRadius: 2,
  accentRadius: 2,
  // Bordes gruesos de carteles pegados y píldoras con contorno de tinta.
  cardBorderWidth: 2.5,
  cardBorderStyle: 'solid' as const,
  accentBorderWidth: 2.5,
  // Sombra dura desplazada: sin difuminado, offset franco.
  shadowOffset: { width: 5, height: 5 },
  shadowRadius: 0,
  shadowOpacity: 1,
  elevation: 5,
  // Al presionar, el elemento se desplaza y "se pega" a la sombra.
  pressShift: 3,
  titleTransform: 'uppercase' as const,
};

export const STREET_THEMES: Record<ColorMode, StrackTheme> = {
  dark: {
    ...shared,
    id: 'street-dark',
    mode: 'dark',
    label: 'Street Oscuro',
    // Asfalto/hormigón: base gris sucia y urbana.
    bg: '#151515',
    surface: '#1E1E1E',
    surfaceAlt: '#282828',
    // Blanco roto cálido: contraste alto sobre asfalto.
    text: '#F2F0EA',
    // Gris concreto cálido para texto secundario (legible sobre surface).
    textMuted: '#A29F97',
    // Tarjetas con borde de hueso (cartel pegado); separadores en gris concreto.
    border: '#F2F0EA',
    borderSoft: '#3A3A3A',
    // Sombra dura negra total sobre el asfalto.
    shadow: '#000000',
    // Acentos spray neón puros sobre asfalto.
    accentLime: '#C6FF00',
    accentPink: '#FF2E88',
    accentCyan: '#00E0FF',
    accentYellow: '#FFD600',
    // Tinta casi negra sobre acentos y como contorno de pegatina.
    onAccent: '#0D0D0D',
    accentBorderColor: '#0D0D0D',
    statusBarStyle: 'light',
  },
  light: {
    ...shared,
    id: 'street-light',
    mode: 'light',
    label: 'Street Claro',
    // Papel de póster envejecido: fondo crudo, superficie casi blanca.
    bg: '#EFEAE0',
    surface: '#FBF9F4',
    // Kraft cálido para inputs, tracks y chips inactivos.
    surfaceAlt: '#E4DBC6',
    // Tinta negra de estarcido.
    text: '#141414',
    // Tinta diluida (cálida) para texto secundario.
    textMuted: '#57534A',
    // Bordes y sombra: tinta negra.
    border: '#141414',
    borderSoft: '#141414',
    shadow: '#141414',
    // Mismos spray, levemente profundos para no fundirse con el papel.
    accentLime: '#B8E600',
    accentPink: '#F52180',
    accentCyan: '#00C9E8',
    accentYellow: '#F2C200',
    onAccent: '#0D0D0D',
    accentBorderColor: '#141414',
    statusBarStyle: 'dark',
  },
};