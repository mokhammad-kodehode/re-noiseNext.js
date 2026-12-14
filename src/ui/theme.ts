export const colors = {
  bg: '#07080F',
  sheet: '#0F111A',
  surface: 'rgba(255,255,255,0.045)',
  surfaceRaised: 'rgba(255,255,255,0.08)',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.18)',
  text: '#F4F1EA',
  textMuted: 'rgba(244,241,234,0.64)',
  textFaint: 'rgba(244,241,234,0.38)',
  accent: '#E9B872',
  accentInk: '#1C1407',
  danger: '#FF8A7A',
  dock: 'rgba(19,21,32,0.94)',
} as const;

export const fonts = {
  /** Serif with Cyrillic coverage: the UI ships in English and Russian. */
  display: 'Lora_500Medium',
  regular: 'Manrope_500Medium',
  medium: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
} as const;

export const radii = { sm: 12, md: 18, lg: 26, xl: 32, pill: 999 } as const;

/** 4-point spacing scale. */
export const space = (steps: number) => steps * 4;

/** '#RRGGBB' + alpha → 'rgba(r,g,b,a)'. */
export function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}
