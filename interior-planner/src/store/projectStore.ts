import { create } from 'zustand';
import type { Apartment } from '../domain/types';
import type { Issue } from '../domain/integrity';
import { createHistory, execute, redo, undo, type Command, type History } from '../commands/history';
import { catalogById } from '../catalog/catalog';
import { createApartmentValidator } from '../geometry/validateApartment';

/** Полный валидатор: целостность, геометрия, проёмы, мебель во всех комнатах. */
export const apartmentValidator = createApartmentValidator((id) => catalogById[id]);

/** Данные проекта и история отмены. Этап, выбор и камера — в uiStore. */
export interface ProjectState {
  history: History | null;
  /** Загрузить квартиру (например, выбранную схему); история очищается. */
  load(apartment: Apartment): void;
  /** Применить команду; при отказе состояние не меняется, причины возвращаются. */
  run(command: Command): { ok: true } | { ok: false; issues: Issue[] };
  undo(): void;
  redo(): void;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  history: null,
  load: (apartment) => set({ history: createHistory(apartment) }),
  run: (command) => {
    const h = get().history;
    if (!h) return { ok: false, issues: [{ code: 'missing-reference', message: 'Квартира не загружена', ids: [] }] };
    const result = execute(h, command, apartmentValidator);
    if (!result.ok) return { ok: false, issues: result.issues };
    set({ history: result.history });
    return { ok: true };
  },
  undo: () => {
    const h = get().history;
    if (h && h.past.length > 0) set({ history: undo(h) });
  },
  redo: () => {
    const h = get().history;
    if (h && h.future.length > 0) set({ history: redo(h) });
  },
}));

export const selectApartment = (s: ProjectState): Apartment | null => s.history?.present ?? null;
export const selectCanUndo = (s: ProjectState): boolean => (s.history?.past.length ?? 0) > 0;
export const selectCanRedo = (s: ProjectState): boolean => (s.history?.future.length ?? 0) > 0;
