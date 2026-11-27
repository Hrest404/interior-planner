import type { Id } from '../domain/types';
import type { Command } from './history';

/**
 * Сдвиг набора вершин. Базовая операция для перемещения стены; правило выбора
 * вершин по D-03 (сдвиг целой прямой линии) реализуется на этапе 8.
 */
export function translateVertices(vertexIds: Id[], dxCm: number, dzCm: number, label = 'Сдвиг стены'): Command {
  return {
    label,
    apply(draft) {
      if (!Number.isFinite(dxCm) || !Number.isFinite(dzCm)) throw new Error('Сдвиг должен быть числом');
      for (const id of vertexIds) {
        const v = draft.vertices[id];
        if (!v) throw new Error(`Нет вершины ${id}`);
        v.xCm += dxCm;
        v.zCm += dzCm;
      }
      return draft;
    },
  };
}

export function setSurfaceMaterial(wallId: Id, roomId: Id, materialId: Id | null): Command {
  return {
    label: 'Отделка стены',
    apply(draft) {
      const key = `${wallId}:${roomId}` as const;
      if (materialId === null) delete draft.surfaceMaterials[key];
      else draft.surfaceMaterials[key] = materialId;
      return draft;
    },
  };
}
