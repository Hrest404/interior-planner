import type { Apartment, Id, Room, Vertex, Wall, WallSide } from './types';
import { EPS_CM } from './units';

export interface Point {
  xCm: number;
  zCm: number;
}

/** Осевой прямоугольник, см. x0 < x1, z0 < z1. */
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

function getVertex(a: Apartment, id: Id): Vertex | undefined {
  return a.vertices[id];
}

/** Вершины обхода границы комнаты по осям стен (каждая вершина один раз). */
export function roomAxisPolygon(a: Apartment, room: Room): Result<Point[]> {
  if (room.boundary.length < 3) return { ok: false, error: `Комната «${room.name}»: граница короче трёх стен` };
  const ids: Id[] = [];
  let prevEnd: Id | null = null;
  for (const ref of room.boundary) {
    const wall = a.walls[ref.wallId];
    if (!wall) return { ok: false, error: `Комната «${room.name}»: нет стены ${ref.wallId}` };
    const start = ref.reversed ? wall.b : wall.a;
    const end = ref.reversed ? wall.a : wall.b;
    if (prevEnd !== null && prevEnd !== start) {
      return { ok: false, error: `Комната «${room.name}»: граница разорвана у стены ${wall.id}` };
    }
    ids.push(start);
    prevEnd = end;
  }
  if (prevEnd !== ids[0]) return { ok: false, error: `Комната «${room.name}»: граница не замкнута` };

  const points: Point[] = [];
  for (const id of ids) {
    const v = getVertex(a, id);
    if (!v) return { ok: false, error: `Комната «${room.name}»: нет вершины ${id}` };
    points.push({ xCm: v.xCm, zCm: v.zCm });
  }
  return { ok: true, value: points };
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPS_CM;
}

/** Убирает промежуточные вершины на прямых участках (стыки нескольких стен одной стороны). */
function dropCollinear(points: Point[]): Point[] {
  const n = points.length;
  return points.filter((p, i) => {
    const prev = points[(i - 1 + n) % n]!;
    const next = points[(i + 1) % n]!;
    const cross = (p.xCm - prev.xCm) * (next.zCm - p.zCm) - (p.zCm - prev.zCm) * (next.xCm - p.xCm);
    return Math.abs(cross) > EPS_CM;
  });
}

/** Осевой прямоугольник комнаты; ошибка, если комната не прямоугольная со сторонами по осям (D-01). */
export function roomAxisRect(a: Apartment, room: Room): Result<Rect> {
  const poly = roomAxisPolygon(a, room);
  if (!poly.ok) return poly;
  const corners = dropCollinear(poly.value);
  if (corners.length !== 4) return { ok: false, error: `Комната «${room.name}» не прямоугольная` };
  for (let i = 0; i < 4; i++) {
    const p = corners[i]!;
    const q = corners[(i + 1) % 4]!;
    if (!near(p.xCm, q.xCm) && !near(p.zCm, q.zCm)) {
      return { ok: false, error: `Комната «${room.name}»: стороны не параллельны осям плана` };
    }
  }
  const xs = corners.map((p) => p.xCm);
  const zs = corners.map((p) => p.zCm);
  const rect = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  if (rect.x1 - rect.x0 <= EPS_CM || rect.z1 - rect.z0 <= EPS_CM) {
    return { ok: false, error: `Комната «${room.name}» имеет нулевую площадь` };
  }
  return { ok: true, value: rect };
}

export type Side = 'x0' | 'x1' | 'z0' | 'z1';

/** К какой стороне осевого прямоугольника относится стена (или null, если не лежит на его стороне). */
export function wallSideOfRect(a: Apartment, wall: Wall, r: Rect): Side | null {
  const va = a.vertices[wall.a];
  const vb = a.vertices[wall.b];
  if (!va || !vb) return null;
  if (near(va.xCm, vb.xCm)) {
    if (near(va.xCm, r.x0)) return 'x0';
    if (near(va.xCm, r.x1)) return 'x1';
  }
  if (near(va.zCm, vb.zCm)) {
    if (near(va.zCm, r.z0)) return 'z0';
    if (near(va.zCm, r.z1)) return 'z1';
  }
  return null;
}

/**
 * Чистый прямоугольник пола: осевой прямоугольник, уменьшенный на половину толщины
 * стены с каждой стороны. Единственный источник внутренних поверхностей для плана,
 * сцены и проверок (SPEC §7).
 */
/** Толщина стены на каждой стороне осевого прямоугольника комнаты. */
export function roomSideThickness(a: Apartment, room: Room): Result<Record<Side, number>> {
  const axis = roomAxisRect(a, room);
  if (!axis.ok) return axis;
  const thickness: Partial<Record<Side, number>> = {};
  for (const ref of room.boundary) {
    const wall = a.walls[ref.wallId]!;
    const side = wallSideOfRect(a, wall, axis.value);
    if (!side) return { ok: false, error: `Комната «${room.name}»: стена ${wall.id} не лежит на стороне комнаты` };
    const prev = thickness[side];
    if (prev !== undefined && !near(prev, wall.thicknessCm)) {
      return { ok: false, error: `Комната «${room.name}»: на одной стороне стены разной толщины` };
    }
    thickness[side] = wall.thicknessCm;
  }
  return { ok: true, value: { x0: thickness.x0 ?? 0, x1: thickness.x1 ?? 0, z0: thickness.z0 ?? 0, z1: thickness.z1 ?? 0 } };
}

