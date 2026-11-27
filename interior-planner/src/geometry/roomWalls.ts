import { roomAxisRect, roomClearRect, roomSideThickness, roomsOfWall, wallSideOfRect, type Side } from '../domain/rooms';
import type { Apartment, Id, Room } from '../domain/types';
import { openingLowEdge, openingVerticalRange } from './openings';

/**
 * Внутренние поверхности активной комнаты для 3D (SPEC §10.2): четыре стороны чистого
 * прямоугольника, на каждой — стены из границы комнаты и проёмы в них. Только чтение
 * общей геометрии: сцена не хранит собственных координат.
 */
export interface SideHole {
  openingId: Id;
  kind: 'door' | 'window';
  /** Границы вдоль стороны (x для сторон z0/z1, z для сторон x0/x1), см. */
  lo: number;
  hi: number;
  /** Диапазон высот от пола, см. */
  y0: number;
  y1: number;
}

/** Участок стены на стороне комнаты: одна стена (между узлами), границы вдоль стороны, см. */
export interface SideSegment {
  wallId: Id;
  lo: number;
  hi: number;
}

export interface RoomSide {
  side: Side;
  /** Координата внутренней грани стены: z для z0/z1, x для x0/x1. */
  faceCm: number;
  /** Куда смотрит внутренняя грань: +1 — в сторону больших координат. */
  inwardSign: 1 | -1;
  thicknessCm: number;
  /** Протяжённость вдоль стороны с учётом толщины соседних стен в углах. */
  range: [number, number];
  horizontal: boolean;
  holes: SideHole[];
  /** Стены стороны слева направо (сверху вниз); каждая — отдельная поверхность для отделки. */
  segments: SideSegment[];
  /** Чистая часть стороны (там, где есть внутренняя поверхность), см. */
  clearRange: [number, number];
}

export interface RoomShell {
  floor: { x0: number; x1: number; z0: number; z1: number };
  sides: RoomSide[];
}

export function roomShell(a: Apartment, room: Room): RoomShell | null {
  const clear = roomClearRect(a, room);
  const axis = roomAxisRect(a, room);
  const th = roomSideThickness(a, room);
  if (!clear.ok || !axis.ok || !th.ok) return null;
  const c = clear.value;
  const t = th.value;
  const sides: RoomSide[] = (['z0', 'z1', 'x0', 'x1'] as const).map((side) => {
    const horizontal = side === 'z0' || side === 'z1';
    const wallIds = room.boundary
      .map((ref) => ref.wallId)
      .filter((id) => {
        const w = a.walls[id];
        return !!w && wallSideOfRect(a, w, axis.value) === side;
      });
    const holes: SideHole[] = [];
    for (const o of Object.values(a.openings)) {
      if (!wallIds.includes(o.wallId) || !roomsOfWall(a, o.wallId).some((r) => r.id === room.id)) continue;
      const low = openingLowEdge(a, o);
      if (low === null) continue;
      const [y0, y1] = openingVerticalRange(o);
      holes.push({ openingId: o.id, kind: o.kind, lo: low, hi: low + o.widthCm, y0, y1: Math.min(y1, a.ceilingHeightCm) });
    }
    holes.sort((p, q) => p.lo - q.lo);
    const segments: SideSegment[] = wallIds
      .map((id) => {
        const w = a.walls[id]!;
        const va = a.vertices[w.a]!;
        const vb = a.vertices[w.b]!;
        const [p, q] = horizontal ? [va.xCm, vb.xCm] : [va.zCm, vb.zCm];
        return { wallId: id, lo: Math.min(p, q), hi: Math.max(p, q) };
      })
      .toSorted((x, y) => x.lo - y.lo);
    const [r0, r1] = horizontal ? [c.x0 - t.x0, c.x1 + t.x1] : [c.z0 - t.z0, c.z1 + t.z1];
    return {
      side,
      faceCm: c[side],
      inwardSign: side === 'z0' || side === 'x0' ? 1 : -1,
      thicknessCm: t[side],
      range: [r0, r1],
      horizontal,
      holes,
      segments,
      clearRange: horizontal ? [c.x0, c.x1] : [c.z0, c.z1],
    };
  });
  return { floor: c, sides };
}

export interface WallPiece {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
}

/**
 * Разбиение стены на прямоугольные участки вокруг проёмов: простенки на всю высоту,
 * перемычки над проёмами и подоконные участки под окнами. Дверь доходит до пола.
 */
export function wallPieces(range: [number, number], heightCm: number, holes: SideHole[]): WallPiece[] {
  const pieces: WallPiece[] = [];
  let cursor = range[0];
  for (const h of holes) {
    if (h.lo > cursor) pieces.push({ s0: cursor, s1: h.lo, y0: 0, y1: heightCm });
    if (h.y0 > 0) pieces.push({ s0: h.lo, s1: h.hi, y0: 0, y1: h.y0 });
    if (h.y1 < heightCm) pieces.push({ s0: h.lo, s1: h.hi, y0: h.y1, y1: heightCm });
    cursor = Math.max(cursor, h.hi);
  }
  if (range[1] > cursor) pieces.push({ s0: cursor, s1: range[1], y0: 0, y1: heightCm });
  return pieces;
}

/** Участок стороны, которому принадлежит координата (за краями — ближайший). */
export function segmentAt(side: RoomSide, coord: number): SideSegment | null {
  const segs = side.segments;
  if (segs.length === 0) return null;
  return segs.find((s) => coord >= s.lo && coord <= s.hi) ?? (coord < segs[0]!.lo ? segs[0]! : segs[segs.length - 1]!);
}

export interface FinishPiece extends WallPiece {
  wallId: Id | null;
}

/**
 * Участки стены, разрезанные по границам стен стороны: у каждого куска ровно одна поверхность
 * («стена + комната»), а значит один материал.
 */
export function pieceSegments(side: RoomSide, pieces: WallPiece[]): FinishPiece[] {
  const cuts = side.segments.slice(0, -1).map((s) => s.hi);
  const out: FinishPiece[] = [];
  for (const p of pieces) {
    const points = [p.s0, ...cuts.filter((c) => c > p.s0 + 1e-6 && c < p.s1 - 1e-6), p.s1];
    for (let i = 0; i + 1 < points.length; i++) {
      const s0 = points[i]!;
      const s1 = points[i + 1]!;
      out.push({ ...p, s0, s1, wallId: segmentAt(side, (s0 + s1) / 2)?.wallId ?? null });
    }
  }
  return out;
}

/** Внутренняя сторона комнаты, на которой лежит стена; соседние комнаты за этой стеной. */
export function surfaceInfo(a: Apartment, roomId: Id, wallId: Id): { room: Room; side: RoomSide; others: Room[] } | null {
  const room = a.rooms[roomId];
  const shell = room ? roomShell(a, room) : null;
  const side = shell?.sides.find((s) => s.segments.some((g) => g.wallId === wallId));
  if (!room || !side) return null;
  const others = new Map<Id, Room>();
  for (const g of side.segments) for (const r of roomsOfWall(a, g.wallId)) if (r.id !== roomId) others.set(r.id, r);
  return { room, side, others: [...others.values()] };
}

export const SIDE_NAMES: Record<Side, string> = { z0: 'верхняя', z1: 'нижняя', x0: 'левая', x1: 'правая' };
