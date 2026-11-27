import { describe, expect, it } from 'vitest';
import { catalogById } from '../catalog/catalog';
import { addFurniture, removeFurniture } from '../commands/furniture';
import { createHistory, execute, redo, undo } from '../commands/history';
import { roomClearRect, totalClearAreaCm2 } from '../domain/rooms';
import type { FloorDefinition, FurnitureInstance } from '../domain/types';
import { cm2ToM2, parseCmInput } from '../domain/units';
import { validatePlacement } from '../geometry/placement';
import { createApartmentValidator } from '../geometry/validateApartment';
import { buildObstacles, doorLeaves, JUMP_SPEED_CM_S, moveWithCollisions, nearestDoor, stepJump, type DoorLeaf } from '../geometry/walk';
import { outsideColliders, outsideLayout } from '../scene3d/outsideLayout';
import { LAYOUT_SCALE } from '../layouts/builder';
import { parseAreaInput, rankTemplates } from '../layouts/ranking';
import { fitScale, instantiateTemplate, MAX_SCALE, TEMPLATES, templateAtScale } from '../layouts/templates';
import { floorUv } from '../scene3d/floorTextures';
import { formatHour, normalizeHour, timeState } from '../scene3d/timeOfDay';

const lookup = (id: string) => catalogById[id];

describe('время суток (20.1)', () => {
  it('приводит час к диапазону и форматирует', () => {
    expect(normalizeHour(-5)).toBe(0);
    expect(normalizeHour(30)).toBe(24);
    expect(normalizeHour(Number.NaN)).toBe(12);
    expect(formatHour(13.25)).toBe('13:15');
    expect(formatHour(24)).toBe('00:00');
  });
  it('днём солнце светит, ночью светит луна', () => {
    const day = timeState(13);
    const night = timeState(23);
    expect(day.sunIntensity).toBeGreaterThan(1);
    expect(day.starsOpacity).toBeLessThan(0.1);
    expect(night.sunIntensity).toBe(0);
    expect(night.moonIntensity).toBeGreaterThan(0.1);
    expect(night.starsOpacity).toBeGreaterThan(0.9);
  });
  it('направления единичные, солнце в полдень выше, чем на закате', () => {
    for (const h of [0, 6, 12, 18, 24]) {
      const s = timeState(h);
      expect(Math.hypot(...s.sunDir)).toBeCloseTo(1, 5);
      expect(Math.hypot(...s.moonDir)).toBeCloseTo(1, 5);
    }
    expect(timeState(12).sunElevation).toBeGreaterThan(timeState(18).sunElevation);
  });
  it('меняется плавно: соседние четверти часа не дают скачков', () => {
    for (let h = 0; h < 24; h += 0.25) {
      const a = timeState(h);
      const b = timeState(h + 0.25);
      expect(Math.abs(a.sunIntensity - b.sunIntensity)).toBeLessThan(0.9);
      expect(Math.abs(a.ambientIntensity - b.ambientIntensity)).toBeLessThan(0.5);
    }
  });
});

describe('ввод чисел', () => {
  it('сантиметры: запятая, округление, отказ от ≤0 и мусора', () => {
    expect(parseCmInput('120,4')).toEqual({ ok: true, value: 120 });
    expect(parseCmInput('0').ok).toBe(false);
    expect(parseCmInput('-3').ok).toBe(false);
    expect(parseCmInput('abc').ok).toBe(false);
    expect(parseCmInput('500', { min: 10, max: 400 }).ok).toBe(false);
  });
  it('площадь квартиры: границы и формат', () => {
    expect(parseAreaInput('45,5')).toEqual({ ok: true, value: 45.5 });
    expect(parseAreaInput('').ok).toBe(false);
    expect(parseAreaInput('10').ok).toBe(false);
    expect(parseAreaInput('301').ok).toBe(false);
    expect(parseAreaInput('5e2').ok).toBe(false);
  });
});

