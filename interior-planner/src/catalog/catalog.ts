import type { AssetSource, CatalogItem, CatalogLayer, ColliderBox, Mount, RoomType } from '../domain/types';
import { measured } from './measured';

/**
 * Утверждённый каталог (D-07, задача 13.1): типовая мебель без брендов. Источники — Poly Haven (CC0)
 * и собственные параметрические модели проекта (scripts/build-parametric.mjs). Все файлы — GLB в
 * `public/models/catalog`, метры, прошли конвейер scripts/optimize-polyhaven.mjs (сжатие meshopt, WebP).
 *
 * Нормализация (13.2): размеры берутся из измеренных габаритов файла (`measured.ts`), единица файла —
 * метр (100 см), опора — центр основания, лицевая сторона всех моделей смотрит в +Z (проверено по кадрам).
 */

const LIVING: RoomType[] = ['living', 'kitchen-living'];
const KITCHEN: RoomType[] = ['kitchen', 'kitchen-living'];
const BEDROOM: RoomType[] = ['bedroom'];
const HALLWAY: RoomType[] = ['hallway'];
const BATH: RoomType[] = ['bathroom', 'combined-bathroom'];
const WC: RoomType[] = ['toilet', 'combined-bathroom'];
const ALL: RoomType[] = ['living', 'kitchen-living', 'bedroom', 'kitchen', 'hallway', 'bathroom', 'toilet', 'combined-bathroom'];

const RETRIEVED = '2026-11-23';

interface Spec {
  id: string;
  name: string;
  category: string;
  roomTypes: RoomType[];
  /** Ключ в measured.ts: id папки Poly Haven или `own-<имя>`. */
  model: string;
  /** Поворот вокруг Y, чтобы лицевая сторона смотрела в +Z и ширина шла вдоль X (градусы). */
  yawDeg?: number;
  mount?: Mount;
  mountHeightCm?: number;
  isLight?: boolean;
  /** На предмет можно ставить настольную лампу (столешница на всю высоту). */
  tabletop?: boolean;
  layer?: CatalogLayer;
  /** Источник света (сила кд, доля высоты, вынос вперёд см). */
  light?: { intensity: number; yFrac: number; forwardCm: number };
  /** Составной коллайдер (по габаритам w × d × h, см; координаты от центра основания); по умолчанию один объём. */
  colliders?: (w: number, d: number, h: number) => ColliderBox[];
}

const box = (xCm: number, zCm: number, widthCm: number, depthCm: number, y0Cm: number, y1Cm: number): ColliderBox => ({ xCm, zCm, widthCm, depthCm, y0Cm, y1Cm });

/**
 * Стол: столешница на верхних ~15 см и четыре ножки по углам — под столешницу можно задвинуть сиденье стула
 * (D-05, SPEC §11.3). Ножки 8 × 8 см со смещением 4 см от края.
 */
const tableColliders = (w: number, d: number, h: number): ColliderBox[] => {
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => box(sx! * (w / 2 - 8), sz! * (d / 2 - 8), 8, 8, 0, h * 0.84));
  return [box(0, 0, w, d, h * 0.84, h), ...legs];
};

/** Стул: сиденье с ножками (до 47 см) и отдельная спинка у задней кромки; сиденье проходит под столешницу. */
const chairColliders = (w: number, d: number, h: number): ColliderBox[] => [
  box(0, 8, w, d - 16, 0, 47),
  box(0, -d / 2 + 4, w, 8, 47, h),
];

/** Письменный стол: столешница, боковые щеки, задняя стенка и тумба справа; между щеками помещается стул. */
const deskColliders = (w: number, d: number, h: number): ColliderBox[] => [
  box(0, 0, w, d, 72, h),
  box(-w / 2 + 4, 0, 4, d - 4, 0, 72),
  box(w / 2 - 4, 0, 4, d - 4, 0, 72),
  box(0, -d / 2 + 3, w - 12, 2, 20, 70),
  box(w / 2 - 26, 0, 40, d - 10, 50, 70),
];

