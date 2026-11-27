import type { Issue } from '../domain/integrity';
import { roomAxisPolygon, roomAxisRect, roomClearRect, roomSideOfWall, roomsOfWall } from '../domain/rooms';
import type { Apartment } from '../domain/types';
import { EPS_CM } from '../domain/units';
import { intervalsOverlap, rectsOverlap } from './polygon';

const near = (a: number, b: number) => Math.abs(a - b) <= EPS_CM;

/** Пределы SPEC §3.2. */
export const ROOM_MIN_CM = 80;
export const ROOM_MAX_CM = 1500;
export const CEILING_MIN_CM = 220;
export const CEILING_MAX_CM = 400;

/**
 * 5.1–5.2: геометрия квартиры. Предполагает пройденную проверку целостности
 * (ссылки, числа, прямоугольность), поэтому пропускает комнаты, которые её не прошли.
 */
export function checkApartmentGeometry(a: Apartment): Issue[] {
  const issues: Issue[] = [];
  const rooms = Object.values(a.rooms);
  const walls = Object.values(a.walls);
  const vertices = Object.values(a.vertices);

  // Совпадающие узлы: общий узел хранится один раз.
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const p = vertices[i]!;
      const q = vertices[j]!;
      if (near(p.xCm, q.xCm) && near(p.zCm, q.zCm)) {
        issues.push({ code: 'invalid-wall', message: `Узлы ${p.id} и ${q.id} совпадают`, ids: [p.id, q.id] });
      }
    }
  }

  // Стена, сквозь середину которой проходит чужой узел, должна быть разбита в этом узле.
  for (const w of walls) {
    const va = a.vertices[w.a];
    const vb = a.vertices[w.b];
    if (!va || !vb) continue;
    const len = Math.hypot(vb.xCm - va.xCm, vb.zCm - va.zCm);
    for (const v of vertices) {
      if (v.id === w.a || v.id === w.b) continue;
      const t = ((v.xCm - va.xCm) * (vb.xCm - va.xCm) + (v.zCm - va.zCm) * (vb.zCm - va.zCm)) / (len * len);
      if (t * len <= EPS_CM || (1 - t) * len <= EPS_CM) continue;
      const px = va.xCm + t * (vb.xCm - va.xCm);
      const pz = va.zCm + t * (vb.zCm - va.zCm);
      if (near(px, v.xCm) && near(pz, v.zCm)) {
        issues.push({ code: 'invalid-wall', message: `Стена ${w.id} не разбита в узле ${v.id}`, ids: [w.id, v.id] });
      }
    }
  }

  // Дублирующие стены: две стены на одной линии с перекрытием.
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const w1 = walls[i]!;
      const w2 = walls[j]!;
      const [a1, b1, a2, b2] = [a.vertices[w1.a], a.vertices[w1.b], a.vertices[w2.a], a.vertices[w2.b]];
      if (!a1 || !b1 || !a2 || !b2) continue;
      const horiz = near(a1.zCm, b1.zCm) && near(a2.zCm, b2.zCm) && near(a1.zCm, a2.zCm);
      const vert = near(a1.xCm, b1.xCm) && near(a2.xCm, b2.xCm) && near(a1.xCm, a2.xCm);
      const overlap = horiz
        ? intervalsOverlap(Math.min(a1.xCm, b1.xCm), Math.max(a1.xCm, b1.xCm), Math.min(a2.xCm, b2.xCm), Math.max(a2.xCm, b2.xCm))
        : vert
          ? intervalsOverlap(Math.min(a1.zCm, b1.zCm), Math.max(a1.zCm, b1.zCm), Math.min(a2.zCm, b2.zCm), Math.max(a2.zCm, b2.zCm))
          : false;
      if (overlap) {
        issues.push({ code: 'invalid-wall', message: `Стены ${w1.id} и ${w2.id} дублируют друг друга`, ids: [w1.id, w2.id] });
      }
    }
  }

  // Принадлежность стен: внешняя — одной комнате, общая — двум, с разных сторон.
  for (const w of walls) {
    const owners = roomsOfWall(a, w.id);
    if (owners.length === 0) {
      issues.push({ code: 'invalid-wall', message: `Стена ${w.id} не принадлежит ни одной комнате`, ids: [w.id] });
    } else if (owners.length > 2) {
      issues.push({ code: 'invalid-wall', message: `Стена ${w.id} входит в границу больше чем двух комнат`, ids: [w.id] });
    } else if (owners.length === 2) {
      const s1 = roomSideOfWall(a, w.id, owners[0]!.id);
      const s2 = roomSideOfWall(a, w.id, owners[1]!.id);
      if (s1 && s2 && s1 === s2) {
        issues.push({
          code: 'room-overlap',
          message: `Комнаты «${owners[0]!.name}» и «${owners[1]!.name}» лежат по одну сторону стены ${w.id}`,
          ids: [owners[0]!.id, owners[1]!.id, w.id],
        });
      }
    }
  }

  // Обход границы без возвратов назад: периметр обхода равен периметру прямоугольника.
  for (const room of rooms) {
    const poly = roomAxisPolygon(a, room);
    const rect = roomAxisRect(a, room);
    if (!poly.ok || !rect.ok) continue;
    let perimeter = 0;
    for (let i = 0; i < poly.value.length; i++) {
      const p = poly.value[i]!;
      const q = poly.value[(i + 1) % poly.value.length]!;
      perimeter += Math.hypot(q.xCm - p.xCm, q.zCm - p.zCm);
    }
    const r = rect.value;
    if (!near(perimeter, 2 * (r.x1 - r.x0 + r.z1 - r.z0))) {
      issues.push({ code: 'invalid-wall', message: `Комната «${room.name}»: граница самопересекается`, ids: [room.id] });
    }
  }

  // Пределы SPEC §3.2: стороны комнаты 80–1500 см, потолок 220–400 см.
  for (const room of rooms) {
    const c = roomClearRect(a, room);
    if (!c.ok) continue;
    const dims: [string, number][] = [['ширина', c.value.x1 - c.value.x0], ['длина', c.value.z1 - c.value.z0]];
    for (const [label, v] of dims) {
      if (v < ROOM_MIN_CM - EPS_CM) {
        issues.push({ code: 'invalid-room', message: `Комната «${room.name}»: ${label} ${Math.round(v)} см меньше ${ROOM_MIN_CM} см`, ids: [room.id] });
      } else if (v > ROOM_MAX_CM + EPS_CM) {
        issues.push({ code: 'invalid-room', message: `Комната «${room.name}»: ${label} ${Math.round(v)} см больше ${ROOM_MAX_CM} см`, ids: [room.id] });
      }
    }
  }
  if (a.ceilingHeightCm < CEILING_MIN_CM || a.ceilingHeightCm > CEILING_MAX_CM) {
    issues.push({ code: 'invalid-number', message: `Высота потолка должна быть от ${CEILING_MIN_CM} до ${CEILING_MAX_CM} см`, ids: [] });
  }

  // Наложение помещений: внутренности осевых прямоугольников не пересекаются.
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const ra = roomAxisRect(a, rooms[i]!);
      const rb = roomAxisRect(a, rooms[j]!);
      if (!ra.ok || !rb.ok) continue;
      if (rectsOverlap(ra.value, rb.value)) {
        issues.push({
          code: 'room-overlap',
          message: `Комнаты «${rooms[i]!.name}» и «${rooms[j]!.name}» накладываются`,
          ids: [rooms[i]!.id, rooms[j]!.id],
        });
      }
    }
  }

  // Чистые полы соседних комнат тоже не должны накладываться (толщины согласованы).
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const ca = roomClearRect(a, rooms[i]!);
      const cb = roomClearRect(a, rooms[j]!);
      if (ca.ok && cb.ok && rectsOverlap(ca.value, cb.value) && !issues.some((x) => x.code === 'room-overlap')) {
        issues.push({
          code: 'room-overlap',
          message: `Полы комнат «${rooms[i]!.name}» и «${rooms[j]!.name}» накладываются`,
          ids: [rooms[i]!.id, rooms[j]!.id],
        });
      }
    }
  }

  // Первыми — причины, понятные пользователю (размеры и наложение комнат), затем служебные.
  const priority: Record<string, number> = { 'invalid-room': 0, 'room-overlap': 1, 'invalid-number': 2, 'invalid-wall': 3 };
  return issues.toSorted((x, y) => (priority[x.code] ?? 9) - (priority[y.code] ?? 9));
}
