import type { Id } from '../domain/types';
import { wallLine } from '../geometry/wallLines';
import type { Command } from './history';

/**
 * Сдвиг линии стены (D-03) на `deltaCm` поперёк неё. Проёмы на примыкающих стенах
 * остаются на прежнем месте плана: их отступ пересчитывается, если сдвинулось начало
 * стены. Мебель не масштабируется и не перемещается — проверку выполняет валидатор.
 */
export function moveWallLine(wallId: Id, deltaCm: number): Command {
  return {
    label: 'Сдвиг стены',
    apply(draft) {
      if (!Number.isFinite(deltaCm)) throw new Error('Сдвиг должен быть числом');
      const line = wallLine(draft, wallId);
      if (!line) throw new Error('Стену нельзя сдвинуть: она не параллельна осям плана');
      const dx = line.orientation === 'vertical' ? deltaCm : 0;
      const dz = line.orientation === 'horizontal' ? deltaCm : 0;
      const moved = new Set(line.vertexIds);
      const lineWalls = new Set(line.wallIds);

      // Мировое начало проёмов на примыкающих стенах до сдвига.
      const anchors = Object.values(draft.openings)
        .filter((o) => !lineWalls.has(o.wallId))
        .map((o) => {
          const w = draft.walls[o.wallId]!;
          const va = draft.vertices[w.a]!;
          const vb = draft.vertices[w.b]!;
          const len = Math.hypot(vb.xCm - va.xCm, vb.zCm - va.zCm);
          const ux = (vb.xCm - va.xCm) / len;
          const uz = (vb.zCm - va.zCm) / len;
          return { o, x: va.xCm + ux * o.offsetCm, z: va.zCm + uz * o.offsetCm, touches: moved.has(w.a) || moved.has(w.b) };
        });

      for (const id of moved) {
        const v = draft.vertices[id]!;
        v.xCm += dx;
        v.zCm += dz;
      }

      for (const { o, x, z, touches } of anchors) {
        if (!touches) continue;
        const w = draft.walls[o.wallId]!;
        const va = draft.vertices[w.a]!;
        const vb = draft.vertices[w.b]!;
        const len = Math.hypot(vb.xCm - va.xCm, vb.zCm - va.zCm);
        if (len <= 0) continue; // нулевую стену отклонит проверка целостности
        o.offsetCm = Math.round(((x - va.xCm) * (vb.xCm - va.xCm) + (z - va.zCm) * (vb.zCm - va.zCm)) / len);
      }
      return draft;
    },
  };
}

/**
 * Высота потолка всей квартиры (D-04). Потолочные предметы остаются под потолком:
 * их высота опоры пересчитывается. Проёмы и мебель выше потолка отклоняет валидатор.
 */
export function setCeilingHeight(heightCm: number, mountOf: (catalogItemId: Id) => { mount: string; heightCm: number } | undefined): Command {
  return {
    label: 'Высота потолка',
    apply(draft) {
      if (!Number.isFinite(heightCm) || heightCm <= 0) throw new Error('Высота потолка должна быть больше 0 см');
      draft.ceilingHeightCm = heightCm;
      for (const f of Object.values(draft.furniture)) {
        const item = mountOf(f.catalogItemId);
        if (item?.mount === 'ceiling') f.elevationCm = heightCm - item.heightCm;
      }
      return draft;
    },
  };
}
