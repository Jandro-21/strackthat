/**
 * Sistema de temas de Strackthat.
 *
 * La app permite elegir entre 4 estéticas visuales (neobrutalista, street/graffiti,
 * minimalista y neumorfismo), y cada una tiene modo claro y oscuro.
 *
 * Un tema completo = estilo visual + modo de color. Los componentes de la app NUNCA
 * deben hardcodear colores ni formas: todo sale de los tokens de `StrackTheme`.
 */

/** Estéticas visuales disponibles. */
export type VisualStyleId = 'neo' | 'street' | 'minimal' | 'neumorphism';

/** Modo de color: claro u oscuro. */
export type ColorMode = 'light' | 'dark';

/** Identificador único de un tema: `${estilo}-${modo}`, p. ej. 'neo-dark'. */
export type ThemeId = `${VisualStyleId}-${ColorMode}`;

export interface StrackTheme {
  id: ThemeId;
  style: VisualStyleId;
  mode: ColorMode;
  /** Etiqueta corta para la UI de ajustes. */
  label: string;

  // ------------------------------------------------------------------ paleta
  /** Fondo general de la pantalla. */
  bg: string;
  /** Fondo de tarjetas y superficies elevadas. */
  surface: string;
  /** Superficie alternativa: inputs, tracks de progreso, chips inactivos. */
  surfaceAlt: string;
  /** Texto principal. */
  text: string;
  /** Texto secundario / apagado. */
  textMuted: string;
  /** Color de borde principal (tarjetas). */
  border: string;
  /** Color de borde sutil (separadores, chips inactivos). */
  borderSoft: string;
  /** Color base de la sombra (en neobrutalista/street es la sombra dura). */
  shadow: string;
  /** Acento primario (en minimal = verde Spotify). */
  accentLime: string;
  accentPink: string;
  accentCyan: string;
  accentYellow: string;
  /** Color de primer plano (iconos/texto) sobre cualquier fondo de acento. */
  onAccent: string;
  /** Estilo de la barra de estado del sistema. */
  statusBarStyle: 'light' | 'dark';

  // ------------------------------------------------------- forma y bordes
  /** Radio de las tarjetas principales. */
  cardRadius: number;
  /** Radio de portadas/miniaturas. */
  coverRadius: number;
  /** Radio de botones, pills y badges de acento. */
  accentRadius: number;
  /** Grosor del borde de las tarjetas (0 = sin borde). */
  cardBorderWidth: number;
  /** Estilo del borde de las tarjetas. */
  cardBorderStyle: 'solid' | 'dashed';
  /** Grosor del borde alrededor de elementos con fondo de acento. */
  accentBorderWidth: number;
  /** Color del borde alrededor de elementos con fondo de acento. */
  accentBorderColor: string;

  // ---------------------------------------------------------------- sombra
  /** Desplazamiento de la sombra (en neobrutalista/street: sombra dura desplazada). */
  shadowOffset: { width: number; height: number };
  /** Radio de desenfoque de la sombra (0 = sombra dura). */
  shadowRadius: number;
  /** Opacidad de la sombra (1 = sombra dura total). */
  shadowOpacity: number;
  /** Elevación para Android. */
  elevation: number;

  // ------------------------------------------------- movimiento y tipografía
  /** Píxeles que un elemento presionado se desplaza (neo/street: 2-3; resto: 0). */
  pressShift: number;
  /** Transformación de texto para títulos y labels. */
  titleTransform: 'uppercase' | 'none';
}

/** Metadato de un estilo visual para la UI de ajustes. */
export interface VisualStyleMeta {
  id: VisualStyleId;
  label: string;
  description: string;
}