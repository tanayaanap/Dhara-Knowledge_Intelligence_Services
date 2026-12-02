export const palette = {
  ink: '#202A22',
  muted: '#657064',
  canvas: '#F0E7D5',
  surface: '#FBF5E9',
  line: '#D9CEB9',
  primary: '#1F4D36',
  primarySoft: '#DAE5D2',
  accent: '#BE6547',
  accentSoft: '#F2DFD3',
  blue: '#557D78',
  blueSoft: '#DCE9E5',
  sun: '#A8751E',
  sunSoft: '#F2E6C7',
  leaf: '#6A8248',
  leafSoft: '#E7E8CE',
  danger: '#B94A3B',
  success: '#3D7250',
  darkCanvas: '#142118',
  darkSurface: '#1D2D22',
  darkLine: '#354737',
  darkInk: '#F7F1E2',
  darkMuted: '#B4B7A7',
};

export type AppColors = {
  background: string;
  surface: string;
  elevated: string;
  ink: string;
  text: string;
  muted: string;
  line: string;
  primary: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  blue: string;
  blueSoft: string;
  sun: string;
  sunSoft: string;
  leaf: string;
  leafSoft: string;
  danger: string;
  success: string;
};

export const lightColors: AppColors = {
  background: palette.canvas,
  surface: palette.surface,
  elevated: '#E8DDC6',
  ink: palette.ink,
  text: palette.ink,
  muted: palette.muted,
  line: palette.line,
  primary: palette.primary,
  primarySoft: palette.primarySoft,
  accent: palette.accent,
  accentSoft: palette.accentSoft,
  blue: palette.blue,
  blueSoft: palette.blueSoft,
  sun: palette.sun,
  sunSoft: palette.sunSoft,
  leaf: palette.leaf,
  leafSoft: palette.leafSoft,
  danger: palette.danger,
  success: palette.success,
};

export const darkColors: AppColors = {
  background: palette.darkCanvas,
  surface: palette.darkSurface,
  elevated: '#293A2D',
  ink: palette.darkCanvas,
  text: palette.darkInk,
  muted: palette.darkMuted,
  line: palette.darkLine,
  primary: '#A9C88D',
  primarySoft: '#2C4030',
  accent: '#E3A06D',
  accentSoft: '#49342D',
  blue: '#8AB4AC',
  blueSoft: '#2A4039',
  sun: '#E3B95C',
  sunSoft: '#443B26',
  leaf: '#B2C87E',
  leafSoft: '#37412B',
  danger: '#E58B7B',
  success: '#92C889',
};