describe('схемы квартир и подбор по площади', () => {
  it('девять схем: по три на 1, 2, 3 комнаты', () => {
    expect(TEMPLATES).toHaveLength(9);
    for (const n of [1, 2, 3]) expect(TEMPLATES.filter((t) => t.livingRooms === n)).toHaveLength(3);
  });
  it('подбор сортирует по близости площади', () => {
    const d = rankTemplates(2, 70).map((x) => Math.abs(x.deltaM2));
    expect(d).toEqual(d.toSorted((a, b) => a - b));
  });
  it('масштаб подгоняет площадь помещений под введённую (в пределах 1 %)', () => {
    for (const t of TEMPLATES) {
      for (const target of [70, 100, 150]) {
        const scale = fitScale(t.id, target);
        if (scale === LAYOUT_SCALE) continue; // схема уже больше введённой площади
        const scaled = templateAtScale(t.id, scale);
        expect(scaled).not.toBeNull();
        const m2 = cm2ToM2(scaled!.clearAreaCm2);
        expect(Math.abs(m2 - target) / target).toBeLessThan(0.01);
      }
    }
  });
  it('меньше базового масштаба и больше предела схема не бывает', () => {
    expect(fitScale('2b', 15)).toBe(LAYOUT_SCALE);
    expect(fitScale('2b', 300)).toBeLessThanOrEqual(MAX_SCALE);
  });
  it('комнаты растут пропорционально', () => {
    const a = templateAtScale('2b', 1.1)!;
    const b = templateAtScale('2b', 1.6)!;
    for (let i = 0; i < a.composition.length; i++) {
      expect(b.composition[i]!.areaCm2 / a.composition[i]!.areaCm2).toBeGreaterThan(1.5);
    }
  });
  it('ванна помещается в каждую ванную и совмещённый санузел', () => {
    const tub = catalogById.bathtub!;
    const need = [tub.widthCm, tub.depthCm].toSorted((x, y) => y - x);
    for (const t of TEMPLATES) {
      for (const scale of [LAYOUT_SCALE, fitScale(t.id, 70), fitScale(t.id, 120)]) {
        const apt = instantiateTemplate(t.id, scale)!;
        const baths = Object.values(apt.rooms).filter((r) => r.type === 'bathroom' || r.type === 'combined-bathroom');
        for (const room of baths) {
          const c = roomClearRect(apt, room);
          if (!c.ok) throw new Error(c.error);
          const sides = [c.value.x1 - c.value.x0, c.value.z1 - c.value.z0].toSorted((x, y) => y - x);
          expect(sides[0]!, `${t.id} ${room.id} @${scale}`).toBeGreaterThanOrEqual(need[0]!);
          expect(sides[1]!, `${t.id} ${room.id} @${scale}`).toBeGreaterThanOrEqual(need[1]!);
        }
      }
    }
  });
  it('ванну можно расставить в каждой ванной и санузле (проверка положения, двери учтены)', () => {
    for (const t of TEMPLATES) {
      for (const scale of [LAYOUT_SCALE, fitScale(t.id, 70), fitScale(t.id, 120)]) {
        const apt = instantiateTemplate(t.id, scale)!;
        const baths = Object.values(apt.rooms).filter((r) => r.type === 'bathroom' || r.type === 'combined-bathroom');
        for (const room of baths) {
          const c = roomClearRect(apt, room);
          if (!c.ok) throw new Error(c.error);
          let found = false;
          for (const rot of [0, 90, 180, 270]) {
            for (let x = c.value.x0; x <= c.value.x1 && !found; x += 5) {
              for (let z = c.value.z0; z <= c.value.z1 && !found; z += 5) {
                found = validatePlacement(apt, lookup, { catalogItemId: 'bathtub', roomId: room.id, xCm: x, zCm: z, elevationCm: 0, rotationDeg: rot, instanceId: null }).valid;
              }
            }
          }
          expect(found, `${t.id} ${room.id} @${scale}`).toBe(true);
        }
      }
    }
  });
  it('площадь помещений каждой схемы положительна', () => {
    for (const t of TEMPLATES) expect(totalClearAreaCm2(instantiateTemplate(t.id)!)).toBeGreaterThan(0);
  });
});

function sofaIn(roomId: string, x: number, z: number, id = 'f1'): FurnitureInstance {
  return { id, catalogItemId: 'sofa-large', assetVersion: 1, roomId, xCm: x, zCm: z, elevationCm: 0, rotationDeg: 0, variantId: null };
}
const cand = (instanceId: string | null, roomId: string, x: number, z: number) =>
  ({ catalogItemId: 'sofa-large', roomId, xCm: x, zCm: z, elevationCm: 0, rotationDeg: 0, instanceId });

