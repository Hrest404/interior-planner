import { roomClearRect } from '../domain/rooms';
import { cmToScene } from '../domain/units';
import type { Apartment, Id } from '../domain/types';

export interface SceneFrame {
  /** Центр рамки в единицах сцены (x, y, z). */
  center: readonly [number, number, number];
  /** Половина диагонали рамки, ед. сцены, плюс запас. */
  half: number;
}

/**
 * Рамка сцены: активная комната в обычном режиме, вся квартира в режиме «Прогулка» (D-17).
 * По ней подгоняются тени света и центрируется внешний мир.
 */
export function sceneFrame(apartment: Apartment | null, activeRoomId: Id | null, walking: boolean): SceneFrame {
  const empty: SceneFrame = { center: [0, 0, 0], half: 6 };
  if (!apartment) return empty;
  const rooms = walking ? Object.values(apartment.rooms) : activeRoomId && apartment.rooms[activeRoomId] ? [apartment.rooms[activeRoomId]] : [];
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const room of rooms) {
    const r = roomClearRect(apartment, room);
    if (!r.ok) continue;
    x0 = Math.min(x0, r.value.x0);
    x1 = Math.max(x1, r.value.x1);
    z0 = Math.min(z0, r.value.z0);
    z1 = Math.max(z1, r.value.z1);
  }
  if (!Number.isFinite(x0)) return empty;
  return {
    center: [cmToScene((x0 + x1) / 2), 0, cmToScene((z0 + z1) / 2)],
    half: cmToScene(Math.hypot(x1 - x0, z1 - z0) / 2) + 0.5,
  };
}
