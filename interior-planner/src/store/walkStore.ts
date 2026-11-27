import { create } from 'zustand';
import type { Id } from '../domain/types';

/**
 * Состояние режима «Прогулка»: клетка игрока (по ней выбираются ближайшие источники света, задача 24.4),
 * открытые двери и ближайшая дверь для подсказки «E». Не входит в проект и историю; при каждом входе
 * в прогулку двери снова закрыты.
 */
interface WalkStore {
  /** Клетка игрока, ед. сцены (метры). */
  cell: [number, number];
  setCell(x: number, z: number): void;
  /** Открытые двери (id проёмов). */
  openDoors: ReadonlySet<Id>;
  toggleDoor(id: Id): void;
  /** Дверь в пределах досягаемости — для подсказки. */
  nearDoorId: Id | null;
  setNearDoor(id: Id | null): void;
  /** Игрок за пределами квартиры. */
  outside: boolean;
  setOutside(outside: boolean): void;
  reset(): void;
}

export const useWalkStore = create<WalkStore>((set, get) => ({
  cell: [0, 0],
  setCell: (x, z) => {
    const cx = Math.round(x * 2) / 2;
    const cz = Math.round(z * 2) / 2;
    const c = get().cell;
    if (c[0] !== cx || c[1] !== cz) set({ cell: [cx, cz] });
  },
  openDoors: new Set(),
  toggleDoor: (id) =>
    set((s) => {
      const next = new Set(s.openDoors);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { openDoors: next };
    }),
  nearDoorId: null,
  setNearDoor: (id) => {
    if (get().nearDoorId !== id) set({ nearDoorId: id });
  },
  outside: false,
  setOutside: (outside) => {
    if (get().outside !== outside) set({ outside });
  },
  reset: () => set({ openDoors: new Set(), nearDoorId: null, outside: false }),
}));
