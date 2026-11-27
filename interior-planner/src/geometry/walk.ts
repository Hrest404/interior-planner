import type { Apartment, CatalogItem, Id } from '../domain/types';
import { wallLeftNormal } from '../domain/rooms';
import { footprintPolygons } from './placement';

/**
 * Движение игрока в режиме «Прогулка» (D-17, задача 24.3). Чистая геометрия на плане, в см:
 * игрок — круг радиуса `PLAYER_RADIUS_CM`; препятствия — стены (дверные проёмы, включая входную дверь,
 * проходятся только открытыми; окна не проходятся) и мебель (коллайдеры предметов, пересекающие
 * высоту тела; ковры и потолочные светильники выше головы не мешают). Столкновение разрешается
 * выталкиванием из препятствия, поэтому игрок скользит вдоль стен и мебели.
 */
export const PLAYER_RADIUS_CM = 25;
export const EYE_HEIGHT_CM = 160;
const BODY_BOTTOM_CM = 10;
const BODY_TOP_CM = 170;

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
type Pt = [number, number];

export interface Obstacles {
  rects: Rect[];
  polys: Pt[][];
}

const EPS = 1e-6;

/** Прямоугольники стен: ось от вершины a к b, толщина, концы продлены на половину толщины; проёмы открытых дверей вырезаны. */
function wallRects(a: Apartment, openDoors: ReadonlySet<Id>): Rect[] {
  const rects: Rect[] = [];
  for (const wall of Object.values(a.walls)) {
    const va = a.vertices[wall.a];
    const vb = a.vertices[wall.b];
    if (!va || !vb) continue;
    const horizontal = Math.abs(va.zCm - vb.zCm) < EPS;
    const half = wall.thicknessCm / 2;
    const from = horizontal ? va.xCm : va.zCm;
    const to = horizontal ? vb.xCm : vb.zCm;
    const dir = to >= from ? 1 : -1;
    const lo = Math.min(from, to) - half;
    const hi = Math.max(from, to) + half;
    // Проходы: открытые двери (межкомнатные и входная). Закрытая дверь — сплошная стена.
    const gaps: [number, number][] = [];
    for (const o of Object.values(a.openings)) {
      if (o.wallId !== wall.id || o.kind !== 'door' || !openDoors.has(o.id)) continue;
      const p0 = from + dir * o.offsetCm;
      const p1 = from + dir * (o.offsetCm + o.widthCm);
      gaps.push([Math.min(p0, p1), Math.max(p0, p1)]);
    }
    gaps.sort((x, y) => x[0] - y[0]);
    const parts: [number, number][] = [];
    let cursor = lo;
    for (const [g0, g1] of gaps) {
      if (g0 > cursor) parts.push([cursor, g0]);
      cursor = Math.max(cursor, g1);
    }
    if (cursor < hi) parts.push([cursor, hi]);
    for (const [p0, p1] of parts) {
      rects.push(horizontal ? { x0: p0, x1: p1, z0: va.zCm - half, z1: va.zCm + half } : { x0: va.xCm - half, x1: va.xCm + half, z0: p0, z1: p1 });
    }
  }
  return rects;
}

/**
 * Препятствия прогулки. `openDoors` — открытые двери (по умолчанию все закрыты);
 * `extraPolys` — дополнительные выпуклые препятствия в см (дома и деревья внешнего мира).
 */
export function buildObstacles(
  a: Apartment,
  lookup: (id: Id) => CatalogItem | undefined,
  openDoors: ReadonlySet<Id> = new Set(),
  extraPolys: readonly Pt[][] = [],
): Obstacles {
  const polys: Pt[][] = [];
  for (const f of Object.values(a.furniture)) {
    const item = lookup(f.catalogItemId);
    if (!item || item.layer === 'floor-covering') continue;
    const polysOf = footprintPolygons(item, f.xCm, f.zCm, f.rotationDeg);
    item.colliders.forEach((c, i) => {
      if (f.elevationCm + c.y0Cm < BODY_TOP_CM && f.elevationCm + c.y1Cm > BODY_BOTTOM_CM) {
        polys.push(polysOf[i]!.map((p): Pt => [p.xCm, p.zCm]));
      }
    });
  }
  return { rects: wallRects(a, openDoors), polys: [...polys, ...extraPolys] };
}

/** Створка двери на плане, см: петля, направление закрытой и открытой створки (D-17, прогулка). */
export interface DoorLeaf {
  id: Id;
  /** Ось петли. */
  hinge: Pt;
  /** Единичный вектор от петли вдоль закрытой створки. */
  closedDir: Pt;
  /** Единичный вектор от петли вдоль открытой (на 90°) створки — в сторону открывания. */
  openDir: Pt;
  /** Середина проёма на оси стены. */
  center: Pt;
  widthCm: number;
  heightCm: number;
  /** Входная дверь квартиры: ведёт на улицу. */
  entrance: boolean;
}

