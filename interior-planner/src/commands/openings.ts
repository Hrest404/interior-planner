import type { Id } from '../domain/types';
import { offsetForLowEdge, openingLowEdge } from '../geometry/openings';
import type { Command } from './history';

/** Изменение проёма (D-04): положение вдоль стены, ширина, высота, подоконник окна. */
export interface OpeningPatch {
  /** Меньший (левый или верхний) край проёма на плане, координата в см. */
  lowEdgeCm?: number;
  widthCm?: number;
  heightCm?: number;
  sillCm?: number;
}

/**
 * Положение задаётся краем проёма на плане, а не отступом от вершины a: при смене ширины
 * сохраняется тот же меньший край, независимо от направления стены.
 */
export function updateOpening(id: Id, patch: OpeningPatch): Command {
  return {
    label: 'Изменить проём',
    apply(draft) {
      const o = draft.openings[id];
      if (!o) throw new Error(`Нет проёма ${id}`);
      for (const v of Object.values(patch)) if (!Number.isFinite(v)) throw new Error('Размеры проёма должны быть числами');
      const low = patch.lowEdgeCm ?? openingLowEdge(draft, o);
      const width = patch.widthCm ?? o.widthCm;
      if (low === null) throw new Error('Стена проёма не найдена');
      const offset = offsetForLowEdge(draft, o.wallId, low, width);
      if (offset === null) throw new Error('Стена проёма не найдена');
      o.widthCm = width;
      o.offsetCm = Math.round(offset * 100) / 100;
      if (patch.heightCm !== undefined) o.heightCm = patch.heightCm;
      if (patch.sillCm !== undefined) {
        if (o.kind !== 'window') throw new Error('Подоконник есть только у окна');
        o.sillCm = patch.sillCm;
      }
      return draft;
    },
  };
}

/** Сторона открывания створки: в другую комнату от стены (D-04, SPEC §3.2). */
export function flipSwing(id: Id): Command {
  return {
    label: 'Сторона открывания',
    apply(draft) {
      const o = draft.openings[id];
      if (!o || o.kind !== 'door') throw new Error('Створка есть только у двери');
      o.swing = o.swing === 'left' ? 'right' : 'left';
      return draft;
    },
  };
}

/** Петли — у другого края проёма. */
export function flipHinge(id: Id): Command {
  return {
    label: 'Сторона петель',
    apply(draft) {
      const o = draft.openings[id];
      if (!o || o.kind !== 'door') throw new Error('Петли есть только у двери');
      o.hinge = o.hinge === 'start' ? 'end' : 'start';
      return draft;
    },
  };
}
