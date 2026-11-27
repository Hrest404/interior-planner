import type { Apartment } from './types';
import { roomClearRect } from './rooms';
import { EPS_CM } from './units';

export interface Issue {
  code:
    | 'invalid-number'
    | 'missing-reference'
    | 'invalid-room'
    | 'invalid-wall'
    | 'invalid-opening'
    | 'room-overlap'
    | 'passage'
    | 'furniture-conflict';
  message: string;
  ids: string[];
}

function finitePositive(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

/**
 * Проверка целостности данных квартиры: числа, ссылки, замкнутые прямоугольные
 * комнаты, согласованная толщина сторон. Геометрические наложения комнат, проёмы
 * на стенах и мебель проверяются валидатором этапа 5 через тот же контракт.
 */
export function checkIntegrity(a: Apartment): Issue[] {
  const issues: Issue[] = [];

  if (!finitePositive(a.ceilingHeightCm)) {
    issues.push({ code: 'invalid-number', message: 'Высота потолка должна быть больше 0 см', ids: [] });
  }

  for (const [key, v] of Object.entries(a.vertices)) {
    if (key !== v.id) issues.push({ code: 'missing-reference', message: `Вершина ${key} хранится под чужим ключом`, ids: [key] });
    if (!Number.isFinite(v.xCm) || !Number.isFinite(v.zCm)) {
      issues.push({ code: 'invalid-number', message: `Вершина ${v.id}: координаты не являются числами`, ids: [v.id] });
    }
  }

  for (const [key, w] of Object.entries(a.walls)) {
    if (key !== w.id) issues.push({ code: 'missing-reference', message: `Стена ${key} хранится под чужим ключом`, ids: [key] });
    const va = a.vertices[w.a];
    const vb = a.vertices[w.b];
    if (!va || !vb) {
      issues.push({ code: 'missing-reference', message: `Стена ${w.id} ссылается на несуществующую вершину`, ids: [w.id] });
      continue;
    }
    if (!finitePositive(w.thicknessCm)) {
      issues.push({ code: 'invalid-number', message: `Стена ${w.id}: толщина должна быть больше 0 см`, ids: [w.id] });
    }
    if (Math.hypot(vb.xCm - va.xCm, vb.zCm - va.zCm) <= EPS_CM) {
      issues.push({ code: 'invalid-wall', message: `Стена ${w.id} имеет нулевую длину`, ids: [w.id] });
    }
  }

  for (const [key, room] of Object.entries(a.rooms)) {
    if (key !== room.id) issues.push({ code: 'missing-reference', message: `Комната ${key} хранится под чужим ключом`, ids: [key] });
    const missing = room.boundary.filter((ref) => !a.walls[ref.wallId]);
    if (missing.length > 0) {
      issues.push({ code: 'missing-reference', message: `Комната «${room.name}» ссылается на несуществующую стену`, ids: [room.id] });
      continue;
    }
    const clear = roomClearRect(a, room);
    if (!clear.ok) issues.push({ code: 'invalid-room', message: clear.error, ids: [room.id] });
  }

  for (const [key, o] of Object.entries(a.openings)) {
    if (key !== o.id) issues.push({ code: 'missing-reference', message: `Проём ${key} хранится под чужим ключом`, ids: [key] });
    if (!a.walls[o.wallId]) {
      issues.push({ code: 'missing-reference', message: `Проём ${o.id} ссылается на несуществующую стену`, ids: [o.id] });
    }
    const nums = [o.widthCm, o.heightCm];
    if (!nums.every(finitePositive) || !Number.isFinite(o.offsetCm)) {
      issues.push({ code: 'invalid-number', message: `Проём ${o.id}: некорректные размеры`, ids: [o.id] });
    }
    if (o.kind === 'window' && (!Number.isFinite(o.sillCm) || o.sillCm < 0)) {
      issues.push({ code: 'invalid-number', message: `Окно ${o.id}: некорректная высота подоконника`, ids: [o.id] });
    }
  }

  for (const [key, f] of Object.entries(a.furniture)) {
    if (key !== f.id) issues.push({ code: 'missing-reference', message: `Предмет ${key} хранится под чужим ключом`, ids: [key] });
    if (!a.rooms[f.roomId]) {
      issues.push({ code: 'missing-reference', message: `Предмет ${f.id} ссылается на несуществующую комнату`, ids: [f.id] });
    }
    if (![f.xCm, f.zCm, f.elevationCm, f.rotationDeg].every(Number.isFinite)) {
      issues.push({ code: 'invalid-number', message: `Предмет ${f.id}: координаты не являются числами`, ids: [f.id] });
    }
  }

  for (const key of Object.keys(a.surfaceMaterials)) {
    const [wallId, roomId] = key.split(':');
    const room = roomId ? a.rooms[roomId] : undefined;
    if (!wallId || !room || !room.boundary.some((r) => r.wallId === wallId)) {
      issues.push({ code: 'missing-reference', message: `Отделка назначена несуществующей стороне стены ${key}`, ids: [key] });
    }
  }

  for (const [roomId, floorId] of Object.entries(a.floorMaterials)) {
    if (!a.rooms[roomId]) {
      issues.push({ code: 'missing-reference', message: `Покрытие пола назначено несуществующей комнате ${roomId}`, ids: [roomId] });
    } else if (typeof floorId !== 'string' || floorId === '') {
      issues.push({ code: 'invalid-number', message: `У комнаты «${a.rooms[roomId]!.name}» некорректное покрытие пола`, ids: [roomId] });
    }
  }

  return issues;
}