describe('проверка размещения', () => {
  const apt = instantiateTemplate('2b')!;
  it('диван в центре гостиной допустим, за стеной — нет', () => {
    expect(validatePlacement(apt, lookup, cand(null, 'living', 250, 250)).valid).toBe(true);
    const out = validatePlacement(apt, lookup, cand(null, 'living', -300, 250));
    expect(out.valid).toBe(false);
    expect(out.code).toBe('outside-room');
  });
  it('пересечение с другим предметом отклоняется и называет конфликт', () => {
    const withSofa = { ...apt, furniture: { f1: sofaIn('living', 250, 250) } };
    const r = validatePlacement(withSofa, lookup, cand(null, 'living', 270, 250));
    expect(r.valid).toBe(false);
    expect(r.code).toBe('intersection');
    expect(r.conflictIds).toContain('f1');
    expect(validatePlacement(withSofa, lookup, cand('f1', 'living', 270, 250)).valid).toBe(true);
  });
});

describe('история команд', () => {
  const validate = createApartmentValidator(lookup);
  const start = createHistory(instantiateTemplate('2b')!);
  it('добавление, отмена и повтор — по одному шагу', () => {
    const r = execute(start, addFurniture(sofaIn('living', 250, 250)), validate);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.history.present.furniture)).toEqual(['f1']);
    expect(r.history.past).toHaveLength(1);
    const u = undo(r.history);
    expect(Object.keys(u.present.furniture)).toHaveLength(0);
    expect(Object.keys(redo(u).present.furniture)).toEqual(['f1']);
  });
  it('недопустимая команда не меняет историю', () => {
    const r = execute(start, addFurniture(sofaIn('living', -300, 250)), validate);
    expect(r.ok).toBe(false);
    expect(r.history).toBe(start);
  });
  it('удаление несуществующего предмета отклоняется', () => {
    expect(execute(start, removeFurniture('nope'), validate).ok).toBe(false);
  });
});

