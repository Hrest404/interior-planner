import { cm2ToM2 } from '../domain/units';
import { fitScale, TEMPLATES, templateAtScale, type TemplateInfo } from './templates';

/** Допустимый ввод примерной площади, м² (сумма площадей помещений без стен). */
export const AREA_MIN_M2 = 15;
export const AREA_MAX_M2 = 300;

export type AreaParse = { ok: true; value: number } | { ok: false; error: string };

/** Разбор поля площади: запятая и точка, до одного знака после запятой. */
export function parseAreaInput(text: string): AreaParse {
  const t = text.trim().replace(',', '.');
  if (t === '') return { ok: false, error: 'Введите примерную площадь в м²' };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: 'Площадь — число в м², например 45 или 45,5' };
  const value = Math.round(Number(t) * 10) / 10;
  if (!Number.isFinite(value) || value < AREA_MIN_M2 || value > AREA_MAX_M2) {
    return { ok: false, error: `Площадь должна быть от ${AREA_MIN_M2} до ${AREA_MAX_M2} м²` };
  }
  return { ok: true, value };
}

export interface RankedTemplate {
  /** Схема, уже увеличенная под введённую площадь. */
  template: TemplateInfo;
  /** Масштаб осей схемы относительно базового; передаётся при загрузке схемы. */
  scale: number;
  areaM2: number;
  /** Разница с введённой площадью, м² (плюс — схема больше). */
  deltaM2: number;
}

/** Схемы с выбранным числом жилых комнат, ближайшие по площади помещений — первыми. */
export function rankTemplates(livingRooms: 1 | 2 | 3, targetM2: number): RankedTemplate[] {
  return TEMPLATES.filter((t) => t.livingRooms === livingRooms)
    .map((base) => {
      const scale = fitScale(base.id, targetM2);
      const template = templateAtScale(base.id, scale) ?? base;
      const areaM2 = Math.round(cm2ToM2(template.clearAreaCm2) * 10) / 10;
      return { template, scale, areaM2, deltaM2: Math.round((areaM2 - targetM2) * 10) / 10 };
    })
    .toSorted((a, b) => Math.abs(a.deltaM2) - Math.abs(b.deltaM2) || a.template.code.localeCompare(b.template.code));
}

/** Диапазон площадей схем с данным числом комнат — для подсказки у поля. */
export function areaRange(livingRooms: 1 | 2 | 3): [number, number] {
  const areas = TEMPLATES.filter((t) => t.livingRooms === livingRooms).map((t) => Math.round(cm2ToM2(t.clearAreaCm2) * 10) / 10);
  return [Math.min(...areas), Math.max(...areas)];
}
