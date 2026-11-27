import { NeutralToneMapping, WebGLRenderer } from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { create } from 'zustand';
import { buildSnapshot, currentSnapshotKey, sameKey, type Snapshot, type SnapshotKey } from './snapshot';

/**
 * «Качественный снимок» (D-09, задача 17.2): браузерный path tracing той же сцены и камеры.
 * Состояние — только интерфейс; проект и история не затрагиваются. Прогресс — выборки и время;
 * отмена и ошибка освобождают ресурсы, редактор остаётся как прежде.
 */
export type QualityStatus = 'idle' | 'preparing' | 'rendering' | 'done' | 'cancelled' | 'error';

export const TARGET_SAMPLES = 200;
const MAX_WIDTH = 1280;

interface QualityState {
  status: QualityStatus;
  samples: number;
  elapsedMs: number;
  error: string | null;
  meshCount: number;
  triangleCount: number;
  /** Ключ снимка, по которому получен последний готовый результат. */
  resultKey: SnapshotKey | null;
  /** Готовое изображение (data URL). */
  image: string | null;
}

export const useQualityStore = create<QualityState>(() => ({
  status: 'idle',
  samples: 0,
  elapsedMs: 0,
  error: null,
  meshCount: 0,
  triangleCount: 0,
  resultKey: null,
  image: null,
}));

let session: { cancelled: boolean; raf: number; dispose(): void } | null = null;

function stopSession() {
  if (!session) return;
  session.cancelled = true;
  cancelAnimationFrame(session.raf);
  session.dispose();
  session = null;
}

function fail(message: string) {
  stopSession();
  useQualityStore.setState({ status: 'error', error: message });
}

/** Результат показывается только пока проект и камера те же (17.4). */
export function currentImage(): string | null {
  const { image, resultKey } = useQualityStore.getState();
  return image && sameKey(resultKey, currentSnapshotKey()) ? image : null;
}

/** Отмена в любой момент: ресурсы освобождаются, прежний результат не затирается. */
export function cancelQuality(): void {
  if (!session) return;
  stopSession();
  useQualityStore.setState({ status: 'cancelled' });
}

/** Построить снимок и запустить трассировку в переданном холсте. */
export function startQuality(canvas: HTMLCanvasElement): void {
  stopSession();
  useQualityStore.setState({ status: 'preparing', samples: 0, elapsedMs: 0, error: null });
  let renderer: WebGLRenderer | null = null;
  let tracer: WebGLPathTracer | null = null;
  try {
    const snapshot: Snapshot | null = buildSnapshot();
    if (!snapshot) throw new Error('Сцена ещё не готова: откройте интерьер и подождите загрузки комнаты.');
    const scale = Math.min(1, MAX_WIDTH / snapshot.width);
    const w = Math.round(snapshot.width * scale);
    const h = Math.round(snapshot.height * scale);
    canvas.width = w;
    canvas.height = h;
    renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
    renderer.toneMapping = NeutralToneMapping;
    renderer.setSize(w, h, false);
    tracer = new WebGLPathTracer(renderer);
    tracer.bounces = 5;
    tracer.tiles.set(2, 2);
    tracer.setScene(snapshot.scene, snapshot.camera);
    useQualityStore.setState({ status: 'rendering', meshCount: snapshot.meshCount, triangleCount: snapshot.triangleCount });

    const started = performance.now();
    const r = renderer;
    const t = tracer;
    const s = {
      cancelled: false,
      raf: 0,
      dispose: () => {
        t.dispose();
        r.dispose();
      },
    };
    session = s;
    const loop = () => {
      if (s.cancelled) return;
      try {
        t.renderSample();
      } catch (e) {
        fail(`Ошибка трассировки: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      const samples = Math.floor(t.samples);
      useQualityStore.setState({ samples, elapsedMs: performance.now() - started });
      if (samples >= TARGET_SAMPLES) {
        const image = canvas.toDataURL('image/png');
        stopSession();
        useQualityStore.setState({ status: 'done', image, resultKey: snapshot.key, elapsedMs: performance.now() - started });
        return;
      }
      s.raf = requestAnimationFrame(loop);
    };
    s.raf = requestAnimationFrame(loop);
  } catch (e) {
    tracer?.dispose();
    renderer?.dispose();
    fail(e instanceof Error ? e.message : String(e));
  }
}
