import type { Point, Rect } from '../domain/rooms';
import { EPS_CM } from '../domain/units';

/**
 * Пересечение выпуклых многоугольников по теореме о разделяющей оси.
 * Касание (перекрытие проекций не больше EPS_CM) пересечением не считается.
 */
export function convexPolygonsIntersect(a: Point[], b: Point[], eps = EPS_CM): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const nx = q.zCm - p.zCm;
      const nz = p.xCm - q.xCm;
      const len = Math.hypot(nx, nz);
      if (len <= 1e-9) continue;
      const ux = nx / len;
      const uz = nz / len;
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const v of a) { const d = v.xCm * ux + v.zCm * uz; aMin = Math.min(aMin, d); aMax = Math.max(aMax, d); }
      for (const v of b) { const d = v.xCm * ux + v.zCm * uz; bMin = Math.min(bMin, d); bMax = Math.max(bMax, d); }
      if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= eps) return false;
    }
  }
  return true;
}

/** Перекрытие отрезков [a0, a1] и [b0, b1] больше допуска (касание допустимо). */
export function intervalsOverlap(a0: number, a1: number, b0: number, b1: number, eps = EPS_CM): boolean {
  return Math.min(a1, b1) - Math.max(a0, b0) > eps;
}

/** Осевые прямоугольники перекрываются по площади (общая граница — не наложение). */
export function rectsOverlap(a: Rect, b: Rect, eps = EPS_CM): boolean {
  return intervalsOverlap(a.x0, a.x1, b.x0, b.x1, eps) && intervalsOverlap(a.z0, a.z1, b.z0, b.z1, eps);
}

export function rectPolygon(r: Rect): Point[] {
  return [
    { xCm: r.x0, zCm: r.z0 },
    { xCm: r.x1, zCm: r.z0 },
    { xCm: r.x1, zCm: r.z1 },
    { xCm: r.x0, zCm: r.z1 },
  ];
}

/** Сектор круга (выпуклый при угле ≤ 180°): центр и дуга от направления `from` к `to`. */
export function sectorPolygon(center: Point, radius: number, from: Point, to: Point, segments = 12): Point[] {
  const a0 = Math.atan2(from.zCm, from.xCm);
  let a1 = Math.atan2(to.zCm, to.xCm);
  let delta = a1 - a0;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  a1 = a0 + delta;
  const pts: Point[] = [center];
  for (let i = 0; i <= segments; i++) {
    const t = a0 + (delta * i) / segments;
    pts.push({ xCm: center.xCm + Math.cos(t) * radius, zCm: center.zCm + Math.sin(t) * radius });
  }
  return pts;
}

export function pointInConvex(p: Point, poly: Point[], eps = EPS_CM): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const cross = (b.xCm - a.xCm) * (p.zCm - a.zCm) - (b.zCm - a.zCm) * (p.xCm - a.xCm);
    const len = Math.hypot(b.xCm - a.xCm, b.zCm - a.zCm) || 1;
    const d = cross / len;
    if (Math.abs(d) <= eps) continue;
    const s = Math.sign(d);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}