describe('прогулка: столкновения', () => {
  const apt = instantiateTemplate('2b')!;
  it('игрок не проходит сквозь внешнюю стену', () => {
    const o = buildObstacles(apt, lookup);
    let p = { x: 100, z: 60 };
    for (let i = 0; i < 40; i++) p = moveWithCollisions(o, p, 0, -10);
    expect(p.z).toBeGreaterThan(0);
  });
  it('свободное движение не искажается', () => {
    const p = moveWithCollisions(buildObstacles(apt, lookup), { x: 250, z: 250 }, 20, 0);
    expect(p.x).toBeCloseTo(270, 3);
    expect(p.z).toBeCloseTo(250, 3);
  });
  it('мебель блокирует проход', () => {
    const o = buildObstacles({ ...apt, furniture: { f1: sofaIn('living', 250, 250) } }, lookup);
    const p = moveWithCollisions(o, { x: 250, z: 120 }, 0, 130);
    expect(p.z).toBeLessThan(250);
  });

  /** Идти через дверь поперёк стены: от 60 см перед проёмом до 80 см за ним; результат — смещение за осью стены. */
  const throughDoor = (leaf: DoorLeaf, open: ReadonlySet<string>) => {
    const o = buildObstacles(apt, lookup, open);
    const [nx, nz] = leaf.openDir;
    let p = { x: leaf.center[0] - nx * 60, z: leaf.center[1] - nz * 60 };
    for (let i = 0; i < 14; i++) p = moveWithCollisions(o, p, nx * 10, nz * 10);
    return (p.x - leaf.center[0]) * nx + (p.z - leaf.center[1]) * nz;
  };

  it('у каждой двери есть створка; петля на краю проёма, створка открывается поперёк стены', () => {
    const leaves = doorLeaves(apt);
    expect(leaves.map((l) => l.id).toSorted()).toEqual(Object.values(apt.openings).filter((o) => o.kind === 'door').map((o) => o.id).toSorted());
    for (const l of leaves) {
      expect(Math.hypot(l.center[0] - l.hinge[0], l.center[1] - l.hinge[1])).toBeCloseTo(l.widthCm / 2, 5);
      expect(l.closedDir[0] * l.openDir[0] + l.closedDir[1] * l.openDir[1]).toBeCloseTo(0, 5);
    }
  });
  it('закрытая дверь не пропускает, открытая — пропускает', () => {
    for (const leaf of doorLeaves(apt)) {
      expect(throughDoor(leaf, new Set()), `${leaf.id} закрыта`).toBeLessThan(0);
      expect(throughDoor(leaf, new Set([leaf.id])), `${leaf.id} открыта`).toBeGreaterThan(40);
    }
  });
  it('через открытую входную дверь игрок выходит из квартиры на улицу', () => {
    const entrance = doorLeaves(apt).find((l) => l.entrance)!;
    expect(entrance).toBeDefined();
    const o = buildObstacles(apt, lookup, new Set(['entrance']));
    const [nx, nz] = entrance.openDir;
    let p = { x: entrance.center[0] - nx * 60, z: entrance.center[1] - nz * 60 };
    for (let i = 0; i < 40; i++) p = moveWithCollisions(o, p, nx * 10, nz * 10);
    const insideAny = Object.values(apt.rooms).some((r) => {
      const c = roomClearRect(apt, r);
      return c.ok && p.x > c.value.x0 && p.x < c.value.x1 && p.z > c.value.z0 && p.z < c.value.z1;
    });
    expect(insideAny).toBe(false);
  });
  it('ближайшая дверь — в пределах досягаемости', () => {
    const leaves = doorLeaves(apt);
    const l = leaves[0]!;
    expect(nearestDoor(leaves, l.center[0] + 30, l.center[1])?.id).toBe(l.id);
    expect(nearestDoor(leaves, -5000, -5000)).toBeNull();
  });
  it('прыжок поднимает и возвращает на пол', () => {
    let s = { heightCm: 0, speedCmS: JUMP_SPEED_CM_S };
    let peak = 0;
    let t = 0;
    while (t < 3 && (t === 0 || s.heightCm > 0)) {
      s = stepJump(s.heightCm, s.speedCmS, 1 / 60);
      peak = Math.max(peak, s.heightCm);
      t += 1 / 60;
    }
    expect(peak).toBeGreaterThan(50);
    expect(peak).toBeLessThan(80);
    expect(s).toEqual({ heightCm: 0, speedCmS: 0 });
    expect(t).toBeLessThan(1);
  });
  it('Ташкент за окном: дома, мечеть, деревья и дорога стоят за пределами квартиры любой величины', () => {
    for (const radius of [6, 12, 25]) {
      const layout = outsideLayout(radius);
      for (const b of layout.buildings) expect(Math.hypot(b.x, b.z) - Math.hypot(b.w, b.d) / 2).toBeGreaterThan(layout.road.outer);
      for (const tr of layout.trees) expect(Math.hypot(tr.x, tr.z) - tr.r).toBeGreaterThan(radius);
      expect(layout.road.inner).toBeGreaterThan(radius);
      expect(layout.groundRadius).toBeGreaterThan(Math.max(...layout.buildings.map((b) => Math.hypot(b.x, b.z) + Math.hypot(b.w, b.d) / 2)));
      expect(outsideColliders(layout, [0, 0])).toHaveLength(layout.buildings.length + layout.trees.length);
    }
  });
  it('в Ташкенте есть панельные дома в 5 и 9 этажей, одна мечеть, телебашня и горы на северо-востоке', () => {
    const layout = outsideLayout(8);
    const panels = layout.buildings.filter((b) => b.kind === 'panel');
    expect(panels.length).toBeGreaterThan(10);
    expect(new Set(panels.map((b) => b.floors))).toEqual(new Set([5, 9, 12, 16]));
    expect(layout.buildings.filter((b) => b.kind === 'mosque')).toHaveLength(1);
    expect(layout.trees.some((t) => t.kind === 'chinar') && layout.trees.some((t) => t.kind === 'poplar')).toBe(true);
    expect(layout.tower.h).toBeGreaterThan(Math.max(...panels.map((b) => b.h)));
    // Горы — к северу (−Z): видны над домами, но не перекрывают юг.
    for (const m of layout.mountains) expect(m.z).toBeLessThan(0);
    // Здания не пересекаются: расстояние между центрами больше суммы половин длины.
    for (let i = 0; i < layout.buildings.length; i++) {
      for (let j = i + 1; j < layout.buildings.length; j++) {
        const a = layout.buildings[i]!;
        const c = layout.buildings[j]!;
        expect(Math.hypot(a.x - c.x, a.z - c.z), `${i}–${j}`).toBeGreaterThan(Math.min(a.w, a.d) / 2 + Math.min(c.w, c.d) / 2);
      }
    }
  });
});

describe('пол: масштаб текстуры', () => {
  it('координаты текстуры физические', () => {
    const def: FloorDefinition = { id: 'x', kind: 'laminate', name: 'x', color: '#ffffff', repeatWidthCm: 50, repeatHeightCm: 25, roughness: 0.5 };
    expect(floorUv(def, 500, 250)).toEqual({ uMax: 10, vMax: 10 });
  });
});
