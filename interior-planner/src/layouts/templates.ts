import { rectArea, roomClearRect, outerContourAreaCm2, totalClearAreaCm2 } from '../domain/rooms';
import type { Apartment, LayoutTemplate } from '../domain/types';
import { buildLayout, LAYOUT_SCALE, type LayoutSpec, type RoomSpec } from './builder';

/**
 * Девять утверждённых стартовых схем (SPEC §3.1, D-02): по три на 1/2/3 жилые комнаты,
 * без мебели. Координаты — оси стен в базовом масштабе, см; построитель увеличивает их
 * в 1,1 раза (D-15). Площади считаются из геометрии, а не задаются вручную.
 */

const room = (id: string, type: RoomSpec['type'], name: string, x0: number, x1: number, z0: number, z1: number): RoomSpec =>
  ({ id, type, name, x0, x1, z0, z1 });

export const LAYOUT_SPECS: LayoutSpec[] = [
  {
    id: '1a', code: '1А', livingRooms: 1, kitchen: 'combined', bathroom: 'combined',
    rooms: [
      room('kitchen-living', 'kitchen-living', 'Кухня-гостиная', 0, 560, 0, 430),
      room('hall', 'hallway', 'Прихожая', 0, 340, 430, 650),
      room('bath', 'combined-bathroom', 'Санузел', 340, 560, 430, 650),
    ],
    doors: [{ from: 'hall', to: 'kitchen-living' }, { from: 'hall', to: 'bath' }],
    entrance: { room: 'hall', side: 'z1' },
    windows: [{ room: 'kitchen-living', side: 'z0' }, { room: 'kitchen-living', side: 'x1' }],
  },
  {
    id: '1b', code: '1Б', livingRooms: 1, kitchen: 'separate', bathroom: 'combined',
    rooms: [
      room('living', 'living', 'Комната', 0, 400, 0, 420),
      room('kitchen', 'kitchen', 'Кухня', 400, 700, 0, 420),
      room('hall', 'hallway', 'Прихожая', 0, 520, 420, 620),
      room('bath', 'combined-bathroom', 'Санузел', 520, 700, 420, 620),
    ],
    doors: [{ from: 'hall', to: 'living' }, { from: 'hall', to: 'kitchen' }, { from: 'hall', to: 'bath' }],
    entrance: { room: 'hall', side: 'z1' },
    windows: [{ room: 'living', side: 'z0' }, { room: 'kitchen', side: 'z0' }],
  },
  {
    id: '1c', code: '1В', livingRooms: 1, kitchen: 'separate', bathroom: 'separate',
    rooms: [
      room('living', 'living', 'Комната', 0, 400, 0, 420),
      room('kitchen', 'kitchen', 'Кухня', 400, 700, 0, 420),
      room('toilet', 'toilet', 'Туалет', 0, 100, 420, 640),
      room('hall', 'hallway', 'Прихожая', 100, 520, 420, 640),
      room('bath', 'bathroom', 'Ванная', 520, 700, 420, 640),
    ],
    doors: [{ from: 'hall', to: 'living' }, { from: 'hall', to: 'kitchen' }, { from: 'hall', to: 'toilet' }, { from: 'hall', to: 'bath' }],
    entrance: { room: 'hall', side: 'z1' },
    windows: [{ room: 'living', side: 'z0' }, { room: 'kitchen', side: 'z0' }],
  },
  {
    id: '2a', code: '2А', livingRooms: 2, kitchen: 'combined', bathroom: 'combined',
    rooms: [
      room('kitchen-living', 'kitchen-living', 'Кухня-гостиная', 0, 520, 0, 450),
      room('bedroom', 'bedroom', 'Спальня', 520, 850, 0, 450),
      room('hall', 'hallway', 'Прихожая', 0, 620, 450, 650),
      room('bath', 'combined-bathroom', 'Санузел', 620, 850, 450, 650),
    ],
    doors: [{ from: 'hall', to: 'kitchen-living' }, { from: 'hall', to: 'bedroom' }, { from: 'hall', to: 'bath' }],
    entrance: { room: 'hall', side: 'z1' },
    windows: [{ room: 'kitchen-living', side: 'z0' }, { room: 'kitchen-living', side: 'x0' }, { room: 'bedroom', side: 'z0' }],
  },
  {
    id: '2b', code: '2Б', livingRooms: 2, kitchen: 'separate', bathroom: 'combined',
    rooms: [
      room('living', 'living', 'Гостиная', 0, 450, 0, 450),
      room('bedroom', 'bedroom', 'Спальня', 450, 850, 0, 450),
      room('kitchen', 'kitchen', 'Кухня', 0, 300, 450, 750),
      room('hall', 'hallway', 'Прихожая', 300, 640, 450, 750),
      room('bath', 'combined-bathroom', 'Санузел', 640, 850, 450, 750),
    ],
    doors: [{ from: 'hall', to: 'living' }, { from: 'hall', to: 'bedroom' }, { from: 'hall', to: 'kitchen' }, { from: 'hall', to: 'bath' }],
    entrance: { room: 'hall', side: 'z1' },
    windows: [{ room: 'living', side: 'z0' }, { room: 'bedroom', side: 'z0' }, { room: 'kitchen', side: 'x0' }],
  },
  {
    id: '2c', code: '2В', livingRooms: 2, kitchen: 'separate', bathroom: 'separate',
    rooms: [
      room('living', 'living', 'Гостиная', 0, 450, 0, 450),
      room('bedroom', 'bedroom', 'Спальня', 450, 850, 0, 450),
      room('kitchen', 'kitchen', 'Кухня', 0, 300, 450, 750),
      room('hall', 'hallway', 'Прихожая', 300, 660, 450, 750),
      room('bath', 'bathroom', 'Ванная', 660, 850, 450, 620),
      room('toilet', 'toilet', 'Туалет', 660, 850, 620, 750),
    ],
    doors: [
      { from: 'hall', to: 'living' }, { from: 'hall', to: 'bedroom' }, { from: 'hall', to: 'kitchen' },
      { from: 'hall', to: 'bath' }, { from: 'hall', to: 'toilet' },
    ],
    entrance: { room: 'hall', side: 'z1' },
    windows: [{ room: 'living', side: 'z0' }, { room: 'bedroom', side: 'z0' }, { room: 'kitchen', side: 'x0' }],
  },
  {
    id: '3a', code: '3А', livingRooms: 3, kitchen: 'combined', bathroom: 'combined',
    rooms: [
      room('kitchen-living', 'kitchen-living', 'Кухня-гостиная', 0, 520, 0, 430),
      room('bedroom', 'bedroom', 'Спальня', 520, 860, 0, 430),
      room('bedroom2', 'bedroom', 'Спальня 2', 860, 1180, 0, 430),
      room('bath', 'combined-bathroom', 'Санузел', 0, 220, 430, 640),
      room('hall', 'hallway', 'Прихожая', 220, 1180, 430, 640),
    ],
    doors: [
      { from: 'hall', to: 'kitchen-living' }, { from: 'hall', to: 'bedroom' }, { from: 'hall', to: 'bedroom2' }, { from: 'hall', to: 'bath' },
    ],
    entrance: { room: 'hall', side: 'z1' },
    windows: [
      { room: 'kitchen-living', side: 'z0' }, { room: 'kitchen-living', side: 'x0' },
      { room: 'bedroom', side: 'z0' }, { room: 'bedroom2', side: 'z0' },
    ],
  },
  {
    id: '3b', code: '3Б', livingRooms: 3, kitchen: 'separate', bathroom: 'combined',
    rooms: [
      room('living', 'living', 'Гостиная', 0, 480, 0, 430),
      room('bedroom', 'bedroom', 'Спальня', 480, 820, 0, 430),
      room('bedroom2', 'bedroom', 'Спальня 2', 820, 1160, 0, 430),
      room('kitchen', 'kitchen', 'Кухня', 0, 320, 430, 700),
      room('hall', 'hallway', 'Прихожая', 320, 920, 430, 700),
      room('bath', 'combined-bathroom', 'Санузел', 920, 1160, 430, 700),
    ],
    doors: [
      { from: 'hall', to: 'living' }, { from: 'hall', to: 'bedroom' }, { from: 'hall', to: 'bedroom2' },
      { from: 'hall', to: 'kitchen' }, { from: 'hall', to: 'bath' },
    ],
    entrance: { room: 'hall', side: 'z1' },
    windows: [
      { room: 'living', side: 'z0' }, { room: 'bedroom', side: 'z0' }, { room: 'bedroom2', side: 'z0' }, { room: 'kitchen', side: 'x0' },
    ],
  },
  {
    id: '3c', code: '3В', livingRooms: 3, kitchen: 'separate', bathroom: 'separate',
    rooms: [
      room('living', 'living', 'Гостиная', 0, 480, 0, 430),
      room('bedroom', 'bedroom', 'Спальня', 480, 820, 0, 430),
      room('bedroom2', 'bedroom', 'Спальня 2', 820, 1160, 0, 430),
      room('kitchen', 'kitchen', 'Кухня', 0, 320, 430, 700),
      room('hall', 'hallway', 'Прихожая', 320, 920, 430, 700),
      room('bath', 'bathroom', 'Ванная', 920, 1160, 430, 580),
      room('toilet', 'toilet', 'Туалет', 920, 1160, 580, 700),
    ],
    doors: [
      { from: 'hall', to: 'living' }, { from: 'hall', to: 'bedroom' }, { from: 'hall', to: 'bedroom2' },
      { from: 'hall', to: 'kitchen' }, { from: 'hall', to: 'bath' }, { from: 'hall', to: 'toilet' },
    ],
    entrance: { room: 'hall', side: 'z1' },
    windows: [
      { room: 'living', side: 'z0' }, { room: 'bedroom', side: 'z0' }, { room: 'bedroom2', side: 'z0' }, { room: 'kitchen', side: 'x0' },
    ],
  },
];

