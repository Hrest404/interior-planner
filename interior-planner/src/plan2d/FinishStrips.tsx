import type { ReactElement } from 'react';
import { materialById } from '../catalog/materials';
import { wallSurfaceKey, type Apartment, type Id } from '../domain/types';
import { roomShell } from '../geometry/roomWalls';

/** Глубина полосы отделки на плане от внутренней грани стены, см. */
const STRIP_CM = 7;

/**
 * Отделка на плане (задача 12.6): у каждой стороны стены с назначенной краской или обоями —
 * полоса цвета материала вдоль внутренней грани; у обоев — с пунктирной кромкой. Выбранная
 * поверхность обведена акцентом. Строится из той же модели, что и 3D.
 */
export function FinishStrips({ a, selected }: { a: Apartment; selected: { roomId: Id; wallId: Id } | null }) {
  const strips: ReactElement[] = [];
  for (const room of Object.values(a.rooms)) {
    const shell = roomShell(a, room);
    if (!shell) continue;
    for (const side of shell.sides) {
      const isSelectedSide = !!selected && selected.roomId === room.id && side.segments.some((g) => g.wallId === selected.wallId);
      for (const seg of side.segments) {
        const lo = Math.max(seg.lo, side.clearRange[0]);
        const hi = Math.min(seg.hi, side.clearRange[1]);
        if (hi - lo <= 0) continue;
        const matId = a.surfaceMaterials[wallSurfaceKey(seg.wallId, room.id)];
        const def = matId ? materialById[matId] : undefined;
        if (!def && !isSelectedSide) continue;
        const d0 = side.faceCm;
        const d1 = side.faceCm + side.inwardSign * STRIP_CM;
        const [x, y, w, h] = side.horizontal
          ? [lo, Math.min(d0, d1), hi - lo, STRIP_CM]
          : [Math.min(d0, d1), lo, STRIP_CM, hi - lo];
        const cls = ['plan-finish', def?.kind === 'wallpaper' ? 'is-wallpaper' : '', isSelectedSide ? 'is-selected' : ''].filter(Boolean).join(' ');
        strips.push(
          <rect
            key={`${room.id}:${seg.wallId}`}
            className={cls}
            data-surface={`${seg.wallId}:${room.id}`}
            data-material-id={def?.id ?? ''}
            x={x}
            y={y}
            width={w}
            height={h}
            fill={def?.color ?? 'transparent'}
            pointerEvents="none"
          />,
        );
      }
    }
  }
  return <g className="plan-finishes">{strips}</g>;
}
