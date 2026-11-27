import { create } from 'zustand';
import { normalizeHour } from '../scene3d/timeOfDay';

/**
 * Время суток (D-12): состояние интерфейса, не входит в проект и в историю отмены.
 * Не сохраняется между сессиями; по умолчанию — день.
 */
interface TimeStore {
  hour: number;
  setHour(hour: number): void;
}

export const useTimeStore = create<TimeStore>((set) => ({
  hour: 13,
  setHour: (hour) => set({ hour: normalizeHour(hour) }),
}));
