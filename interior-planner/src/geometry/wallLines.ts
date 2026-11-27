import { roomAxisRect, roomsOfWall } from '../domain/rooms';
import type { Apartment, Id, Room } from '../domain/types';
import { EPS_CM } from '../domain/units';

/**
 * Линия стены по D-03: непрерывная прямая из соосных стен, проходящая через выбранную.
 * Сдвигается целиком, чтобы все комнаты оставались прямоугольными; противоположные
 * стены комнат остаются на месте.
 */
export interface WallLine {
  orientation: 'horizontal' | 'vertical';
  /** Координата оси линии: z для горизонтальной, x для вертикальной. */
  coordCm: number;
  wallIds: Id[];
  vertexIds: Id[];
  /** Комнаты со стороны меньших координат (их размер растёт при сдвиге в плюс). */
  before: Room[];
  /** Комнаты со стороны больших координат (их размер уменьшается при сдвиге в плюс). */
  after: Room[];
  /** Все стены линии внешние: сдвиг меняет внешний контур и общую площадь. */
  exterior: boolean;
}

const near = (a: number, b: number) => Math.abs(a - b) <= EPS_CM;

export function wallLine(a: Apartment, wallId: Id): WallLine | null {
  const w = a.walls[wallId];
  const va = w && a.vertices[w.a];
  const vb = w && a.vertices[w.b];
  if (!w || !va || !vb) return null;
  const horizontal = near(va.zCm, vb.zCm);
  const vertical = near(va.xCm, vb.xCm);
  if (!horizontal && !vertical) return null;
  const coord = horizontal ? va.zCm : va.xCm;
  const along = (id: Id) => (horizontal ? a.vertices[id]!.xCm : a.vertices[id]!.zCm);
  const onLine = (id: Id) => {
    const v = a.vertices[id];
    return !!v && near(horizontal ? v.zCm : v.xCm, coord);
  };

  // Соосные стены на той же прямой; затем — непрерывная цепочка через выбранную.
  const collinear = Object.values(a.walls).filter((x) => onLine(x.a) && onLine(x.b) && !near(along(x.a), along(x.b)));
  const chain = new Set<Id>([w.id]);
  let lo = Math.min(along(w.a), along(w.b));
  let hi = Math.max(along(w.a), along(w.b));
  for (let grown = true; grown; ) {
    grown = false;
    for (const x of collinear) {
      if (chain.has(x.id)) continue;
      const x0 = Math.min(along(x.a), along(x.b));
      const x1 = Math.max(along(x.a), along(x.b));
      if (near(x0, hi) || near(x1, lo)) {
        chain.add(x.id);
        lo = Math.min(lo, x0);
        hi = Math.max(hi, x1);
        grown = true;
      }
    }
  }
  const wallIds = [...chain];
  const vertexIds = [...new Set(wallIds.flatMap((id) => [a.walls[id]!.a, a.walls[id]!.b]))];

  const rooms = new Map<Id, Room>();
  for (const id of wallIds) for (const r of roomsOfWall(a, id)) rooms.set(r.id, r);
  const before: Room[] = [];
  const after: Room[] = [];
  for (const r of rooms.values()) {
    const rect = roomAxisRect(a, r);
    if (!rect.ok) continue;
    const far = horizontal ? rect.value.z1 : rect.value.x1;
    (near(far, coord) ? before : after).push(r);
  }
  const exterior = wallIds.every((id) => roomsOfWall(a, id).length === 1);
  return { orientation: horizontal ? 'horizontal' : 'vertical', coordCm: coord, wallIds, vertexIds, before, after, exterior };
}

/** Размер комнаты поперёк линии (по оси сдвига), по чистому прямоугольнику. */
export function dimensionAcross(line: WallLine): 'depth' | 'width' {
  return line.orientation === 'horizontal' ? 'depth' : 'width';
}
