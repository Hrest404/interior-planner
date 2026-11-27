import { create } from 'zustand';
import { catalogById } from '../catalog/catalog';
import { preloadModel } from '../scene3d/modelLoad';
import { addFurniture, newFurnitureId, placeFurniture, removeFurniture } from '../commands/furniture';
import type { Id } from '../domain/types';
import {
  normalizeDeg,
  resolveElevation,
  ROTATE_STEP_DEG,
  snapCm,
  SNAP_STEP_CM,
  validatePlacement,
  type PlacementResult,
} from '../geometry/placement';
import { roomClearRect } from '../domain/rooms';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { resolvePointer, type ViewId } from './pointerRegistry';

/**
 * Временный кандидат переноса. Не входит в проект и в историю: фиксируется
 * одной командой при допустимом отпускании (SPEC §11.1).
 */
export interface DragState {
  mode: 'new' | 'move';
  catalogItemId: Id;
  instanceId: Id | null;
  roomId: Id;
  rotationDeg: number;
  /** Смещение точки захвата: положение предмета минус точка указателя. */
  grabDxCm: number;
  grabDzCm: number;
  /** Над каким представлением указатель; null — вне плана и сцены. */
  view: ViewId | null;
  xCm: number;
  zCm: number;
  /** Высота опоры по способу установки (пол, стена, потолок, столешница). */
  elevationCm: number;
  result: PlacementResult | null;
  /** Поворот за ручку: положение не меняется, угол следует за указателем (привязка 15°, Alt — свободно). */
  rotateOnly?: boolean;
}

interface DragStore {
  drag: DragState | null;
  /** Последнее сообщение об отказе (для строки состояния). */
  notice: string | null;
  set(partial: Partial<Pick<DragStore, 'drag' | 'notice'>>): void;
}

export const useDragStore = create<DragStore>((set) => ({
  drag: null,
  notice: null,
  set: (partial) => set(partial),
}));

const lookup = (id: Id) => catalogById[id];

function revalidate(d: DragState): DragState {
  const apartment = selectApartment(useProjectStore.getState());
  const item = lookup(d.catalogItemId);
  if (!apartment || !item || d.view === null) return { ...d, result: null };
  const base = { catalogItemId: d.catalogItemId, roomId: d.roomId, xCm: d.xCm, zCm: d.zCm, rotationDeg: d.rotationDeg, instanceId: d.instanceId };
  const elevationCm = resolveElevation(apartment, lookup, item, base);
  const result = validatePlacement(apartment, lookup, { ...base, elevationCm });
  return { ...d, elevationCm, result };
}

export function startNewDrag(catalogItemId: Id): void {
  const roomId = useUiStore.getState().activeRoomId;
  const item = lookup(catalogItemId);
  if (!roomId || !item || useUiStore.getState().walking) return;
  preloadModel(item.model.url);
  useDragStore.getState().set({
    notice: null,
    drag: {
      mode: 'new', catalogItemId, instanceId: null, roomId, rotationDeg: 0,
      grabDxCm: 0, grabDzCm: 0, view: null, xCm: 0, zCm: 0, elevationCm: 0, result: null,
    },
  });
}

/** Начать перенос существующего предмета, сохранив точку захвата. */
export function startMoveDrag(instanceId: Id, clientX: number, clientY: number): void {
  const apartment = selectApartment(useProjectStore.getState());
  const f = apartment?.furniture[instanceId];
  const p = resolvePointer(clientX, clientY);
  if (!f || !p || useUiStore.getState().walking) return;
  useUiStore.getState().select({ kind: 'furniture', id: instanceId });
  useDragStore.getState().set({
    notice: null,
    drag: revalidate({
      mode: 'move', catalogItemId: f.catalogItemId, instanceId, roomId: f.roomId, rotationDeg: f.rotationDeg,
      grabDxCm: f.xCm - p.xCm, grabDzCm: f.zCm - p.zCm, view: p.view, xCm: f.xCm, zCm: f.zCm, elevationCm: f.elevationCm, result: null,
    }),
  });
}