export interface TemplateInfo extends LayoutTemplate {
  kitchen: LayoutSpec['kitchen'];
  bathroom: LayoutSpec['bathroom'];
  /** Сумма чистых площадей помещений, см² (используется в подборе). */
  clearAreaCm2: number;
  /** Площадь по внешнему контуру со стенами, см². */
  outerAreaCm2: number;
  /** Состав: название и чистые размеры каждой комнаты. */
  composition: { name: string; widthCm: number; depthCm: number; areaCm2: number }[];
}

function describe(spec: LayoutSpec, apartment: Apartment): TemplateInfo {
  const composition = spec.rooms.map((r) => {
    const c = roomClearRect(apartment, apartment.rooms[r.id]!);
    if (!c.ok) throw new Error(c.error);
    return { name: r.name, widthCm: c.value.x1 - c.value.x0, depthCm: c.value.z1 - c.value.z0, areaCm2: rectArea(c.value) };
  });
  const kitchenText = spec.kitchen === 'combined' ? 'кухня-гостиная' : 'отдельная кухня';
  const bathText = spec.bathroom === 'combined' ? 'совмещённый санузел' : 'раздельный санузел';
  return {
    id: spec.id,
    code: spec.code,
    livingRooms: spec.livingRooms,
    description: `${kitchenText}, ${bathText}`,
    apartment,
    kitchen: spec.kitchen,
    bathroom: spec.bathroom,
    clearAreaCm2: totalClearAreaCm2(apartment),
    outerAreaCm2: outerContourAreaCm2(apartment),
    composition,
  };
}

