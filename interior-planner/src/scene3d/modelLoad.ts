import { useGLTF } from '@react-three/drei';
import { create } from 'zustand';

/**
 * Состояние загрузки моделей (задача 13.6, AC-12, AC-13): сбой одной модели не роняет сцену —
 * на её месте рисуется заглушка, а в каталоге появляется сообщение с кнопкой «Повторить».
 */
interface ModelLoadState {
  /** URL моделей, которые не удалось загрузить, с названиями предметов. */
  failed: Record<string, string>;
  /** Номер попытки по URL: смена номера перемонтирует границу ошибки и заново запрашивает файл. */
  attempt: Record<string, number>;
  markFailed(url: string, name: string): void;
  retry(url: string): void;
}

export const useModelLoad = create<ModelLoadState>((set) => ({
  failed: {},
  attempt: {},
  markFailed: (url, name) => set((s) => (s.failed[url] ? s : { failed: { ...s.failed, [url]: name } })),
  retry: (url) => {
    useGLTF.clear(url);
    set((s) => {
      const failed = { ...s.failed };
      delete failed[url];
      return { failed, attempt: { ...s.attempt, [url]: (s.attempt[url] ?? 0) + 1 } };
    });
  },
}));

/** Предзагрузка файла в общий кеш: одна загрузка на модель, дальше предметы клонируют готовую сцену. */
export function preloadModel(url: string): void {
  useGLTF.preload(url);
}