export function doorLeaves(a: Apartment): DoorLeaf[] {
  const out: DoorLeaf[] = [];
  for (const o of Object.values(a.openings)) {
    if (o.kind !== 'door') continue;
    const wall = a.walls[o.wallId];
    const va = wall && a.vertices[wall.a];
    const vb = wall && a.vertices[wall.b];
    const n = wall && wallLeftNormal(a, wall);
    if (!wall || !va || !vb || !n) continue;
    const len = Math.hypot(vb.xCm - va.xCm, vb.zCm - va.zCm);
    const u: Pt = [(vb.xCm - va.xCm) / len, (vb.zCm - va.zCm) / len];
    const at = (t: number): Pt => [va.xCm + u[0] * t, va.zCm + u[1] * t];
    const start = o.hinge === 'start';
    const sign = o.swing === 'left' ? 1 : -1;
    out.push({
      id: o.id,
      hinge: at(start ? o.offsetCm : o.offsetCm + o.widthCm),
      closedDir: start ? u : [-u[0], -u[1]],
      openDir: [n.xCm * sign, n.zCm * sign],
      center: at(o.offsetCm + o.widthCm / 2),
      widthCm: o.widthCm,
      heightCm: o.heightCm,
      entrance: o.id === 'entrance',
    });
  }
  return out;
}

/** Ближайшая к игроку дверь в пределах досягаемости (по середине проёма), иначе null. */
export function nearestDoor(leaves: readonly DoorLeaf[], x: number, z: number, reachCm = 150): DoorLeaf | null {
  let best: DoorLeaf | null = null;
  let bestD = reachCm;
  for (const l of leaves) {
    const d = Math.hypot(l.center[0] - x, l.center[1] - z);
    if (d <= bestD) {
      best = l;
      bestD = d;
    }
  }
  return best;
}

/** Вертикальный прыжок: скорость отрыва и ускорение свободного падения, см/с и см/с². */
export const JUMP_SPEED_CM_S = 360;
export const GRAVITY_CM_S2 = 980;

/** Шаг прыжка: новая высота над полом и вертикальная скорость; на полу скорость обнуляется. */
export function stepJump(heightCm: number, speedCmS: number, dt: number): { heightCm: number; speedCmS: number } {
  const v = speedCmS - GRAVITY_CM_S2 * dt;
  const h = heightCm + (speedCmS + v) * 0.5 * dt;
  return h <= 0 ? { heightCm: 0, speedCmS: 0 } : { heightCm: h, speedCmS: v };
}

/** Вытолкнуть круг из прямоугольника. */
function pushRect(p: Pt, r: number, rect: Rect): Pt {
  const cx = Math.min(rect.x1, Math.max(rect.x0, p[0]));
  const cz = Math.min(rect.z1, Math.max(rect.z0, p[1]));
  const dx = p[0] - cx;
  const dz = p[1] - cz;
  const d = Math.hypot(dx, dz);
  if (d >= r) return p;
  if (d > EPS) return [cx + (dx / d) * r, cz + (dz / d) * r];
  // Центр внутри: выход через ближайшую грань.
  const opts: [number, Pt][] = [
    [p[0] - rect.x0, [rect.x0 - r, p[1]]],
    [rect.x1 - p[0], [rect.x1 + r, p[1]]],
    [p[1] - rect.z0, [p[0], rect.z0 - r]],
    [rect.z1 - p[1], [p[0], rect.z1 + r]],
  ];
  opts.sort((x, y) => x[0] - y[0]);
  return opts[0]![1];
}

/** Вытолкнуть круг из выпуклого многоугольника. */
function pushPoly(p: Pt, r: number, poly: Pt[]): Pt {
  let inside = true;
  let best: { d: number; closest: Pt } | null = null;
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const cross = ex * (p[1] - a[1]) - ez * (p[0] - a[0]);
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== 0 && s !== sign) inside = false;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / len2));
    const closest: Pt = [a[0] + ex * t, a[1] + ez * t];
    const d = Math.hypot(p[0] - closest[0], p[1] - closest[1]);
    if (!best || d < best.d) best = { d, closest };
  }
  if (!best) return p;
  if (inside) {
    // Центр внутри: идём от ближайшей точки границы наружу на радиус.
    const dx = best.closest[0] - p[0];
    const dz = best.closest[1] - p[1];
    const d = Math.hypot(dx, dz) || 1;
    return [best.closest[0] + (dx / d) * r, best.closest[1] + (dz / d) * r];
  }
  if (best.d >= r) return p;
  const dx = p[0] - best.closest[0];
  const dz = p[1] - best.closest[1];
  return [best.closest[0] + (dx / best.d) * r, best.closest[1] + (dz / best.d) * r];
}

/** Новая позиция игрока (см) после сдвига с учётом столкновений. */
export function moveWithCollisions(o: Obstacles, from: { x: number; z: number }, dx: number, dz: number, radius = PLAYER_RADIUS_CM): { x: number; z: number } {
  let p: Pt = [from.x + dx, from.z + dz];
  for (let pass = 0; pass < 4; pass++) {
    const before = p;
    for (const r of o.rects) p = pushRect(p, radius, r);
    for (const poly of o.polys) p = pushPoly(p, radius, poly);
    if (Math.abs(p[0] - before[0]) < 1e-4 && Math.abs(p[1] - before[1]) < 1e-4) break;
  }
  return { x: p[0], z: p[1] };
}
