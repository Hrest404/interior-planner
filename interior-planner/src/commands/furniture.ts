import type { FurnitureInstance, Id } from '../domain/types';
import type { Command } from './history';

/**
 * Команды мебели. Допустимость положения проверяет валидатор квартиры
 * (createApartmentValidator) для всего кандидата целиком, включая скрытые комнаты.
 */
export function addFurniture(instance: FurnitureInstance): Command {
  return {
    label: 'Добавить предмет',
    apply(draft) {
      if (draft.furniture[instance.id]) throw new Error(`Предмет ${instance.id} уже существует`);
      draft.furniture[instance.id] = { ...instance };
      return draft;
    },
  };
}

export interface Pose {
  xCm: number;
  zCm: number;
  rotationDeg: number;
  elevationCm?: number;
}

export function placeFurniture(id: Id, pose: Pose): Command {
  return {
    label: 'Переместить предмет',
    apply(draft) {
      const f = draft.furniture[id];
      if (!f) throw new Error(`Нет предмета ${id}`);
      f.xCm = pose.xCm;
      f.zCm = pose.zCm;
      f.rotationDeg = pose.rotationDeg;
      if (pose.elevationCm !== undefined) f.elevationCm = pose.elevationCm;
      return draft;
    },
  };
}

export function removeFurniture(id: Id): Command {
  return {
    label: 'Удалить предмет',
    apply(draft) {
      if (!draft.furniture[id]) throw new Error(`Нет предмета ${id}`);
      delete draft.furniture[id];
      return draft;
    },
  };
}

let counter = 0;
export function newFurnitureId(): Id {
  counter += 1;
  return `f-${Date.now().toString(36)}-${counter}`;
}
