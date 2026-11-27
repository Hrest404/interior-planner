import { roomSideOfWall, roomsOfWall, type Side } from '../domain/rooms';
import {
  SCHEMA_VERSION,
  type Apartment,
  type BoundaryRef,
  type Id,
  type Opening,
  type Room,
  type RoomType,
  type Vertex,
  type Wall,
} from '../domain/types';
import { clearIntervalOnWall } from '../geometry/openings';

/**
 * Построитель стартовых схем из прямоугольников комнат по осям стен (D-01, D-02).
 * Комнаты должны покрывать прямоугольник без зазоров: тогда каждая сторона комнаты
 * целиком внешняя (30 см) или целиком внутренняя (10 см). Общие узлы и стены не дублируются,
 * стены разбиваются во всех узлах (Т-стыки).
 */

export const EXTERIOR_WALL_CM = 30;
export const INTERIOR_WALL_CM = 10;
export const CEILING_CM = 270;
export const DOOR = { interior: 80, bathroom: 70, entrance: 90, height: 210 } as const;
export const WINDOW = { width: 150, height: 150, sill: 85 } as const;
/** Увеличение схем по D-15: оси комнат ×1,1 (площадь около +21 %). */
export const LAYOUT_SCALE = 1.1;

export interface RoomSpec {
  id: Id;
  type: RoomType;
  name: string;
  /** Осевой прямоугольник в базовом масштабе, см. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface LayoutSpec {
  id: Id;
  code: string;
  livingRooms: 1 | 2 | 3;
  kitchen: 'separate' | 'combined';
  bathroom: 'combined' | 'separate';
  rooms: RoomSpec[];
  /** Межкомнатные двери: из `from` в `to`, створка открывается в `to`. */
  doors: { from: Id; to: Id }[];
  /** Входная дверь в стене прихожей на стороне `side`. */
  entrance: { room: Id; side: Side };
  windows: { room: Id; side: Side }[];
}

const BATHROOM_TYPES: RoomType[] = ['bathroom', 'toilet', 'combined-bathroom'];

export function buildLayout(spec: LayoutSpec, scale = LAYOUT_SCALE): Apartment {
  const s = (v: number) => Math.round(v * scale);
  const vertices = new Map<string, Vertex>();
  const vertexAt = (x: number, z: number): Vertex => {
    const key = `${x},${z}`;
    let v = vertices.get(key);
    if (!v) {
      v = { id: `v${vertices.size + 1}`, xCm: x, zCm: z };
      vertices.set(key, v);
    }
    return v;
  };
  const rects = spec.rooms.map((r) => ({ ...r, x0: s(r.x0), x1: s(r.x1), z0: s(r.z0), z1: s(r.z1) }));
  for (const r of rects) {
    vertexAt(r.x0, r.z0); vertexAt(r.x1, r.z0); vertexAt(r.x1, r.z1); vertexAt(r.x0, r.z1);
  }
  const all = [...vertices.values()];
  const walls = new Map<string, Wall>();
  const rooms: Record<Id, Room> = {};

  for (const r of rects) {
    const corners: [number, number][] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
    const boundary: BoundaryRef[] = [];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i]!;
      const [bx, bz] = corners[(i + 1) % 4]!;
      const horizontal = az === bz;
      const onSide = all
        .filter((v) => (horizontal
          ? v.zCm === az && v.xCm >= Math.min(ax, bx) && v.xCm <= Math.max(ax, bx)
          : v.xCm === ax && v.zCm >= Math.min(az, bz) && v.zCm <= Math.max(az, bz)))
        .toSorted((p, q) => (horizontal ? (p.xCm - q.xCm) * Math.sign(bx - ax) : (p.zCm - q.zCm) * Math.sign(bz - az)));
      for (let k = 0; k + 1 < onSide.length; k++) {
        const p = onSide[k]!;
        const q = onSide[k + 1]!;
        const key = [p.id, q.id].toSorted().join('|');
        let w = walls.get(key);
        if (!w) {
          w = { id: `w${walls.size + 1}`, a: p.id, b: q.id, thicknessCm: EXTERIOR_WALL_CM };
          walls.set(key, w);
        }
        boundary.push({ wallId: w.id, reversed: w.a !== p.id });
      }
    }
    rooms[r.id] = { id: r.id, type: r.type, name: r.name, boundary };
  }

  const apartment: Apartment = {
    id: `layout-${spec.id}`,
    schemaVersion: SCHEMA_VERSION,
    ceilingHeightCm: CEILING_CM,
    vertices: Object.fromEntries(all.map((v) => [v.id, v])),
    walls: Object.fromEntries([...walls.values()].map((w) => [w.id, w])),
    rooms,
    openings: {},
    furniture: {},
    surfaceMaterials: {},
    floorMaterials: {},
  };
  for (const w of Object.values(apartment.walls)) {
    if (roomsOfWall(apartment, w.id).length === 2) w.thicknessCm = INTERIOR_WALL_CM;
  }

  const openings: Record<Id, Opening> = {};
  for (const d of spec.doors) {
    const placed = placeOnShared(apartment, d.from, d.to, isBath(spec, d.to) ? DOOR.bathroom : DOOR.interior);
    if (!placed) throw new Error(`Схема ${spec.code}: нет места для двери ${d.from} → ${d.to}`);
    const id = `door-${d.from}-${d.to}`;
    // Створка открывается в комнату `to`.
    const side = sideOfRoom(apartment, placed.wallId, d.to);
    openings[id] = { id, kind: 'door', wallId: placed.wallId, offsetCm: placed.offsetCm, widthCm: placed.widthCm, heightCm: DOOR.height, hinge: 'start', swing: side };
  }
  const ent = placeOnExterior(apartment, rects, spec.entrance.room, spec.entrance.side, DOOR.entrance);
  if (!ent) throw new Error(`Схема ${spec.code}: нет места для входной двери`);
  // Входная дверь открывается наружу.
  const inside = sideOfRoom(apartment, ent.wallId, spec.entrance.room);
  openings.entrance = { id: 'entrance', kind: 'door', wallId: ent.wallId, offsetCm: ent.offsetCm, widthCm: ent.widthCm, heightCm: DOOR.height, hinge: 'start', swing: inside === 'left' ? 'right' : 'left' };
  for (const w of spec.windows) {
    const placed = placeOnExterior(apartment, rects, w.room, w.side, WINDOW.width, true);
    if (!placed) throw new Error(`Схема ${spec.code}: нет места для окна в ${w.room}`);
    const id = `window-${w.room}-${w.side}`;
    openings[id] = { id, kind: 'window', wallId: placed.wallId, offsetCm: placed.offsetCm, widthCm: placed.widthCm, heightCm: WINDOW.height, sillCm: WINDOW.sill };
  }
  apartment.openings = openings;
  return apartment;
}