export function updateDrag(clientX: number, clientY: number, snap: boolean): void {
  const d = useDragStore.getState().drag;
  if (!d) return;
  const p = resolvePointer(clientX, clientY);
  if (!p) {
    useDragStore.getState().set({ drag: { ...d, view: null, result: null } });
    return;
  }
  if (d.rotateOnly) {
    const deg = (Math.atan2(p.xCm - d.xCm, p.zCm - d.zCm) * 180) / Math.PI;
    const rotationDeg = normalizeDeg(snap ? Math.round(deg / ROTATE_STEP_DEG) * ROTATE_STEP_DEG : Math.round(deg * 10) / 10);
    useDragStore.getState().set({ drag: revalidate({ ...d, view: p.view, rotationDeg }) });
    return;
  }
  const x = snapCm(p.xCm + d.grabDxCm, SNAP_STEP_CM, snap);
  const z = snapCm(p.zCm + d.grabDzCm, SNAP_STEP_CM, snap);
  const wall = lookup(d.catalogItemId)?.mount === 'wall' ? wallPose(d, p.xCm, p.zCm, snap) : null;
  useDragStore.getState().set({ drag: revalidate({ ...d, view: p.view, ...(wall ?? { xCm: x, zCm: z }) }) });
}

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

/**
 * Настенный предмет скользит вдоль ближайшей стены комнаты: задняя сторона (−Z) лежит на стене,
 * угол задаёт стена (SPEC §11.3); вдоль стены положение привязывается к сетке и не выходит за её край.
 */
function wallPose(d: DragState, px: number, pz: number, snap: boolean): { xCm: number; zCm: number; rotationDeg: number } | null {
  const a = selectApartment(useProjectStore.getState());
  const room = a?.rooms[d.roomId];
  const item = lookup(d.catalogItemId);
  const clear = a && room ? roomClearRect(a, room) : null;
  if (!clear?.ok || !item) return null;
  const R = clear.value;
  const dist = { z0: pz - R.z0, z1: R.z1 - pz, x0: px - R.x0, x1: R.x1 - px };
  const side = (Object.keys(dist) as (keyof typeof dist)[]).reduce((best, k) => (dist[k] < dist[best] ? k : best), 'z0' as keyof typeof dist);
  const hw = item.widthCm / 2;
  const hd = item.depthCm / 2;
  const along = (v: number, lo: number, hi: number) => clamp(snapCm(v, SNAP_STEP_CM, snap), lo + hw, hi - hw);
  switch (side) {
    case 'z0': return { xCm: along(px, R.x0, R.x1), zCm: R.z0 + hd, rotationDeg: 0 };
    case 'z1': return { xCm: along(px, R.x0, R.x1), zCm: R.z1 - hd, rotationDeg: 180 };
    case 'x0': return { xCm: R.x0 + hd, zCm: along(pz, R.z0, R.z1), rotationDeg: 90 };
    case 'x1': return { xCm: R.x1 - hd, zCm: along(pz, R.z0, R.z1), rotationDeg: 270 };
  }
}

/** Начать поворот выбранного предмета за ручку (план) или кольцо (3D). */
export function startRotateDrag(instanceId: Id): void {
  const apartment = selectApartment(useProjectStore.getState());
  const f = apartment?.furniture[instanceId];
  if (!f || lookup(f.catalogItemId)?.mount === 'wall') return;
  useUiStore.getState().select({ kind: 'furniture', id: instanceId });
  useDragStore.getState().set({
    notice: null,
    drag: revalidate({
      mode: 'move', catalogItemId: f.catalogItemId, instanceId, roomId: f.roomId, rotationDeg: f.rotationDeg, rotateOnly: true,
      grabDxCm: 0, grabDzCm: 0, view: null, xCm: f.xCm, zCm: f.zCm, elevationCm: f.elevationCm, result: null,
    }),
  });
}

