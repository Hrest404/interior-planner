import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { rng } from './outsideLayout';

/**
 * Процедурный фасад панельного дома для внешнего мира: один повтор текстуры — 4 окна по ширине и
 * 4 этажа по высоте. Стена белая (оттенок даёт цвет материала), окна с рамами, через окно — лоджии.
 * Вторая текстура — свечение: ночью часть окон горит тёплым светом.
 */
export const FACADE_BAYS = 4;
export const FACADE_FLOORS = 4;
/** Ширина одного окна-ячейки на фасаде, м. */
export const BAY_M = 3.2;

const CELL = 64;
const SIZE = CELL * FACADE_BAYS;

let cache: { map: CanvasTexture; glow: CanvasTexture } | null = null;

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Текстуры фасада (создаются один раз и общие для всех домов). */
export function facadeTextures(): { map: CanvasTexture; glow: CanvasTexture } {
  if (cache) return cache;
  const [mc, m] = canvas();
  const [gc, g] = canvas();
  const r = rng(998);
  m.fillStyle = '#ffffff';
  m.fillRect(0, 0, SIZE, SIZE);
  g.fillStyle = '#000000';
  g.fillRect(0, 0, SIZE, SIZE);
  for (let fy = 0; fy < FACADE_FLOORS; fy++) {
    for (let bx = 0; bx < FACADE_BAYS; bx++) {
      const x = bx * CELL;
      const y = fy * CELL;
      // Межпанельные швы.
      m.fillStyle = '#d7d2c8';
      m.fillRect(x, y + CELL - 2, CELL, 2);
      m.fillRect(x + CELL - 1, y, 1, CELL);
      const balcony = bx % 2 === 1;
      // Окно: рама и стекло.
      m.fillStyle = '#f4f1ea';
      m.fillRect(x + 12, y + 10, 40, 36);
      m.fillStyle = '#3e4c5c';
      m.fillRect(x + 15, y + 13, 34, 30);
      m.fillStyle = '#5b6c7e';
      m.fillRect(x + 15, y + 13, 34, 9);
      m.fillStyle = '#f4f1ea';
      m.fillRect(x + 31, y + 13, 2, 30);
      if (balcony) {
        // Лоджия: ограждение из светлой панели под окном.
        m.fillStyle = '#c9c4b8';
        m.fillRect(x + 6, y + 40, 52, 20);
        m.fillStyle = '#b5afa2';
        m.fillRect(x + 6, y + 40, 52, 2);
      }
      if (r() < 0.38) {
        const warm = r() < 0.75;
        g.fillStyle = warm ? '#ffcf8a' : '#cfe0ff';
        g.fillRect(x + 15, y + 13, 34, balcony ? 27 : 30);
      }
    }
  }
  cache = { map: texture(mc), glow: texture(gc) };
  return cache;
}