function isBath(spec: LayoutSpec, roomId: Id): boolean {
  return BATHROOM_TYPES.includes(spec.rooms.find((r) => r.id === roomId)?.type ?? 'living');
}

function sideOfRoom(a: Apartment, wallId: Id, roomId: Id): 'left' | 'right' {
  const side = roomSideOfWall(a, wallId, roomId);
  if (!side) throw new Error(`Комната ${roomId} не примыкает к стене ${wallId}`);
  return side;
}

/** Самый длинный общий участок двух комнат; проём по центру пересечения чистых интервалов. */
function placeOnShared(a: Apartment, from: Id, to: Id, width: number) {
  let best: { wallId: Id; lo: number; hi: number } | null = null;
  for (const w of Object.values(a.walls)) {
    const owners = roomsOfWall(a, w.id).map((r) => r.id);
    if (!owners.includes(from) || !owners.includes(to)) continue;
    const i1 = clearIntervalOnWall(a, w.id, from);
    const i2 = clearIntervalOnWall(a, w.id, to);
    if (!i1 || !i2) continue;
    const lo = Math.max(i1[0], i2[0]);
    const hi = Math.min(i1[1], i2[1]);
    if (!best || hi - lo > best.hi - best.lo) best = { wallId: w.id, lo, hi };
  }
  if (!best || best.hi - best.lo < width) return null;
  return { wallId: best.wallId, offsetCm: Math.round((best.lo + best.hi - width) / 2), widthCm: width };
}

/** Проём во внешней стене комнаты на стороне `side`: по центру самого длинного участка. */
function placeOnExterior(a: Apartment, rects: RoomSpec[], roomId: Id, side: Side, width: number, shrink = false) {
  const r = rects.find((x) => x.id === roomId)!;
  const line = r[side];
  const horizontal = side === 'z0' || side === 'z1';
  let best: { wallId: Id; lo: number; hi: number } | null = null;
  for (const ref of a.rooms[roomId]!.boundary) {
    const w = a.walls[ref.wallId]!;
    if (roomsOfWall(a, w.id).length !== 1) continue;
    const va = a.vertices[w.a]!;
    const vb = a.vertices[w.b]!;
    const onLine = horizontal ? va.zCm === line && vb.zCm === line : va.xCm === line && vb.xCm === line;
    if (!onLine) continue;
    const iv = clearIntervalOnWall(a, w.id, roomId);
    if (iv && (!best || iv[1] - iv[0] > best.hi - best.lo)) best = { wallId: w.id, lo: iv[0], hi: iv[1] };
  }
  if (!best) return null;
  const len = best.hi - best.lo;
  const w = shrink ? Math.min(width, Math.floor((len - 60) / 10) * 10) : width;
  if (w < 60 || w > len) return null;
  return { wallId: best.wallId, offsetCm: Math.round((best.lo + best.hi - w) / 2), widthCm: w };
}
