/** Цвета тёмной темы; должны совпадать с переменными в theme.css (проверяется тестом). */
export const themeColors = {
  bg: '#0f1115',
  surface: '#171a21',
  surfaceRaised: '#1f232c',
  border: '#2c313c',
  text: '#e6e8ec',
  textMuted: '#a3a9b5',
  accent: '#6ea8fe',
  accentText: '#0f1115',
  danger: '#ff7a7a',
  success: '#5fd39a',
  focus: '#9cc4ff',
} as const;

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m || !m[1]) throw new Error(`Некорректный цвет: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
