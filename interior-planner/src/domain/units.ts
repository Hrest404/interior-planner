import type { ModelUnit } from './types';

/** Геометрический допуск, см. Не связан с округлением подписей (SPEC §5.6). */
export const EPS_CM = 0.01;

/** 100 см = 1 единица сцены (метр). Преобразование выполняется только на границе сцены. */
export const CM_PER_SCENE_UNIT = 100;

export function cmToScene(cm: number): number {
  return cm / CM_PER_SCENE_UNIT;
}

export function sceneToCm(units: number): number {
  return units * CM_PER_SCENE_UNIT;
}

export function cm2ToM2(cm2: number): number {
  return cm2 / 10_000;
}

export function m2ToCm2(m2: number): number {
  return m2 * 10_000;
}

export const CM_PER_MODEL_UNIT: Record<ModelUnit, number> = { m: 100, cm: 1, mm: 0.1 };

/**
 * Масштаб, который нужно один раз применить к исходной модели, чтобы её единицы
 * стали единицами сцены. Положение предмета пересчитывается отдельно через cmToScene.
 */
export function modelScaleToScene(unit: ModelUnit): number {
  return sceneScaleForCmPerUnit(CM_PER_MODEL_UNIT[unit]);
}

/** То же для модели с произвольным масштабом: сколько см в одной единице файла. */
export function sceneScaleForCmPerUnit(cmPerUnit: number): number {
  return cmPerUnit / CM_PER_SCENE_UNIT;
}

const NBSP = ' ';

/** Подпись длины: целые сантиметры. Только для отображения. */
export function formatCm(cm: number): string {
  return `${Math.round(cm)}${NBSP}см`;
}

/** Подпись площади в м² с одним знаком после запятой. */
export function formatM2FromCm2(cm2: number): string {
  return `${cm2ToM2(cm2).toFixed(1).replace('.', ',')}${NBSP}м²`;
}

export type ParseResult = { ok: true; value: number } | { ok: false; error: string };

/**
 * Разбор поля «сантиметры»: запятая и точка принимаются, значение округляется
 * до целого (SPEC §3.2). NaN, бесконечность, ноль и отрицательные числа отклоняются.
 */
export function parseCmInput(text: string, range?: { min: number; max: number }, opts?: { allowZero?: boolean }): ParseResult {
  const normalized = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false, error: 'Введите число в сантиметрах' };
  }
  const value = Math.round(Number(normalized)) + 0; // +0: «−0» → 0
  if (!Number.isFinite(value) || value < 0 || (value === 0 && !opts?.allowZero)) {
    return { ok: false, error: opts?.allowZero ? 'Значение не может быть отрицательным' : 'Значение должно быть больше 0 см' };
  }
  if (range && (value < range.min || value > range.max)) {
    return { ok: false, error: `Допустимо от ${range.min} до ${range.max} см` };
  }
  return { ok: true, value };
}
