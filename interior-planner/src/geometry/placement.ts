import type { Apartment, CatalogItem, FurnitureInstance, Id } from '../domain/types';
import { roomClearRect, roomsOfWall, type Point, type Rect } from '../domain/rooms';
import { EPS_CM } from '../domain/units';
import { doorZones, openingVerticalRange, wallFrame } from './openings';
import { convexPolygonsIntersect, intervalsOverlap, pointInConvex } from './polygon';

export type CatalogLookup = (id: Id) => CatalogItem | undefined;

export interface PlacementCandidate {
  catalogItemId: Id;
  roomId: Id;
  xCm: number;
  zCm: number;
  /** Высота опоры над полом. */
  elevationCm: number;
  rotationDeg: number;
  /** Переносимый предмет: исключается из проверки пересечений с самим собой. */
  instanceId: Id | null;
}

/** Категории причин SPEC §11.2. */
export type PlacementCode = 'ok' | 'outside-room' | 'intersection' | 'opening-conflict' | 'invalid-support' | 'invalid-data';

export interface PlacementResult {
  valid: boolean;
  code: PlacementCode;
  /** Сказуемое причины: «выходит за стену», «пересекает «Диван»». */
  predicate: string;
  /** Причина для пользователя; дополняет красный цвет (SPEC §14). */
  message: string;
  conflictIds: Id[];
}

const OK: PlacementResult = { valid: true, code: 'ok', predicate: '', message: '', conflictIds: [] };

function fail(code: PlacementCode, predicate: string, conflictIds: Id[] = []): PlacementResult {
  return { valid: false, code, predicate, message: `Предмет ${predicate}`, conflictIds };
}

/**
 * Локальная точка предмета → глобальные координаты плана. Поворот вокруг вертикали,
 * как `rotation.y` в Three.js: x = lx·cos + lz·sin, z = −lx·sin + lz·cos.
 * План и сцена используют эту же функцию, поэтому контуры совпадают.
 */
export function localToWorld(lx: number, lz: number, xCm: number, zCm: number, rotationDeg: number): Point {
  const r = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { xCm: xCm + lx * c + lz * s, zCm: zCm - lx * s + lz * c };
}

/** Четыре угла каждого коллайдера предмета в глобальных координатах. */
export function footprintPolygons(item: CatalogItem, xCm: number, zCm: number, rotationDeg: number): Point[][] {
  return item.colliders.map((b) => {
    const hw = b.widthCm / 2;
    const hd = b.depthCm / 2;
    return [
      [b.xCm - hw, b.zCm - hd],
      [b.xCm + hw, b.zCm - hd],
      [b.xCm + hw, b.zCm + hd],
      [b.xCm - hw, b.zCm + hd],
    ].map(([lx, lz]) => localToWorld(lx!, lz!, xCm, zCm, rotationDeg));
  });
}

/** Контур габарита предмета (ширина × глубина) — для опоры настольной лампы. */
export function outlinePolygon(item: CatalogItem, xCm: number, zCm: number, rotationDeg: number): Point[] {
  const hw = item.widthCm / 2;
  const hd = item.depthCm / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => localToWorld(lx!, lz!, xCm, zCm, rotationDeg));
}

/** Нормализация угла в диапазон [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

const near = (a: number, b: number) => Math.abs(a - b) <= EPS_CM;

function insideRect(p: Point, r: Rect): boolean {
  return p.xCm >= r.x0 - EPS_CM && p.xCm <= r.x1 + EPS_CM && p.zCm >= r.z0 - EPS_CM && p.zCm <= r.z1 + EPS_CM;
}

/** Предмет, на столешнице которого стоит точка; для способа установки «на столешницу». */
function findSupport(apartment: Apartment, lookup: CatalogLookup, roomId: Id, points: Point[], exclude: Id | null): FurnitureInstance | null {
  for (const f of Object.values(apartment.furniture)) {
    if (f.roomId !== roomId || f.id === exclude) continue;
    const it = lookup(f.catalogItemId);
    if (!it || it.surfaceHeightCm === null) continue;
    const top = outlinePolygon(it, f.xCm, f.zCm, f.rotationDeg);
    if (points.every((p) => pointInConvex(p, top))) return f;
  }
  return null;
}

