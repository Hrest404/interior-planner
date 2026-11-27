import type { Rect } from '../domain/rooms';

/**
 * Вид плана — видимая область в сантиметрах проекта (viewBox SVG). Масштаб и сдвиг
 * меняют только её; координаты предметов не меняются (SPEC §10.1).
 */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const FIT_MARGIN_CM = 60;
/** Пределы приближения относительно вписанного вида. */
export const MAX_ZOOM_IN = 8;
export const MAX_ZOOM_OUT = 4;

export function fitViewBox(r: Rect, marginCm = FIT_MARGIN_CM): ViewBox {
  return { x: r.x0 - marginCm, y: r.z0 - marginCm, w: r.x1 - r.x0 + 2 * marginCm, h: r.z1 - r.z0 + 2 * marginCm };
}

/**
 * Масштаб вокруг точки (см): точка под указателем остаётся на месте.
 * factor > 1 — приближение. Масштаб ограничен относительно вписанного вида `base`.
 */
export function zoomAt(vb: ViewBox, base: ViewBox, anchor: { x: number; y: number }, factor: number): ViewBox {
  const minW = base.w / MAX_ZOOM_IN;
  const maxW = base.w * MAX_ZOOM_OUT;
  const w = Math.min(maxW, Math.max(minW, vb.w / factor));
  const k = w / vb.w;
  return {
    x: anchor.x - (anchor.x - vb.x) * k,
    y: anchor.y - (anchor.y - vb.y) * k,
    w,
    h: vb.h * k,
  };
}

export function panBy(vb: ViewBox, dxCm: number, dyCm: number): ViewBox {
  return { ...vb, x: vb.x - dxCm, y: vb.y - dyCm };
}

/** Сантиметров на экранный пиксель при preserveAspectRatio="xMidYMid meet". */
export function cmPerPixel(vb: ViewBox, el: ScreenRect): number {
  return Math.max(vb.w / el.width, vb.h / el.height);
}

/** Экран → см проекта для xMidYMid meet: то же, что даёт getScreenCTM().inverse(). */
export function screenToPlan(vb: ViewBox, el: ScreenRect, clientX: number, clientY: number): { x: number; y: number } {
  const s = cmPerPixel(vb, el);
  const offX = (el.width - vb.w / s) / 2;
  const offY = (el.height - vb.h / s) / 2;
  return { x: vb.x + (clientX - el.left - offX) * s, y: vb.y + (clientY - el.top - offY) * s };
}

export function planToScreen(vb: ViewBox, el: ScreenRect, x: number, y: number): { x: number; y: number } {
  const s = cmPerPixel(vb, el);
  const offX = (el.width - vb.w / s) / 2;
  const offY = (el.height - vb.h / s) / 2;
  return { x: el.left + offX + (x - vb.x) / s, y: el.top + offY + (y - vb.y) / s };
}