export function roomClearRect(a: Apartment, room: Room): Result<Rect> {
  const axis = roomAxisRect(a, room);
  if (!axis.ok) return axis;
  const r = axis.value;
  const th = roomSideThickness(a, room);
  if (!th.ok) return th;
  const t = (s: Side) => th.value[s];
  const clear = {
    x0: r.x0 + t('x0') / 2,
    x1: r.x1 - t('x1') / 2,
    z0: r.z0 + t('z0') / 2,
    z1: r.z1 - t('z1') / 2,
  };
  if (clear.x1 - clear.x0 <= EPS_CM || clear.z1 - clear.z0 <= EPS_CM) {
    return { ok: false, error: `Комната «${room.name}»: стены не оставляют места для пола` };
  }
  return { ok: true, value: clear };
}

export function rectArea(r: Rect): number {
  return (r.x1 - r.x0) * (r.z1 - r.z0);
}

/** Комнаты, в границу которых входит стена. Общая стена даёт две комнаты. */
export function roomsOfWall(a: Apartment, wallId: Id): Room[] {
  return Object.values(a.rooms).filter((room) => room.boundary.some((ref) => ref.wallId === wallId));
}

/**
 * Единичная нормаль «влево» от направления a→b на плане (X вправо, Z вниз, как на SVG):
 * идущему вправо (1, 0) левая сторона — вверх (0, −1).
 */
export function wallLeftNormal(a: Apartment, wall: Wall): Point | null {
  const va = a.vertices[wall.a];
  const vb = a.vertices[wall.b];
  if (!va || !vb) return null;
  const dx = vb.xCm - va.xCm;
  const dz = vb.zCm - va.zCm;
  const len = Math.hypot(dx, dz);
  if (len <= EPS_CM) return null;
  return { xCm: dz / len, zCm: -dx / len };
}

/** С какой стороны стены (относительно направления a→b) находится комната. */
export function roomSideOfWall(a: Apartment, wallId: Id, roomId: Id): WallSide | null {
  const room = a.rooms[roomId];
  const wall = a.walls[wallId];
  if (!room || !wall || !room.boundary.some((r) => r.wallId === wallId)) return null;
  const rect = roomAxisRect(a, room);
  const n = wallLeftNormal(a, wall);
  if (!rect.ok || !n) return null;
  const va = a.vertices[wall.a]!;
  const vb = a.vertices[wall.b]!;
  const step = wall.thicknessCm; // точка гарантированно за осью стены
  const px = (va.xCm + vb.xCm) / 2 + n.xCm * step;
  const pz = (va.zCm + vb.zCm) / 2 + n.zCm * step;
  const r = rect.value;
  const inside = px > r.x0 && px < r.x1 && pz > r.z0 && pz < r.z1;
  return inside ? 'left' : 'right';
}

/** Ориентированная площадь (формула шнуровки) в плоскости XZ; знак задаёт направление обхода. */
export function signedArea(points: Point[]): number {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    s += p.xCm * q.zCm - q.xCm * p.zCm;
  }
  return s / 2;
}

// ---------- Площади (SPEC §5.2, задача 3.4) ----------

/**
 * Сумма чистых площадей помещений, см². Используется в стартовом подборе схем.
 * Подпись для пользователя: «Площадь помещений (без стен)».
 */
export function totalClearAreaCm2(a: Apartment): number {
  let sum = 0;
  for (const room of Object.values(a.rooms)) {
    const r = roomClearRect(a, room);
    if (r.ok) sum += rectArea(r.value);
  }
  return sum;
}

/** Площадь объединения осевых прямоугольников (сжатие координат). */
export function unionArea(rects: Rect[]): number {
  const xs = [...new Set(rects.flatMap((r) => [r.x0, r.x1]))].toSorted((p, q) => p - q);
  const zs = [...new Set(rects.flatMap((r) => [r.z0, r.z1]))].toSorted((p, q) => p - q);
  let area = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < zs.length; j++) {
      const cx = (xs[i]! + xs[i + 1]!) / 2;
      const cz = (zs[j]! + zs[j + 1]!) / 2;
      if (rects.some((r) => cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1)) {
        area += (xs[i + 1]! - xs[i]!) * (zs[j + 1]! - zs[j]!);
      }
    }
  }
  return area;
}

/**
 * Площадь по внешнему контуру (со стенами), см². Каждая комната расширяется от осей
 * на половину толщины стен своих сторон; объединение покрывает внутренние стены
 * ровно один раз, а внешние — целиком. Подпись: «Площадь по внешнему контуру (со стенами)».
 */
export function outerContourAreaCm2(a: Apartment): number {
  const rects: Rect[] = [];
  for (const room of Object.values(a.rooms)) {
    const axis = roomAxisRect(a, room);
    const clear = roomClearRect(a, room);
    if (!axis.ok || !clear.ok) continue;
    const ax = axis.value;
    const cl = clear.value;
    rects.push({
      x0: ax.x0 - (cl.x0 - ax.x0),
      x1: ax.x1 + (ax.x1 - cl.x1),
      z0: ax.z0 - (cl.z0 - ax.z0),
      z1: ax.z1 + (ax.z1 - cl.z1),
    });
  }
  return unionArea(rects);
}

export const AREA_LABELS = {
  clear: 'Площадь помещений (без стен)',
  outer: 'Площадь по внешнему контуру (со стенами)',
} as const;