/** Высота опоры по способу установки (D-05): пол, стена, потолок, столешница. */
export function resolveElevation(apartment: Apartment, lookup: CatalogLookup, item: CatalogItem, c: Omit<PlacementCandidate, 'elevationCm'>): number {
  switch (item.mount) {
    case 'floor': return 0;
    case 'wall': return item.mountHeightCm ?? 0;
    case 'ceiling': return apartment.ceilingHeightCm - item.heightCm;
    case 'tabletop': {
      const support = findSupport(apartment, lookup, c.roomId, [{ xCm: c.xCm, zCm: c.zCm }], c.instanceId);
      const sItem = support && lookup(support.catalogItemId);
      return support && sItem?.surfaceHeightCm != null ? support.elevationCm + sItem.surfaceHeightCm : 0;
    }
  }
}

/** Сторона чистого прямоугольника, на которой лежит задняя кромка настенного предмета. */
function wallSideOfBack(item: CatalogItem, c: PlacementCandidate, r: Rect): 'x0' | 'x1' | 'z0' | 'z1' | null {
  const b0 = localToWorld(-item.widthCm / 2, -item.depthCm / 2, c.xCm, c.zCm, c.rotationDeg);
  const b1 = localToWorld(item.widthCm / 2, -item.depthCm / 2, c.xCm, c.zCm, c.rotationDeg);
  if (near(b0.xCm, r.x0) && near(b1.xCm, r.x0)) return 'x0';
  if (near(b0.xCm, r.x1) && near(b1.xCm, r.x1)) return 'x1';
  if (near(b0.zCm, r.z0) && near(b1.zCm, r.z0)) return 'z0';
  if (near(b0.zCm, r.z1) && near(b1.zCm, r.z1)) return 'z1';
  return null;
}

/** Проёмы на стороне комнаты и их интервалы вдоль этой стороны (в мировых координатах). */
function openingsOnSide(apartment: Apartment, roomId: Id, side: 'x0' | 'x1' | 'z0' | 'z1', r: Rect) {
  const result: { id: Id; lo: number; hi: number; vertical: [number, number] }[] = [];
  const line = r[side];
  const horizontalSide = side === 'z0' || side === 'z1';
  for (const o of Object.values(apartment.openings)) {
    const wall = apartment.walls[o.wallId];
    const f = wallFrame(apartment, o.wallId);
    if (!wall || !f || !roomsOfWall(apartment, o.wallId).some((room) => room.id === roomId)) continue;
    const isHorizontalWall = Math.abs(f.u.zCm) < 1e-9;
    if (isHorizontalWall !== horizontalSide) continue;
    const axisCoord = horizontalSide ? f.origin.zCm : f.origin.xCm;
    if (Math.abs(Math.abs(axisCoord - line) - wall.thicknessCm / 2) > EPS_CM) continue;
    const s0 = horizontalSide ? f.origin.xCm + f.u.xCm * o.offsetCm : f.origin.zCm + f.u.zCm * o.offsetCm;
    const s1 = horizontalSide ? f.origin.xCm + f.u.xCm * (o.offsetCm + o.widthCm) : f.origin.zCm + f.u.zCm * (o.offsetCm + o.widthCm);
    result.push({ id: o.id, lo: Math.min(s0, s1), hi: Math.max(s0, s1), vertical: openingVerticalRange(o) });
  }
  return result;
}

/**
 * Проверка размещения (SPEC §11): данные → способ установки → границы комнаты (все углы
 * всех коллайдеров) → зоны дверей → пересечения с другими предметами по контуру и высоте.
 * Касание без проникновения допустимо (EPS_CM).
 */
