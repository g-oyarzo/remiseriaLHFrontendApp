/**
 * Tokens del sistema de diseño de Remisería LH.
 *
 * Fuente: FrontEndApp/Diseño/remiser_a_lh_design_system/DESIGN.md (paleta
 * Material 3 generada a partir del rojo de marca #CC0000) y los HTML de
 * referencia de cada pantalla. No agregar colores sueltos en los componentes:
 * extender este archivo.
 */
export const colors = {
  primary: '#9E0000',
  primaryContainer: '#CC0000',
  onPrimary: '#FFFFFF',
  primaryFixed: '#FFDAD4',

  surface: '#FCF9F8',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F6F3F2',
  surfaceContainer: '#F0EDED',
  surfaceContainerHigh: '#EAE7E7',
  surfaceContainerHighest: '#E5E2E1',
  onSurface: '#1C1B1B',
  onSurfaceVariant: '#5E3F3A',
  outline: '#926E69',
  outlineVariant: '#E8BDB6',
  divider: '#E5E5EA',

  secondary: '#5D5F5F',
  secondaryContainer: '#DFE0E0',

  success: '#00752B',
  successStrong: '#005A1F',
  successSoft: '#72FE88',
  successContainer: '#DDF7E2',

  error: '#BA1A1A',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',

  /** Estados "en camino" / "demorado" según DESIGN.md. */
  warning: '#B25E00',
  warningContainer: '#FFE7CC',
  /** Indicador de ubicación actual en el mapa según DESIGN.md. */
  info: '#0A6CD6',
  infoContainer: '#DCEBFF',

  star: '#F5A300',
  scrim: 'rgba(28, 27, 27, 0.45)',
  black: '#000000',
  white: '#FFFFFF',
} as const;

export const fonts = {
  regular: 'HankenGrotesk_400Regular',
  medium: 'HankenGrotesk_500Medium',
  semibold: 'HankenGrotesk_600SemiBold',
  bold: 'HankenGrotesk_700Bold',
} as const;

export const typography = {
  displayLg: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 40 },
  headlineMd: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 32 },
  headlineMdMobile: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28 },
  headlineSm: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28 },
  bodyLg: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 26 },
  bodyMd: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  labelMd: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, letterSpacing: 0.28 },
  labelSm: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
} as const;

export type TypographyVariant = keyof typeof typography;

/** Unidad base de 8 px; márgenes laterales de 16 px. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  margin: 16,
  touchTarget: 48,
} as const;

export const radius = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 24,
  full: 9999,
} as const;

/** Nivel 1: tarjetas y buscadores. Nivel 2: hojas inferiores y modales. */
export const elevation = {
  level1: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  level2: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
} as const;
