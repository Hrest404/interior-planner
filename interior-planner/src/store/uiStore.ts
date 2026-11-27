import { create } from 'zustand';
import type { Id } from '../domain/types';

/** Этапы приложения (SPEC §8). */
export type Stage = 'params' | 'layout' | 'setup' | 'interior';

export type Selection =
  | { kind: 'wall'; id: Id }
  | { kind: 'opening'; id: Id }
  | { kind: 'furniture'; id: Id }
  | { kind: 'surface'; wallId: Id; roomId: Id }
  | null;

/**
 * Состояние интерфейса: не входит в проект и в историю отмены.
 * Камера и черновик переноса добавляются на этапах 4 и 10.
 */
/** Что показывает план: активную комнату крупно или всю квартиру (SPEC §10.1). */
export type PlanScope = 'room' | 'apartment';

export interface UiState {
  stage: Stage;
  activeRoomId: Id | null;
  selection: Selection;
  planScope: PlanScope;
  /** Дверь, через которую вошли в активную комнату: камера ставится так, чтобы она была видна. */
  focusDoorId: Id | null;
  /** Предмет под указателем в любом из видов: подсвечивается и на плане, и в 3D. */
  hoverId: Id | null;
  /** Краткое сообщение для строки состояния (например, «входная дверь ведёт наружу»). */
  notice: string | null;
  /** Счётчик запросов «вернуть исходный вид камеры». */
  cameraResetTick: number;
  /** Режим «Прогулка» (D-17): вид от первого лица по всей квартире; проект не меняется. */
  walking: boolean;
  setStage(stage: Stage): void;
  setWalking(walking: boolean): void;
  setPlanScope(scope: PlanScope): void;
  /** Смена комнаты сбрасывает выбор и сообщение (SPEC §14). */
  setActiveRoom(roomId: Id | null, viaDoorId?: Id | null): void;
  setNotice(notice: string | null): void;
  setHover(id: Id | null): void;
  resetCamera(): void;
  select(selection: Selection): void;
}

export const useUiStore = create<UiState>((set) => ({
  stage: 'params',
  activeRoomId: null,
  selection: null,
  planScope: 'room',
  focusDoorId: null,
  hoverId: null,
  notice: null,
  cameraResetTick: 0,
  walking: false,
  setStage: (stage) => set({ stage, walking: false }),
  // Вход сбрасывает выбор; выход возвращает ту же комнату и исходный вид камеры редактора (24.5).
  setWalking: (walking) =>
    set((s) => (s.walking === walking ? s : { walking, selection: null, hoverId: null, notice: null, cameraResetTick: s.cameraResetTick + (walking ? 0 : 1) })),
  setPlanScope: (planScope) => set({ planScope }),
  setActiveRoom: (roomId, viaDoorId = null) => set({ walking: false, activeRoomId: roomId, focusDoorId: viaDoorId, selection: null, notice: null }),
  setNotice: (notice) => set({ notice }),
  setHover: (hoverId) => set((s) => (s.hoverId === hoverId ? s : { hoverId })),
  resetCamera: () => set((s) => ({ cameraResetTick: s.cameraResetTick + 1 })),
  select: (selection) => set({ selection }),
}));