const polyhaven: Record<string, { author: string; page: string }> = {
  sofa_03: { author: 'Fran Calvente', page: 'sofa_03' },
  Sofa_01: { author: 'Kirill Sannikov', page: 'Sofa_01' },
  modern_arm_chair_01: { author: 'Vibrant Nordic', page: 'modern_arm_chair_01' },
  mid_century_lounge_chair: { author: 'Kuutti Siitonen', page: 'mid_century_lounge_chair' },
  modern_coffee_table_01: { author: 'Amin', page: 'modern_coffee_table_01' },
  side_table_01: { author: 'James Ray Cock', page: 'side_table_01' },
  dining_table: { author: 'Aron Łyczek', page: 'dining_table' },
  dining_chair_02: { author: 'James Ray Cock', page: 'dining_chair_02' },
  painted_wooden_nightstand: { author: 'Kirill Sannikov', page: 'painted_wooden_nightstand' },
  modern_wooden_cabinet: { author: 'Patrik Pangerl', page: 'modern_wooden_cabinet' },
  Shelf_01: { author: 'Gabriel Radić', page: 'Shelf_01' },
  drawer_cabinet: { author: 'Ulan Cabanilla', page: 'drawer_cabinet' },
  Ottoman_01: { author: 'Caspian Fortune', page: 'Ottoman_01' },
  wooden_bookshelf_worn: { author: 'Ulan Cabanilla', page: 'wooden_bookshelf_worn' },
  painted_wooden_bench: { author: 'Kirill Sannikov', page: 'painted_wooden_bench' },
  ClassicConsole_01: { author: 'Kirill Sannikov', page: 'ClassicConsole_01' },
};

const OWN_SOURCE: AssetSource = {
  url: '',
  author: 'Собственная модель проекта (scripts/build-parametric.mjs)',
  license: 'Собственность проекта',
  attribution: null,
  retrievedAt: RETRIEVED,
};

const round1 = (v: number) => Math.round(v * 10) / 10;

export function makeItem(s: Spec): CatalogItem {
  const m = measured[s.model];
  if (!m) throw new Error(`Нет габаритов модели ${s.model}`);
  const yaw = s.yawDeg ?? 0;
  const quarter = Math.abs(yaw) % 180 === 90;
  const sx = m.max[0] - m.min[0];
  const sy = m.max[1] - m.min[1];
  const sz = m.max[2] - m.min[2];
  const widthCm = round1((quarter ? sz : sx) * 100);
  const depthCm = round1((quarter ? sx : sz) * 100);
  const heightCm = round1(sy * 100);
  const ph = polyhaven[s.model];
  const mount = s.mount ?? 'floor';
  const source: AssetSource = ph
    ? { url: `https://polyhaven.com/a/${ph.page}`, author: ph.author, license: 'CC0', attribution: null, retrievedAt: RETRIEVED }
    : OWN_SOURCE;
  return {
    id: s.id,
    version: 1,
    name: s.name,
    category: s.category,
    roomTypes: s.roomTypes,
    widthCm,
    depthCm,
    heightCm,
    model: {
      url: `/models/catalog/${s.model}.glb`,
      sourceUnit: 'm',
      cmPerUnit: 100,
      origin: [(m.min[0] + m.max[0]) / 2, m.min[1], (m.min[2] + m.max[2]) / 2],
      yawDeg: yaw,
    },
    previewUrl: `/previews/${s.id}.webp`,
    mount,
    mountHeightCm: mount === 'wall' ? (s.mountHeightCm ?? 100) : null,
    layer: s.layer ?? 'object',
    isLight: !!s.isLight,
    surfaceHeightCm: s.tabletop ? heightCm : null,
    materialIds: [],
    variants: [],
    // По умолчанию один коллайдер по габаритам (D-05): вынос спинок и ножек считается занятым местом.
    colliders: s.colliders ? s.colliders(widthCm, depthCm, heightCm) : [box(0, 0, widthCm, depthCm, 0, heightCm)],
    source,
    technical: false,
    ...(s.light ? { light: s.light } : {}),
    weightKb: m.kb,
  };
}

