/**
 * Модель времени суток (задача 20.1, D-12): час 0–24 → направление, цвет и сила солнца и луны,
 * цвета неба, свет окружения, видимость звёзд. Чистые функции без three.js: числа и #rrggbb,
 * поэтому модель проверяется модульными тестами (при итоговой проверке).
 *
 * Оси сцены: +X — восток, +Z — юг (условно), Y вверх. Солнце восходит в 6:00 на востоке,
 * в 12:00 в зените-юге, заходит в 18:00 на западе; луна — напротив солнца.
 */

export interface TimeState {
  hour: number;
  /** Единичный вектор «от сцены к солнцу» и «к луне». */
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  /** Высота солнца над горизонтом, −1…1 (синус угла). */
  sunElevation: number;
  sunColor: string;
  sunIntensity: number;
  moonColor: string;
  moonIntensity: number;
  /** Небо: зенит и горизонт. */
  skyTop: string;
  skyHorizon: string;
  /** Заполняющий свет (полусфера) и интенсивность окружения сцены. */
  ambientSky: string;
  ambientGround: string;
  ambientIntensity: number;
  environmentIntensity: number;
  /** 0 — звёзд нет (день), 1 — полная яркость (ночь). */
  starsOpacity: number;
  /** Цвет земли за окном. */
  ground: string;
}

interface Key {
  h: number;
  skyTop: string;
  skyHorizon: string;
  sun: string;
  ambientSky: string;
  ambientGround: string;
  ambient: number;
  env: number;
  ground: string;
}

// Ключевые моменты суток; между ними значения плавно интерполируются.
const KEYS: Key[] = [
  { h: 0, skyTop: '#04060f', skyHorizon: '#0b1224', sun: '#ffd6a0', ambientSky: '#6f86b8', ambientGround: '#1a1d26', ambient: 0.16, env: 0.1, ground: '#10151a' },
  { h: 5, skyTop: '#060a18', skyHorizon: '#12203a', sun: '#ffb27a', ambientSky: '#6f86b8', ambientGround: '#1c2029', ambient: 0.18, env: 0.1, ground: '#12171c' },
  { h: 6.5, skyTop: '#4a5f93', skyHorizon: '#f2a878', sun: '#ffab6e', ambientSky: '#c4b0a8', ambientGround: '#5b5046', ambient: 0.3, env: 0.25, ground: '#47503a' },
  { h: 8.5, skyTop: '#5a95d8', skyHorizon: '#cfe0ee', sun: '#fff0d6', ambientSky: '#f1efe8', ambientGround: '#6b6358', ambient: 0.42, env: 0.4, ground: '#5d7a45' },
  { h: 12, skyTop: '#3f86df', skyHorizon: '#cfe3f5', sun: '#fff6e6', ambientSky: '#f4f1ea', ambientGround: '#6b6358', ambient: 0.45, env: 0.45, ground: '#628a47' },
  { h: 16.5, skyTop: '#4a8ad6', skyHorizon: '#d6e2ee', sun: '#fff0d2', ambientSky: '#f3ede2', ambientGround: '#6b6358', ambient: 0.44, env: 0.42, ground: '#5f8445' },
  { h: 18.5, skyTop: '#5a6fa8', skyHorizon: '#f59a62', sun: '#ff9a55', ambientSky: '#d6b8a6', ambientGround: '#52483f', ambient: 0.3, env: 0.25, ground: '#46503a' },
  { h: 20, skyTop: '#1d2547', skyHorizon: '#6b4a5c', sun: '#ff8a4a', ambientSky: '#7c88b4', ambientGround: '#2a2a33', ambient: 0.2, env: 0.14, ground: '#1d2229' },
  { h: 22, skyTop: '#060a18', skyHorizon: '#12203a', sun: '#ff8a4a', ambientSky: '#6f86b8', ambientGround: '#1c2029', ambient: 0.17, env: 0.1, ground: '#12171c' },
  { h: 24, skyTop: '#04060f', skyHorizon: '#0b1224', sun: '#ffd6a0', ambientSky: '#6f86b8', ambientGround: '#1a1d26', ambient: 0.16, env: 0.1, ground: '#10151a' },
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as [number, number, number];
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return `#${ca.map((v, i) => Math.round(lerp(v, cb[i]!, t)).toString(16).padStart(2, '0')).join('')}`;
}

/** Час приводится к диапазону [0, 24]; значения вне диапазона и NaN — к ближайшему допустимому. */
export function normalizeHour(hour: number): number {
  if (!Number.isFinite(hour)) return 12;
  return Math.min(24, Math.max(0, hour));
}

export const HOUR_PRESETS = { morning: 8, day: 13, evening: 19, night: 23 } as const;

export function formatHour(hour: number): string {
  const h = normalizeHour(hour);
  const total = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function timeState(hourRaw: number): TimeState {
  const hour = normalizeHour(hourRaw);
  let i = 0;
  while (i < KEYS.length - 2 && hour > KEYS[i + 1]!.h) i += 1;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const t = smooth(clamp01((hour - a.h) / (b.h - a.h)));

  const angle = ((hour - 6) / 12) * Math.PI;
  const rawSun: [number, number, number] = [Math.cos(angle), Math.sin(angle), 0.35];
  const len = Math.hypot(...rawSun);
  const sunDir: [number, number, number] = [rawSun[0] / len, rawSun[1] / len, rawSun[2] / len];
  const moonDir: [number, number, number] = [-sunDir[0], -sunDir[1], sunDir[2]];
  const sunElevation = sunDir[1];

  // Сила света плавно растёт по мере подъёма над горизонтом: рассвет и закат не «включаются» скачком.
  const sunUp = smooth(clamp01((sunElevation + 0.04) / 0.34));
  const moonUp = smooth(clamp01((-sunElevation + 0.04) / 0.34));
  const dayPart = smooth(clamp01((sunElevation + 0.1) / 0.5));

  return {
    hour,
    sunDir,
    moonDir,
    sunElevation,
    sunColor: mixHex(a.sun, b.sun, t),
    sunIntensity: 2.4 * sunUp,
    moonColor: '#a8bcff',
    moonIntensity: 0.32 * moonUp,
    skyTop: mixHex(a.skyTop, b.skyTop, t),
    skyHorizon: mixHex(a.skyHorizon, b.skyHorizon, t),
    ambientSky: mixHex(a.ambientSky, b.ambientSky, t),
    ambientGround: mixHex(a.ambientGround, b.ambientGround, t),
    ambientIntensity: lerp(a.ambient, b.ambient, t),
    environmentIntensity: lerp(a.env, b.env, t),
    starsOpacity: 1 - dayPart,
    ground: mixHex(a.ground, b.ground, t),
  };
}
