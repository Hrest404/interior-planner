import { create } from 'zustand';
import { catalogById } from '../catalog/catalog';
import { selectApartment, useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/**
 * Выключатели (D-11, задача 21.1): комнатный выключатель и выключатель отдельного светильника.
 * Состояние интерфейса: не входит в проект и в историю отмены, переживает переходы между комнатами,
 * не сохраняется между сессиями. По умолчанию всё включено.
 */
interface LightStore {
  roomOff: Record<string, true>;
  lampOff: Record<string, true>;
  toggleRoom(roomId: string): void;
  toggleLamp(furnitureId: string): void;
}

const flip = (m: Record<string, true>, id: string): Record<string, true> => {
  const next = { ...m };
  if (next[id]) delete next[id];
  else next[id] = true;
  return next;
};

export const useLightStore = create<LightStore>((set) => ({
  roomOff: {},
  lampOff: {},
  toggleRoom: (roomId) => set((s) => ({ roomOff: flip(s.roomOff, roomId) })),
  toggleLamp: (id) => set((s) => ({ lampOff: flip(s.lampOff, id) })),
}));

/** Светильник включён, если включены и комната, и сам светильник. */
export function isLampOn(s: Pick<LightStore, 'roomOff' | 'lampOff'>, roomId: string, furnitureId: string): boolean {
  return !s.roomOff[roomId] && !s.lampOff[furnitureId];
}

/** Клавиша L: включить или выключить выбранный светильник. */
export function toggleSelectedLamp(): void {
  const sel = useUiStore.getState().selection;
  const a = selectApartment(useProjectStore.getState());
  if (sel?.kind !== 'furniture' || !a) return;
  const f = a.furniture[sel.id];
  if (f && catalogById[f.catalogItemId]?.light) useLightStore.getState().toggleLamp(f.id);
}
