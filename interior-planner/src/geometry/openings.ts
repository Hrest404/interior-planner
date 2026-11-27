import type { Issue } from '../domain/integrity';
import { roomClearRect, roomSideOfWall, roomsOfWall, wallLeftNormal, type Point } from '../domain/rooms';
import type { Apartment, DoorOpening, Id, Opening } from '../domain/types';
import { EPS_CM } from '../domain/units';
import { intervalsOverlap, sectorPolygon } from './polygon';

/** Глубина запрещённой зоны перед дверью, см (SPEC §11.3). */
export const DOOR_CLEAR_DEPTH_CM = 30;

export interface WallFrame {
  origin: Point; // вершина a
  u: Point; // единичный вектор a → b
  length: number;
}

export function wallFrame(a: Apartment, wallId: Id): WallFrame | null {
  const w = a.walls[wallId];
  const va = w && a.vertices[w.a];
  const vb = w && a.vertices[w.b];
  if (!w || !va || !vb) return null;
  const dx = vb.xCm - va.xCm;
  const dz = vb.zCm - va.zCm;
  const length = Math.hypot(dx, dz);
  if (length <= EPS_CM) return null;
  return { origin: { xCm: va.xCm, zCm: va.zCm }, u: { xCm: dx / length, zCm: dz / length }, length };
}

const along = (f: WallFrame, t: number): Point => ({ xCm: f.origin.xCm + f.u.xCm * t, zCm: f.origin.zCm + f.u.zCm * t });

/**
 * Участок оси стены (в см от вершины a), на котором у комнаты есть чистая поверхность:
 * пересечение отрезка стены с проекцией чистого прямоугольника комнаты.
 */
