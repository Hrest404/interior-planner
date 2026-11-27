import { wallSurfaceKey } from '../domain/types';
import type { Id } from '../domain/types';
import type { Command } from './history';

/**
 * Отделка одной внутренней стороны стены комнаты: все участки стороны получают один материал
 * (`null` — вернуть по умолчанию). Ключ — «стена + комната», поэтому вторая сторона общей
 * перегородки (другая комната) не затрагивается (AC-11).
 */
export function setSideMaterial(roomId: Id, wallIds: Id[], materialId: Id | null): Command {
  return {
    label: materialId ? 'Отделка стены' : 'Сбросить отделку стены',
    apply(draft) {
      const room = draft.rooms[roomId];
      if (!room) throw new Error(`Нет комнаты ${roomId}`);
      for (const wallId of wallIds) {
        if (!room.boundary.some((r) => r.wallId === wallId)) throw new Error(`Стена ${wallId} не принадлежит комнате «${room.name}»`);
        const key = wallSurfaceKey(wallId, roomId);
        if (materialId === null) delete draft.surfaceMaterials[key];
        else draft.surfaceMaterials[key] = materialId;
      }
      return draft;
    },
  };
}

/**
 * Покрытие пола комнаты (D-16, задача 23.1): один шаг истории отмены; `null` — снять покрытие.
 * Покрытие хранится в проекте по id комнаты, поэтому сохраняется при переходах и сдвиге стен.
 */
export function setRoomFloor(roomId: Id, floorId: Id | null): Command {
  return {
    label: floorId ? 'Покрытие пола' : 'Снять покрытие пола',
    apply(draft) {
      if (!draft.rooms[roomId]) throw new Error(`Нет комнаты ${roomId}`);
      if (floorId === null) delete draft.floorMaterials[roomId];
      else draft.floorMaterials[roomId] = floorId;
      return draft;
    },
  };
}
