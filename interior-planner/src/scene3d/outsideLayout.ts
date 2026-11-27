/**
 * Раскладка внешнего мира — Ташкент (задача 20.3, выход на улицу в «Прогулке»). Чистые функции без
 * three.js: одна и та же раскладка рисуется (OutsideWorld) и служит препятствиями для ходьбы по улице
 * (WalkControls). Координаты — метры относительно центра мира; +X — восток, −Z — север.
 *
 * Что вокруг квартиры: двор с тополями, кольцевая дорога, чинары, кольцо панельных домов в 5 и
 * 9 этажей (во втором кольце — 9–16 этажей), мечеть с бирюзовым куполом и двумя минаретами,
 * Ташкентская телебашня на горизонте и горы Чимгана на северо-востоке. Расстояния до башни и гор
 * сжаты, а высоты подобраны по видимому углу: силуэт узнаётся из окна.
 * Квартира может быть большой (масштаб схемы до 3×), поэтому всё начинается за её пределами.
 */

export type BuildingKind = 'panel' | 'mosque';

export interface Building {
  kind: BuildingKind;
  x: number;
  z: number;
  /** Длина (вдоль локальной оси X), глубина (Z) и высота, м. */
  w: number;
  d: number;
  h: number;
  /** Поворот вокруг вертикали, как `rotation.y`. */
  rot: number;
  floors: number;
  color: string;
}

export interface Tree {
  kind: 'chinar' | 'poplar';
  x: number;
  z: number;
  /** Высота и радиус кроны, м. */
  h: number;
  r: number;
  color: string;
}

export interface Mountain {
  x: number;
  z: number;
  h: number;
  r: number;
  snow: boolean;
}

export interface OutsideLayout {
  buildings: Building[];
  trees: Tree[];
  mountains: Mountain[];
  /** Телебашня: основание и высота, м. */
  tower: { x: number; z: number; h: number };
  /** Кольцевая дорога: внутренний и внешний радиус, м. */
  road: { inner: number; outer: number };
  /** Радиус неба, м. */
  skyRadius: number;
  /** Радиус земли, м: дальше игрок не уходит. */
  groundRadius: number;
}

/** Оттенки панельных домов: светлый бетон, беж, «ташкентский» тёплый кирпич. */
const PANEL_COLORS = ['#efe7d8', '#e6dccb', '#dcd6cc', '#f1ebe0', '#e2cfb4', '#d9c7ad'];
const STOREY_M = 2.9;

/** Детерминированный генератор: мир одинаков при каждом запуске. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Поворот, при котором длинная сторона здания идёт по касательной к окружности (фасадом к центру). */
const tangentRot = (ang: number) => -(ang + Math.PI / 2);

/** Кольцо домов: `slots` мест, одно из них (`mosqueSlot`) может занять мечеть. */
function ring(r: () => number, radius: number, slotWidth: number, floorsOf: () => number, offset: number, mosqueSlot: number | null): Building[] {
  const out: Building[] = [];
  const slots = Math.max(8, Math.floor((2 * Math.PI * radius) / slotWidth));
  for (let i = 0; i < slots; i++) {
    const ang = ((i + offset) / slots) * Math.PI * 2 + (r() - 0.5) * 0.08;
    if (i === mosqueSlot) {
      const dist = radius + 4;
      out.push({ kind: 'mosque', x: Math.cos(ang) * dist, z: Math.sin(ang) * dist, w: 16, d: 16, h: 8, rot: tangentRot(ang), floors: 0, color: '#dcc49b' });
      continue;
    }
    // Пропуски между домами: улицы и дворы, через них видно дальше.
    if (r() < 0.18) continue;
    const floors = floorsOf();
    const dist = radius + r() * 6;
    out.push({
      kind: 'panel',
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      w: Math.min(slotWidth - 4, 14 + r() * 10),
      d: 11 + r() * 2,
      h: floors * STOREY_M + 0.6,
      rot: tangentRot(ang),
      floors,
      color: PANEL_COLORS[Math.floor(r() * PANEL_COLORS.length)]!,
    });
  }
  return out;
}

/** `apartmentRadius` — половина диагонали квартиры, м. */
export function outsideLayout(apartmentRadius: number): OutsideLayout {
  const inner = Math.max(6, apartmentRadius);
  const r = rng(20261127);

  const road = { inner: inner + 8, outer: inner + 15 };
  const near = inner + 30;
  const far = inner + 58;
  const buildings = [
    ...ring(r, near, 26, () => (r() < 0.45 ? 5 : 9), 0, 2),
    ...ring(r, far, 30, () => [9, 9, 12, 16][Math.floor(r() * 4)]!, 0.5, null),
  ];

  const trees: Tree[] = [];
  const clearOfBuildings = (x: number, z: number, gap: number) =>
    buildings.every((b) => Math.hypot(b.x - x, b.z - z) > Math.hypot(b.w, b.d) / 2 + gap);
  // Тополя во дворе, между домом и дорогой.
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + r() * 0.3;
    const dist = inner + 3 + r() * 3;
    trees.push({ kind: 'poplar', x: Math.cos(ang) * dist, z: Math.sin(ang) * dist, h: 12 + r() * 6, r: 1.3 + r() * 0.5, color: r() > 0.5 ? '#4f7f3a' : '#5a8a40' });
  }
  // Чинары вдоль дороги и между домами.
  for (let i = 0; i < 46; i++) {
    const ang = r() * Math.PI * 2;
    const dist = i < 26 ? road.outer + 2 + r() * 6 : near + 10 + r() * 16;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    if (!clearOfBuildings(x, z, 3)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue;
    trees.push({ kind: 'chinar', x, z, h: 9 + r() * 6, r: 3 + r() * 1.8, color: r() > 0.5 ? '#3d6e34' : '#467a3a' });
  }

  // Горы Чимгана: северо-восток и восток (угол на плане: −Z — север).
  const mountains: Mountain[] = [];
  for (let i = 0; i < 15; i++) {
    const ang = (-125 + (i / 14) * 115 + (r() - 0.5) * 6) * (Math.PI / 180);
    const dist = inner + 250 + r() * 50;
    const h = 38 + r() * 48;
    mountains.push({ x: Math.cos(ang) * dist, z: Math.sin(ang) * dist, h, r: 70 + r() * 50, snow: h > 62 });
  }

  // Телебашня на северо-западе, в просвете над домами.
  const towerAng = -2.35;
  const tower = { x: Math.cos(towerAng) * (inner + 165), z: Math.sin(towerAng) * (inner + 165), h: 95 };

  const skyRadius = Math.max(90, inner + 85);
  return { buildings, trees, mountains, tower, road, skyRadius, groundRadius: skyRadius - 4 };
}

type Pt = [number, number];

/**
 * Препятствия улицы в см проекта: здания (с поворотом, как `rotation.y`) и стволы деревьев.
 * `centerCm` — центр мира на плане.
 */
export function outsideColliders(layout: OutsideLayout, centerCm: Pt): Pt[][] {
  const box = (x: number, z: number, w: number, d: number, rot: number): Pt[] => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Pt[]).map(([lx, lz]): Pt => [
      centerCm[0] + (x + lx * c + lz * s) * 100,
      centerCm[1] + (z - lx * s + lz * c) * 100,
    ]);
  };
  return [
    ...layout.buildings.map((b) => box(b.x, b.z, b.w, b.d, b.rot)),
    ...layout.trees.map((t) => box(t.x, t.z, 0.6, 0.6, 0)),
  ];
}