export function clearIntervalOnWall(a: Apartment, wallId: Id, roomId: Id): [number, number] | null {
  const f = wallFrame(a, wallId);
  const room = a.rooms[roomId];
  const clear = room ? roomClearRect(a, room) : null;
  if (!f || !clear?.ok) return null;
  const r = clear.value;
  const horizontal = Math.abs(f.u.zCm) < 1e-9;
  const [c0, c1] = horizontal ? [r.x0, r.x1] : [r.z0, r.z1];
  const o = horizontal ? f.origin.xCm : f.origin.zCm;
  const dir = horizontal ? f.u.xCm : f.u.zCm;
  const t0 = (c0 - o) / dir;
  const t1 = (c1 - o) / dir;
  const lo = Math.max(0, Math.min(t0, t1));
  const hi = Math.min(f.length, Math.max(t0, t1));
  return hi - lo > EPS_CM ? [lo, hi] : null;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Название проёма для пользователя: по комнатам, а не по идентификатору. */
export function openingLabel(a: Apartment, o: Opening): string {
  const owners = roomsOfWall(a, o.wallId);
  if (o.kind === 'window') return owners[0] ? `Окно в комнате «${owners[0].name}»` : 'Окно';
  if (owners.length === 1) return 'Входная дверь';
  if (owners.length === 2) return `Дверь между «${owners[0]!.name}» и «${owners[1]!.name}»`;
  return 'Дверь';
}

/** Пределы размеров проёмов, SPEC §3.2, см. */
export const OPENING_LIMITS = {
  door: { width: [60, 200], height: [190, 260] },
  window: { width: [40, 300], height: [40, 260], sill: [0, 150] },
} as const;

/** Координата вдоль стены (x у горизонтальной, z у вертикальной) и направление a → b. */
function wallAxis(f: WallFrame): { start: number; dir: 1 | -1; axis: 'x' | 'z' } {
  const horizontal = Math.abs(f.u.zCm) < 1e-9;
  const dir = (horizontal ? f.u.xCm : f.u.zCm) > 0 ? 1 : -1;
  return { start: horizontal ? f.origin.xCm : f.origin.zCm, dir, axis: horizontal ? 'x' : 'z' };
}

/** Координата меньшего (левого или верхнего) края проёма на плане. */
export function openingLowEdge(a: Apartment, o: Opening): number | null {
  const f = wallFrame(a, o.wallId);
  if (!f) return null;
  const { start, dir } = wallAxis(f);
  return dir > 0 ? start + o.offsetCm : start - o.offsetCm - o.widthCm;
}

/** Отступ от вершины a для проёма с заданным меньшим краем и шириной. */
export function offsetForLowEdge(a: Apartment, wallId: Id, lowEdge: number, widthCm: number): number | null {
  const f = wallFrame(a, wallId);
  if (!f) return null;
  const { start, dir } = wallAxis(f);
  return dir > 0 ? lowEdge - start : start - lowEdge - widthCm;
}

/** Ось, вдоль которой двигается проём на плане. */
export function openingAxis(a: Apartment, wallId: Id): 'x' | 'z' | null {
  const f = wallFrame(a, wallId);
  return f ? wallAxis(f).axis : null;
}

/**
 * Свободный участок стены в координатах плана: пересечение чистых участков всех
 * прилегающих комнат (общая дверь должна лежать в обеих).
 */
export function freeIntervalOnWall(a: Apartment, wallId: Id): [number, number] | null {
  const f = wallFrame(a, wallId);
  if (!f) return null;
  const { start, dir } = wallAxis(f);
  let lo = -Infinity;
  let hi = Infinity;
  for (const room of roomsOfWall(a, wallId)) {
    const iv = clearIntervalOnWall(a, wallId, room.id);
    if (!iv) return null;
    const [c0, c1] = dir > 0 ? [start + iv[0], start + iv[1]] : [start - iv[1], start - iv[0]];
    lo = Math.max(lo, c0);
    hi = Math.min(hi, c1);
  }
  return Number.isFinite(lo) && hi - lo > EPS_CM ? [lo, hi] : null;
}

/** Вертикальный диапазон проёма от пола. */
export function openingVerticalRange(o: Opening): [number, number] {
  return o.kind === 'window' ? [o.sillCm, o.sillCm + o.heightCm] : [0, o.heightCm];
}

/** 5.3: границы и пересечения проёмов, окна на внешних стенах, граф проходов. */
export function checkOpenings(a: Apartment): Issue[] {
  const issues: Issue[] = [];
  const openings = Object.values(a.openings);

  for (const o of openings) {
    const owners = roomsOfWall(a, o.wallId);
    const label = openingLabel(a, o);
    for (const room of owners) {
      const iv = clearIntervalOnWall(a, o.wallId, room.id);
      if (!iv || o.offsetCm < iv[0] - EPS_CM || o.offsetCm + o.widthCm > iv[1] + EPS_CM) {
        issues.push({ code: 'invalid-opening', message: `${label} выходит за стену комнаты «${room.name}»`, ids: [o.id, room.id] });
      }
    }
    const lim = o.kind === 'door' ? OPENING_LIMITS.door : OPENING_LIMITS.window;
    const bounds: [string, number, readonly [number, number]][] = [['ширина', o.widthCm, lim.width], ['высота', o.heightCm, lim.height]];
    if (o.kind === 'window') bounds.push(['высота подоконника', o.sillCm, OPENING_LIMITS.window.sill]);
    for (const [what, v, [min, max]] of bounds) {
      if (v < min - EPS_CM || v > max + EPS_CM) {
        issues.push({ code: 'invalid-opening', message: `${label}: ${what} ${Math.round(v)} см вне допустимых ${min}–${max} см`, ids: [o.id] });
      }
    }
    const [, top] = openingVerticalRange(o);
    if (top > a.ceilingHeightCm + EPS_CM) {
      issues.push({ code: 'invalid-opening', message: `${label} выше потолка`, ids: [o.id] });
    }
    if (o.kind === 'window' && owners.length !== 1) {
      issues.push({ code: 'invalid-opening', message: `${label} может быть только на внешней стене`, ids: [o.id] });
    }
  }

  for (let i = 0; i < openings.length; i++) {
    for (let j = i + 1; j < openings.length; j++) {
      const p = openings[i]!;
      const q = openings[j]!;
      if (p.wallId !== q.wallId) continue;
      if (intervalsOverlap(p.offsetCm, p.offsetCm + p.widthCm, q.offsetCm, q.offsetCm + q.widthCm)) {
        issues.push({ code: 'invalid-opening', message: `${openingLabel(a, p)} и ${lowerFirst(openingLabel(a, q))} пересекаются`, ids: [p.id, q.id] });
      }
    }
  }

  issues.push(...checkPassages(a));
  return issues;
}

/** Граф проходов: дверь на общей стене связывает две комнаты, на внешней — ведёт наружу. */
export function passageGraph(a: Apartment): { links: Map<Id, Set<Id>>; entranceRooms: Set<Id> } {
  const links = new Map<Id, Set<Id>>(Object.keys(a.rooms).map((id) => [id, new Set<Id>()]));
  const entranceRooms = new Set<Id>();
  for (const o of Object.values(a.openings)) {
    if (o.kind !== 'door') continue;
    const owners = roomsOfWall(a, o.wallId);
    if (owners.length === 1) entranceRooms.add(owners[0]!.id);
    if (owners.length === 2) {
      links.get(owners[0]!.id)?.add(owners[1]!.id);
      links.get(owners[1]!.id)?.add(owners[0]!.id);
    }
  }
  return { links, entranceRooms };
}

export function checkPassages(a: Apartment): Issue[] {
  const { links, entranceRooms } = passageGraph(a);
  if (Object.keys(a.rooms).length === 0) return [];
  if (entranceRooms.size === 0) return [{ code: 'passage', message: 'В квартире нет входной двери', ids: [] }];
  const seen = new Set<Id>(entranceRooms);
  const queue = [...entranceRooms];
  while (queue.length > 0) {
    for (const next of links.get(queue.shift()!) ?? []) {
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return Object.values(a.rooms)
    .filter((r) => !seen.has(r.id))
    .map((r) => ({ code: 'passage' as const, message: `В помещение «${r.name}» нельзя пройти: нет двери`, ids: [r.id] }));
}

export interface DoorZone {
  doorId: Id;
  kind: 'threshold' | 'swing';
  polygon: Point[];
}

/**
 * Запрещённые для мебели зоны дверей комнаты (D-06): прямоугольник глубиной 30 см перед
 * проёмом и, если створка открывается в эту комнату, сектор в четверть круга радиусом в ширину двери.
 */
export function doorZones(a: Apartment, roomId: Id): DoorZone[] {
  const zones: DoorZone[] = [];
  for (const o of Object.values(a.openings)) {
    if (o.kind !== 'door') continue;
    const wall = a.walls[o.wallId];
    const f = wallFrame(a, o.wallId);
    const side = roomSideOfWall(a, o.wallId, roomId);
    if (!wall || !f || !side) continue;
    const left = wallLeftNormal(a, wall)!;
    const n = side === 'left' ? left : { xCm: -left.xCm, zCm: -left.zCm };
    const face = wall.thicknessCm / 2;
    const p0 = along(f, o.offsetCm);
    const p1 = along(f, o.offsetCm + o.widthCm);
    const off = (p: Point, d: number): Point => ({ xCm: p.xCm + n.xCm * d, zCm: p.zCm + n.zCm * d });
    zones.push({
      doorId: o.id,
      kind: 'threshold',
      polygon: [off(p0, face), off(p1, face), off(p1, face + DOOR_CLEAR_DEPTH_CM), off(p0, face + DOOR_CLEAR_DEPTH_CM)],
    });
    if (o.swing === side) zones.push({ doorId: o.id, kind: 'swing', polygon: swingSector(o, f, n, face) });
  }
  return zones;
}

function swingSector(o: DoorOpening, f: WallFrame, n: Point, face: number): Point[] {
  const hingeT = o.hinge === 'start' ? o.offsetCm : o.offsetCm + o.widthCm;
  const towardOther = o.hinge === 'start' ? f.u : { xCm: -f.u.xCm, zCm: -f.u.zCm };
  const hinge = along(f, hingeT);
  const center = { xCm: hinge.xCm + n.xCm * face, zCm: hinge.zCm + n.zCm * face };
  return sectorPolygon(center, o.widthCm, towardOther, n);
}