const specs: Spec[] = [
  // Гостиная
  { id: 'sofa-large', name: 'Диван трёхместный', category: 'Диваны', roomTypes: LIVING, model: 'sofa_03' },
  { id: 'sofa-classic', name: 'Диван классический', category: 'Диваны', roomTypes: LIVING, model: 'Sofa_01' },
  { id: 'armchair-modern', name: 'Кресло с подлокотниками', category: 'Кресла', roomTypes: [...LIVING, ...BEDROOM], model: 'modern_arm_chair_01' },
  { id: 'armchair-lounge', name: 'Кресло-реклайнер', category: 'Кресла', roomTypes: [...LIVING, ...BEDROOM], model: 'mid_century_lounge_chair' },
  { id: 'ottoman', name: 'Пуф', category: 'Кресла', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY], model: 'Ottoman_01' },
  { id: 'coffee-table', name: 'Журнальный столик', category: 'Столы', roomTypes: LIVING, model: 'modern_coffee_table_01', yawDeg: 90, tabletop: true },
  { id: 'side-table', name: 'Приставной столик', category: 'Столы', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY], model: 'side_table_01', tabletop: true },
  { id: 'dining-table', name: 'Обеденный стол', category: 'Столы', roomTypes: [...KITCHEN, ...LIVING], model: 'dining_table', tabletop: true, colliders: tableColliders },
  { id: 'dining-chair', name: 'Стул', category: 'Стулья', roomTypes: [...KITCHEN, ...LIVING], model: 'dining_chair_02', colliders: chairColliders },
  { id: 'tv-stand', name: 'Тумба под телевизор', category: 'Тумбы и комоды', roomTypes: [...LIVING, ...BEDROOM], model: 'modern_wooden_cabinet', tabletop: true },
  { id: 'bookcase', name: 'Книжный шкаф', category: 'Шкафы и стеллажи', roomTypes: [...LIVING, ...BEDROOM], model: 'wooden_bookshelf_worn' },
  { id: 'shelf-narrow', name: 'Стеллаж узкий', category: 'Шкафы и стеллажи', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY], model: 'Shelf_01' },
  { id: 'shelf-drawers', name: 'Стеллаж с ящиками', category: 'Шкафы и стеллажи', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY], model: 'drawer_cabinet' },
  { id: 'tv', name: 'Телевизор на стене', category: 'Техника', roomTypes: [...LIVING, ...BEDROOM], model: 'own-tv', mount: 'wall', mountHeightCm: 90 },
  { id: 'rug', name: 'Ковёр', category: 'Декор', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY], model: 'own-rug', layer: 'floor-covering' },
  // Спальня
  { id: 'bed-double', name: 'Кровать двуспальная', category: 'Кровати', roomTypes: BEDROOM, model: 'own-bed-double' },
  { id: 'bed-single', name: 'Кровать односпальная', category: 'Кровати', roomTypes: BEDROOM, model: 'own-bed-single' },
  { id: 'nightstand', name: 'Прикроватная тумба', category: 'Тумбы и комоды', roomTypes: BEDROOM, model: 'painted_wooden_nightstand', tabletop: true },
  { id: 'wardrobe-3', name: 'Шкаф распашной', category: 'Шкафы и стеллажи', roomTypes: [...BEDROOM, ...HALLWAY], model: 'own-wardrobe-3' },
  { id: 'desk', name: 'Письменный стол', category: 'Столы', roomTypes: [...BEDROOM, ...LIVING], model: 'own-desk', tabletop: true, colliders: deskColliders },
  // Кухня
  { id: 'kitchen-base', name: 'Кухонный модуль 60', category: 'Кухня', roomTypes: KITCHEN, model: 'own-kitchen-base', tabletop: true },
  { id: 'kitchen-sink', name: 'Мойка 80', category: 'Кухня', roomTypes: KITCHEN, model: 'own-kitchen-sink' },
  { id: 'kitchen-wall', name: 'Навесной шкаф 60', category: 'Кухня', roomTypes: KITCHEN, model: 'own-kitchen-wall', mount: 'wall', mountHeightCm: 140 },
  { id: 'stove', name: 'Плита', category: 'Кухня', roomTypes: KITCHEN, model: 'own-stove' },
  { id: 'fridge', name: 'Холодильник', category: 'Кухня', roomTypes: KITCHEN, model: 'own-fridge' },
  // Санузел
  { id: 'bathtub', name: 'Ванна 170', category: 'Сантехника', roomTypes: BATH, model: 'own-bathtub' },
  { id: 'shower', name: 'Душевая кабина 90', category: 'Сантехника', roomTypes: BATH, model: 'own-shower' },
  { id: 'toilet', name: 'Унитаз', category: 'Сантехника', roomTypes: [...BATH, ...WC], model: 'own-toilet' },
  { id: 'vanity', name: 'Тумба с раковиной', category: 'Сантехника', roomTypes: BATH, model: 'own-vanity' },
  { id: 'bath-cabinet', name: 'Шкаф-пенал', category: 'Сантехника', roomTypes: [...BATH, ...WC], model: 'own-bath-cabinet' },
  { id: 'handbasin', name: 'Раковина малая', category: 'Сантехника', roomTypes: WC, model: 'own-handbasin', mount: 'wall', mountHeightCm: 80 },
  { id: 'washer', name: 'Стиральная машина', category: 'Техника', roomTypes: [...BATH, ...KITCHEN], model: 'own-washer' },
  { id: 'mirror', name: 'Зеркало настенное', category: 'Декор', roomTypes: [...BATH, ...WC, ...HALLWAY, ...BEDROOM], model: 'own-mirror', mount: 'wall', mountHeightCm: 110 },
  // Прихожая
  { id: 'wardrobe-hall', name: 'Шкаф в прихожую', category: 'Шкафы и стеллажи', roomTypes: HALLWAY, model: 'own-wardrobe-hall' },
  { id: 'bench', name: 'Скамья для обуви', category: 'Тумбы и комоды', roomTypes: [...HALLWAY, ...BEDROOM], model: 'painted_wooden_bench' },
  { id: 'console', name: 'Консоль', category: 'Тумбы и комоды', roomTypes: [...HALLWAY, ...LIVING], model: 'ClassicConsole_01', tabletop: true },
  { id: 'hooks', name: 'Вешалка настенная', category: 'Декор', roomTypes: HALLWAY, model: 'own-hooks', mount: 'wall', mountHeightCm: 160 },
  // Свет
  { id: 'floor-lamp', name: 'Торшер', category: 'Свет', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY], model: 'own-floor-lamp', isLight: true, light: { intensity: 7, yFrac: 0.92, forwardCm: 0 } },
  { id: 'table-lamp', name: 'Настольная лампа', category: 'Свет', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY, ...KITCHEN], model: 'own-table-lamp', mount: 'tabletop', isLight: true, light: { intensity: 3.5, yFrac: 0.75, forwardCm: 0 } },
  { id: 'ceiling-lamp', name: 'Потолочный светильник', category: 'Свет', roomTypes: ALL, model: 'own-ceiling-lamp', mount: 'ceiling', isLight: true, light: { intensity: 14, yFrac: 0.2, forwardCm: 0 } },
  { id: 'sconce', name: 'Бра настенное', category: 'Свет', roomTypes: [...LIVING, ...BEDROOM, ...HALLWAY, ...BATH], model: 'own-sconce', mount: 'wall', mountHeightCm: 160, isLight: true, light: { intensity: 4.5, yFrac: 0.5, forwardCm: 8 } },
  { id: 'chandelier-classic', name: 'Люстра классическая', category: 'Люстры', roomTypes: [...LIVING, ...BEDROOM, ...KITCHEN, ...HALLWAY], model: 'own-chandelier-classic', mount: 'ceiling', isLight: true, light: { intensity: 22, yFrac: 0.52, forwardCm: 0 } },
  { id: 'chandelier-round', name: 'Люстра круглая современная', category: 'Люстры', roomTypes: [...LIVING, ...BEDROOM, ...KITCHEN, ...HALLWAY], model: 'own-chandelier-round', mount: 'ceiling', isLight: true, light: { intensity: 20, yFrac: 0.3, forwardCm: 0 } },
  { id: 'plafond', name: 'Плафон потолочный', category: 'Люстры', roomTypes: ALL, model: 'own-plafond', mount: 'ceiling', isLight: true, light: { intensity: 14, yFrac: 0.3, forwardCm: 0 } },
];

export const catalog: CatalogItem[] = specs.map(makeItem);

export const catalogById: Record<string, CatalogItem> = Object.fromEntries(catalog.map((i) => [i.id, i]));

export const catalogCategories: string[] = [...new Set(catalog.map((i) => i.category))];
