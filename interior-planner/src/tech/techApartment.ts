import { SCHEMA_VERSION, type Apartment } from '../domain/types';

/**
 * ТЕХНИЧЕСКАЯ комната этапов 4–5 (не стартовая схема): 420 × 350 см чистыми,
 * стены 30 см, потолок 270 см. Входная дверь 90 см в нижней стене (x 300…390 см),
 * открывается внутрь; отверстие в 3D-стене появится на этапе 10.
 */
export const TECH_ROOM_ID = 'tech-room';

const v = (id: string, xCm: number, zCm: number) => ({ id, xCm, zCm });

export function techApartment(): Apartment {
  const h = 15; // половина толщины стены
  const W = 420;
  const D = 350;
  return {
    id: 'tech-apartment',
    schemaVersion: SCHEMA_VERSION,
    ceilingHeightCm: 270,
    vertices: {
      v1: v('v1', -h, -h),
      v2: v('v2', W + h, -h),
      v3: v('v3', W + h, D + h),
      v4: v('v4', -h, D + h),
    },
    walls: {
      w1: { id: 'w1', a: 'v1', b: 'v2', thicknessCm: 30 },
      w2: { id: 'w2', a: 'v2', b: 'v3', thicknessCm: 30 },
      w3: { id: 'w3', a: 'v3', b: 'v4', thicknessCm: 30 },
      w4: { id: 'w4', a: 'v4', b: 'v1', thicknessCm: 30 },
    },
    rooms: {
      [TECH_ROOM_ID]: {
        id: TECH_ROOM_ID,
        type: 'living',
        name: 'Техническая комната',
        boundary: ['w1', 'w2', 'w3', 'w4'].map((wallId) => ({ wallId, reversed: false })),
      },
    },
    openings: {
      // w3 идёт от v3 (x 435) к v4 (x −15): отступ 45 см даёт проём x 390…300.
      entrance: { id: 'entrance', kind: 'door', wallId: 'w3', offsetCm: 45, widthCm: 90, heightCm: 210, hinge: 'start', swing: 'right' },
    },
    furniture: {},
    surfaceMaterials: {},
    floorMaterials: {},
  };
}