export const TEMPLATES: TemplateInfo[] = LAYOUT_SPECS.map((spec) => describe(spec, buildLayout(spec)));

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);

/** Границы масштаба схемы: не меньше базового (иначе ванна не помещается), не больше 3×. */
export const MIN_SCALE = LAYOUT_SCALE;
export const MAX_SCALE = 3;

/** Схема, пропорционально увеличенная так, чтобы сумма площадей помещений была близка к `targetM2`. */
export function fitScale(id: string, targetM2: number): number {
  const spec = LAYOUT_SPECS.find((s) => s.id === id);
  if (!spec) return MIN_SCALE;
  const areaAt = (k: number) => totalClearAreaCm2(buildLayout(spec, k)) / 10000;
  if (targetM2 <= areaAt(MIN_SCALE)) return MIN_SCALE;
  if (targetM2 >= areaAt(MAX_SCALE)) return MAX_SCALE;
  let lo = MIN_SCALE;
  let hi = MAX_SCALE;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (areaAt(mid) < targetM2) lo = mid; else hi = mid;
  }
  return Math.round(((lo + hi) / 2) * 1000) / 1000;
}

/** Описание схемы в заданном масштабе: все комнаты растут пропорционально. */
export function templateAtScale(id: string, scale: number): TemplateInfo | null {
  const spec = LAYOUT_SPECS.find((s) => s.id === id);
  return spec ? describe(spec, buildLayout(spec, scale)) : null;
}

/** Новая копия квартиры схемы: проект пользователя не делит объекты с шаблоном. */
export function instantiateTemplate(id: string, scale: number = LAYOUT_SCALE): Apartment | null {
  const spec = LAYOUT_SPECS.find((s) => s.id === id);
  return spec ? buildLayout(spec, scale) : null;
}
