/**
 * Реестр представлений, умеющих переводить экранную точку в координаты проекта (см).
 * План (SVG) и сцена (луч на плоскость пола) регистрируют свои преобразования,
 * а общий цикл переноса спрашивает того, над кем находится указатель.
 */
export type ViewId = 'plan' | 'scene';

export interface ViewEntry {
  element(): Element | null;
  toCm(clientX: number, clientY: number): { xCm: number; zCm: number } | null;
}

const views = new Map<ViewId, ViewEntry>();

export function registerView(id: ViewId, entry: ViewEntry): () => void {
  views.set(id, entry);
  return () => {
    if (views.get(id) === entry) views.delete(id);
  };
}

export interface ResolvedPointer {
  view: ViewId;
  xCm: number;
  zCm: number;
}

export function resolvePointer(clientX: number, clientY: number): ResolvedPointer | null {
  for (const [view, entry] of views) {
    const el = entry.element();
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) continue;
    const p = entry.toCm(clientX, clientY);
    if (p) return { view, ...p };
  }
  return null;
}
