import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Building, OutsideLayout } from './outsideLayout';
import { BAY_M, FACADE_BAYS, FACADE_FLOORS } from './outsideTextures';

/**
 * Запекание статичных объектов внешнего мира в несколько общих геометрий с цветом в вершинах:
 * все панельные дома — один вызов отрисовки, мечеть и телебашня — ещё один. До этого каждый дом,
 * купол и минарет рисовался отдельно (десятки вызовов на кадр), что давало рывки в прогулке.
 */

interface Piece {
  geo: BufferGeometry;
  /** Матрица детали в системе координат мира. */
  matrix: Matrix4;
  color: string;
}

const UNIT_BOX = new BoxGeometry(1, 1, 1);
const CYL = new CylinderGeometry(1, 1, 1, 20);
const MINARET = new CylinderGeometry(0.85, 1.1, 1, 14);
const CAP = new ConeGeometry(1, 1, 14);
const DOME = new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);

const TILE_BLUE = '#2aa3b8';
const TILE_DARK = '#1f6f8b';
const GANCH = '#dcc49b';

const m4 = (pos: [number, number, number], scale: [number, number, number], rot: [number, number, number] = [0, 0, 0]) =>
  new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale));

/** Склеить детали: каждая — без индексов, с цветом в вершинах (линейное пространство). */
function bake(pieces: Piece[]): BufferGeometry | null {
  if (pieces.length === 0) return null;
  const c = new Color();
  const parts = pieces.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.applyMatrix4(p.matrix);
    c.set(p.color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/** Точка текстуры фасада на глухой стене (левый верхний угол ячейки) — для крыш. */
const WALL_U = 4 / (64 * FACADE_BAYS);
const WALL_V = 1 - 4 / (64 * FACADE_FLOORS);

/**
 * Все панельные дома одной геометрией: координаты текстуры в «окнах» и «этажах» (рисунок не
 * растягивается), крыши — ровный цвет стены, затемнённый в вершинах.
 */
export function bakePanels(buildings: Building[], baseY: number): BufferGeometry | null {
  const span = BAY_M * FACADE_BAYS;
  const c = new Color();
  const parts: BufferGeometry[] = [];
  for (const b of buildings) {
    if (b.kind !== 'panel') continue;
    const g = new BoxGeometry(b.w, b.h, b.d).toNonIndexed();
    const uv = g.getAttribute('uv');
    const n = uv.count;
    const colors = new Float32Array(n * 3);
    c.set(b.color);
    // Неиндексированный BoxGeometry: по 6 вершин на грань в порядке +x, −x, +y, −y, +z, −z.
    for (let i = 0; i < n; i++) {
      const face = Math.floor(i / 6);
      const roof = face === 2 || face === 3;
      if (roof) uv.setXY(i, WALL_U, WALL_V);
      else uv.setXY(i, uv.getX(i) * ((face < 2 ? b.d : b.w) / span), uv.getY(i) * (b.floors / FACADE_FLOORS));
      const k = roof ? 0.62 : 1;
      colors.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    g.applyMatrix4(m4([b.x, baseY + b.h / 2, b.z], [1, 1, 1], [0, b.rot, 0]));
    parts.push(g);
  }
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/** Мечеть: объём, портал-пештак с изразцовой аркой, барабан, бирюзовый купол, два минарета. */
function mosquePieces(b: Building, baseY: number): Piece[] {
  const root = m4([b.x, baseY, b.z], [1, 1, 1], [0, b.rot, 0]);
  const at = (geo: BufferGeometry, pos: [number, number, number], scale: [number, number, number], color: string): Piece => ({
    geo,
    matrix: root.clone().multiply(m4(pos, scale)),
    color,
  });
  const pieces: Piece[] = [
    at(UNIT_BOX, [0, 3.5, 0], [14, 7, 14], GANCH),
    at(UNIT_BOX, [0, 5.5, 7.2], [9, 11, 2], GANCH),
    at(UNIT_BOX, [0, 4, 8.25], [5.2, 7.4, 0.2], TILE_DARK),
    at(UNIT_BOX, [0, 9.4, 8.25], [8.4, 1, 0.2], TILE_BLUE),
    at(CYL, [0, 8.25, 0], [4.2, 2.5, 4.2], '#d3b98c'),
    at(DOME, [0, 9.5, 0], [4.6, 5.4, 4.6], TILE_BLUE),
    at(CYL, [0, 15.6, 0], [0.12, 1.6, 0.12], '#d4af37'),
  ];
  for (const x of [-6.2, 6.2]) {
    pieces.push(
      at(MINARET, [x, 10, 6.2], [1, 20, 1], GANCH),
      at(CYL, [x, 17, 6.2], [1.45, 0.7, 1.45], TILE_BLUE),
      at(CYL, [x, 6, 6.2], [1.12, 1.2, 1.12], TILE_DARK),
      at(CAP, [x, 21.1, 6.2], [1, 2.2, 1], TILE_BLUE),
    );
  }
  return pieces;
}

/** Ташкентская телебашня: три наклонные опоры, ствол, площадка с синим поясом, бело-красный шпиль. */
function towerPieces(t: OutsideLayout['tower'], baseY: number): Piece[] {
  const { h } = t;
  const root = m4([t.x, baseY, t.z], [1, 1, 1]);
  const at = (geo: BufferGeometry, m: Matrix4, color: string): Piece => ({ geo, matrix: root.clone().multiply(m), color });
  const legTop = 0.3 * h;
  const spread = 11;
  const legLen = Math.hypot(spread, legTop);
  const tilt = Math.atan2(spread, legTop);
  const pieces: Piece[] = [
    at(MINARET, m4([0, 0.41 * h, 0], [1.3, 0.82 * h, 1.3]), '#dfe3e8'),
    at(CYL, m4([0, 0.62 * h, 0], [6, 3.6, 6]), '#eceff3'),
    at(CYL, m4([0, 0.62 * h, 0], [6.15, 1.2, 6.15]), '#3f6fa8'),
    at(CYL, m4([0, 0.72 * h, 0], [3.4, 2, 3.4]), '#eceff3'),
    at(CYL, m4([0, 0.86 * h, 0], [0.5, 0.08 * h, 0.5]), '#f2f2f2'),
    at(CYL, m4([0, 0.95 * h, 0], [0.32, 0.1 * h, 0.32]), '#c8372d'),
  ];
  for (const phi of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    const leg = m4([0, 0, 0], [1, 1, 1], [0, -phi, 0]).multiply(m4([spread / 2, legTop / 2, 0], [1.1, legLen, 1.1], [0, 0, tilt]));
    pieces.push(at(UNIT_BOX, leg, '#c9ced6'));
  }
  return pieces;
}

/** Мечеть и телебашня одной геометрией. */
export function bakeLandmarks(layout: OutsideLayout, baseY: number): BufferGeometry | null {
  const pieces: Piece[] = [...towerPieces(layout.tower, baseY)];
  for (const b of layout.buildings) if (b.kind === 'mosque') pieces.push(...mosquePieces(b, baseY));
  return bake(pieces);
}
