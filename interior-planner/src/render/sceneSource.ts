import type { Camera, Scene } from 'three';

/** Живая сцена интерактивного вида: источник «Качественного снимка» (задача 17.1). */
export interface SceneSource {
  scene: Scene;
  camera: Camera;
  /** Размер холста сцены в пикселях: снимок сохраняет те же пропорции кадра. */
  width: number;
  height: number;
}

let source: (() => SceneSource) | null = null;

export function registerSceneSource(get: () => SceneSource): () => void {
  source = get;
  return () => {
    if (source === get) source = null;
  };
}

export function getSceneSource(): SceneSource | null {
  return source ? source() : null;
}
