import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace } from 'three';
import type { FloorDefinition } from '../domain/types';

/**
 * Процедурные текстуры пола (задача 23.2): рисуются на холсте при первом обращении и кешируются
 * по покрытию; файлов нет. Один пиксель — около 0,2 см (ламинат), размер повтора берётся из
 * определения покрытия, поэтому масштаб физический (см. `floorUv`).
 */
const PX_PER_CM = 5;
const cache = new Map<string, CanvasTexture>();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const shade = (base: string, k: number) => {
  const c = new Color(base);
  c.offsetHSL(0, 0, k);
  return `#${c.getHexString()}`;
};

function draw(def: FloorDefinition): HTMLCanvasElement {
  const w = Math.round(def.repeatWidthCm * PX_PER_CM);
  const h = Math.round(def.repeatHeightCm * PX_PER_CM);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const r = rng([...def.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7));
  g.fillStyle = def.color;
  g.fillRect(0, 0, w, h);

  if (def.kind === 'laminate') {
    // Доски шириной 19 см вдоль длинной стороны повтора; стыки в колонках смещены, оттенок доски случайный.
    const cols = 5;
    const bw = w / cols;
    for (let i = 0; i < cols; i++) {
      const seam = Math.floor(r() * (h * 0.7) + h * 0.15);
      const segs: [number, number][] = [[0, seam], [seam, h]];
      for (const [y0, y1] of segs) {
        g.fillStyle = shade(def.color, (r() - 0.5) * 0.09);
        g.fillRect(i * bw, y0, bw, y1 - y0);
        // Прожилки.
        for (let k = 0; k < 26; k++) {
          g.strokeStyle = `rgba(${r() > 0.5 ? '0,0,0' : '255,255,255'},${0.03 + r() * 0.05})`;
          g.lineWidth = 1 + r() * 1.5;
          const x = i * bw + r() * bw;
          g.beginPath();
          g.moveTo(x, y0);
          g.bezierCurveTo(x + (r() - 0.5) * 12, y0 + (y1 - y0) * 0.33, x + (r() - 0.5) * 12, y0 + (y1 - y0) * 0.66, x + (r() - 0.5) * 8, y1);
          g.stroke();
        }
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(i * bw, y0, bw, 1.5); // торцевой стык
      }
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(i * bw, 0, 1.5, h); // продольный стык
    }
  } else if (def.kind === 'linoleum') {
    // Однотонное покрытие с мелкими крапинками и едва заметными разводами.
    for (let k = 0; k < 2600; k++) {
      g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5);
    }
    for (let k = 0; k < 14; k++) {
      g.fillStyle = `rgba(255,255,255,${0.012 + r() * 0.02})`;
      g.beginPath();
      g.ellipse(r() * w, r() * h, 40 + r() * 120, 15 + r() * 40, r() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // Ковролин: плотный мелкий ворс.
    for (let k = 0; k < 30000; k++) {
      g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.04 + r() * 0.08})`;
      g.fillRect(r() * w, r() * h, 1, 1 + r() * 2);
    }
  }
  return canvas;
}

/** Текстура покрытия: общая для всех комнат с этим покрытием. */
export function floorTexture(def: FloorDefinition): CanvasTexture {
  let t = cache.get(def.id);
  if (!t) {
    t = new CanvasTexture(draw(def));
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    cache.set(def.id, t);
  }
  return t;
}

/**
 * Координаты текстуры плоскости пола в сантиметрах: u вдоль X, v вдоль Z, деленные на размер
 * повтора — масштаб физический и не зависит от размеров комнаты.
 */
export function floorUv(def: FloorDefinition, widthCm: number, depthCm: number): { uMax: number; vMax: number } {
  return { uMax: widthCm / def.repeatWidthCm, vMax: depthCm / def.repeatHeightCm };
}