/** Сдвиг выбранного предмета стрелками (D-10): 1 см, с Shift 10 см; настенный движется только вдоль стены. */
export function nudgeSelected(dxCm: number, dzCm: number): void {
  const sel = useUiStore.getState().selection;
  const apartment = selectApartment(useProjectStore.getState());
  if (sel?.kind !== 'furniture' || !apartment) return;
  const f = apartment.furniture[sel.id];
  const item = f && lookup(f.catalogItemId);
  if (!f || !item) return;
  let dx = dxCm;
  let dz = dzCm;
  if (item.mount === 'wall') {
    const r = (f.rotationDeg * Math.PI) / 180;
    const along = dx * Math.sin(r) + dz * Math.cos(r);
    dx -= along * Math.sin(r);
    dz -= along * Math.cos(r);
    if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return;
  }
  const res = useProjectStore.getState().run(placeFurniture(f.id, { xCm: f.xCm + dx, zCm: f.zCm + dz, rotationDeg: f.rotationDeg }));
  useDragStore.getState().set({ notice: res.ok ? null : `Не сдвинуто: ${res.issues[0]?.message ?? ''}` });
}

export function rotateDrag(stepDeg: number): void {
  const d = useDragStore.getState().drag;
  if (!d || lookup(d.catalogItemId)?.mount === 'wall') return;
  useDragStore.getState().set({ drag: revalidate({ ...d, rotationDeg: normalizeDeg(d.rotationDeg + stepDeg) }) });
}

export function cancelDrag(): void {
  if (useDragStore.getState().drag) useDragStore.getState().set({ drag: null });
}

/** Завершить перенос: допустимое положение фиксируется одной командой, иначе ничего не меняется. */
export function finishDrag(): void {
  const d = useDragStore.getState().drag;
  if (!d) return;
  const store = useDragStore.getState();
  if (d.view === null || !d.result) {
    store.set({ drag: null, notice: d.mode === 'new' ? null : 'Перенос отменён' });
    return;
  }
  if (!d.result.valid) {
    store.set({ drag: null, notice: `Не установлено: ${d.result.message}` });
    return;
  }
  const project = useProjectStore.getState();
  const pose = { xCm: d.xCm, zCm: d.zCm, rotationDeg: d.rotationDeg, elevationCm: d.elevationCm };
  if (d.mode === 'new') {
    const id = newFurnitureId();
    const res = project.run(addFurniture({
      id, catalogItemId: d.catalogItemId, assetVersion: lookup(d.catalogItemId)?.version ?? 1, roomId: d.roomId,
      ...pose, variantId: null,
    }));
    if (res.ok) useUiStore.getState().select({ kind: 'furniture', id });
    store.set({ drag: null, notice: res.ok ? null : `Не установлено: ${res.issues[0]?.message ?? ''}` });
  } else if (d.instanceId) {
    const res = project.run(placeFurniture(d.instanceId, pose));
    store.set({ drag: null, notice: res.ok ? null : `Не перемещено: ${res.issues[0]?.message ?? ''}` });
  }
}

/** Поворот выбранного предмета клавишей вне переноса. */
export function rotateSelected(stepDeg: number): void {
  const sel = useUiStore.getState().selection;
  const apartment = selectApartment(useProjectStore.getState());
  if (sel?.kind !== 'furniture' || !apartment) return;
  const f = apartment.furniture[sel.id];
  if (!f || lookup(f.catalogItemId)?.mount === 'wall') return;
  const res = useProjectStore.getState().run(
    placeFurniture(f.id, { xCm: f.xCm, zCm: f.zCm, rotationDeg: normalizeDeg(f.rotationDeg + stepDeg) }),
  );
  useDragStore.getState().set({ notice: res.ok ? null : `Не повёрнуто: ${res.issues[0]?.message ?? ''}` });
}

export function deleteSelected(): void {
  const sel = useUiStore.getState().selection;
  if (sel?.kind !== 'furniture') return;
  const res = useProjectStore.getState().run(removeFurniture(sel.id));
  if (res.ok) useUiStore.getState().select(null);
}

export { ROTATE_STEP_DEG };