export function validatePlacement(apartment: Apartment, lookup: CatalogLookup, c: PlacementCandidate): PlacementResult {
  const item = lookup(c.catalogItemId);
  if (!item) return fail('invalid-data', 'не найден в каталоге');
  if (![c.xCm, c.zCm, c.rotationDeg, c.elevationCm].every(Number.isFinite)) return fail('invalid-data', 'имеет некорректные координаты');
  const room = apartment.rooms[c.roomId];
  if (!room) return fail('invalid-data', 'находится вне комнаты');
  const clear = roomClearRect(apartment, room);
  if (!clear.ok) return fail('invalid-data', 'стоит в некорректной комнате');
  const r = clear.value;
  const polys = footprintPolygons(item, c.xCm, c.zCm, c.rotationDeg);
  const y0 = c.elevationCm;
  const y1 = c.elevationCm + item.heightCm;

  // Способ установки.
  if ((item.mount === 'ceiling' || item.mount === 'tabletop') && !item.isLight) {
    return fail('invalid-support', item.mount === 'ceiling' ? 'нельзя повесить на потолок' : 'нельзя поставить на столешницу');
  }
  if (item.mount === 'floor' && !near(c.elevationCm, 0)) return fail('invalid-support', 'должен стоять на полу');
  if (item.mount === 'ceiling' && !near(y1, apartment.ceilingHeightCm)) return fail('invalid-support', 'должен висеть под потолком');
  if (y1 > apartment.ceilingHeightCm + EPS_CM) return fail('outside-room', 'выше потолка');

  // Границы комнаты.
  for (const poly of polys) {
    if (!poly.every((p) => insideRect(p, r))) return fail('outside-room', 'выходит за стену', [room.id]);
  }

  // Настенный предмет: задняя сторона на стене, без проёмов на этом участке.
  if (item.mount === 'wall') {
    const side = wallSideOfBack(item, c, r);
    if (!side) return fail('invalid-support', 'должен висеть на стене');
    const horizontalSide = side === 'z0' || side === 'z1';
    const coords = polys.flat().map((p) => (horizontalSide ? p.xCm : p.zCm));
    const lo = Math.min(...coords);
    const hi = Math.max(...coords);
    for (const o of openingsOnSide(apartment, room.id, side, r)) {
      if (intervalsOverlap(lo, hi, o.lo, o.hi) && intervalsOverlap(y0, y1, o.vertical[0], o.vertical[1])) {
        return fail('opening-conflict', 'закрывает проём', [o.id]);
      }
    }
  }

  // Настольная лампа — только на столешнице.
  let supportId: Id | null = null;
  if (item.mount === 'tabletop') {
    const support = findSupport(apartment, lookup, room.id, polys.flat(), c.instanceId);
    const sItem = support && lookup(support.catalogItemId);
    if (!support || sItem?.surfaceHeightCm == null || !near(c.elevationCm, support.elevationCm + sItem.surfaceHeightCm)) {
      return fail('invalid-support', 'можно поставить только на стол');
    }
    supportId = support.id;
  }

  // Зоны дверей (D-06): ковры (покрытия пола) и предметы выше двери не ограничиваются.
  if (item.layer !== 'floor-covering') {
    for (const zone of doorZones(apartment, room.id)) {
      const door = apartment.openings[zone.doorId];
      if (door && y0 >= door.heightCm - EPS_CM) continue;
      if (polys.some((p) => convexPolygonsIntersect(p, zone.polygon))) {
        return fail('opening-conflict', zone.kind === 'threshold' ? 'перекрывает дверной проём' : 'стоит в зоне открывания двери', [zone.doorId]);
      }
    }
  }

  // Пересечения предметов: по контурам коллайдеров и диапазонам высот (D-05).
  for (const other of Object.values(apartment.furniture)) {
    if (other.roomId !== room.id || other.id === c.instanceId || other.id === supportId) continue;
    const oItem = lookup(other.catalogItemId);
    if (!oItem) continue;
    const covA = item.layer === 'floor-covering';
    const covB = oItem.layer === 'floor-covering';
    if (covA !== covB) continue; // ковёр под мебелью разрешён
    const oPolys = footprintPolygons(oItem, other.xCm, other.zCm, other.rotationDeg);
    for (let i = 0; i < item.colliders.length; i++) {
      const a = item.colliders[i]!;
      for (let j = 0; j < oItem.colliders.length; j++) {
        const b = oItem.colliders[j]!;
        if (!intervalsOverlap(y0 + a.y0Cm, y0 + a.y1Cm, other.elevationCm + b.y0Cm, other.elevationCm + b.y1Cm)) continue;
        if (convexPolygonsIntersect(polys[i]!, oPolys[j]!)) {
          return fail('intersection', `пересекает «${oItem.name}»`, [other.id]);
        }
      }
    }
  }

  return OK;
}

export function candidateFromInstance(f: FurnitureInstance): PlacementCandidate {
  return { catalogItemId: f.catalogItemId, roomId: f.roomId, xCm: f.xCm, zCm: f.zCm, elevationCm: f.elevationCm, rotationDeg: f.rotationDeg, instanceId: f.id };
}

/** Привязка к сетке; Alt отключает её (D-10). */
export function snapCm(v: number, stepCm: number, enabled: boolean): number {
  return enabled ? Math.round(v / stepCm) * stepCm : Math.round(v * 10) / 10;
}

export const SNAP_STEP_CM = 5;
export const ROTATE_STEP_DEG = 15;
