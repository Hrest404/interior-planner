/**
 * Предметная модель квартиры (SPEC §6). Все линейные величины — в сантиметрах,
 * координаты глобальные в плоскости XZ. Площади и контуры не хранятся: они
 * выводятся функциями из rooms.ts.
 */

export const SCHEMA_VERSION = 1;

export type Id = string;

export interface Vertex {
  id: Id;
  xCm: number;
  zCm: number;
}

/** Ось стены — отрезок между вершинами `a` и `b`. Высота равна высоте потолка квартиры. */
export interface Wall {
  id: Id;
  a: Id;
  b: Id;
  thicknessCm: number;
}

/** Ссылка на стену в границе комнаты; `reversed` — обход от `b` к `a`. */
export interface BoundaryRef {
  wallId: Id;
  reversed: boolean;
}

export type RoomType =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'kitchen-living'
  | 'hallway'
  | 'bathroom'
  | 'toilet'
  | 'combined-bathroom';

export interface Room {
  id: Id;
  type: RoomType;
  name: string;
  /** Упорядоченный замкнутый обход по осям стен. Комната прямоугольная (D-01). */
  boundary: BoundaryRef[];
}

/** Сторона от направления стены a→b, если смотреть сверху (ось Y вверх). */
export type WallSide = 'left' | 'right';

interface OpeningBase {
  id: Id;
  wallId: Id;
  /** Расстояние вдоль оси стены от вершины `a` до начала проёма. */
  offsetCm: number;
  widthCm: number;
  heightCm: number;
}

export interface DoorOpening extends OpeningBase {
  kind: 'door';
  /** Петли у начала (ближе к `a`) или у конца проёма. */
  hinge: 'start' | 'end';
  /** В какую сторону от стены открывается створка. */
  swing: WallSide;
}

export interface WindowOpening extends OpeningBase {
  kind: 'window';
  sillCm: number;
}

export type Opening = DoorOpening | WindowOpening;

/** Стабильный ключ стороны стены: пара «стена + комната» (SPEC §6, WallSurface). */
export type WallSurfaceKey = `${Id}:${Id}`;

export function wallSurfaceKey(wallId: Id, roomId: Id): WallSurfaceKey {
  return `${wallId}:${roomId}`;
}

export interface FurnitureInstance {
  id: Id;
  catalogItemId: Id;
  /** Версия ассета, с которой предмет поставлен; обновление каталога не меняет проект незаметно. */
  assetVersion: number;
  roomId: Id;
  /** Положение опорной точки в глобальных координатах. */
  xCm: number;
  zCm: number;
  /** Высота опоры над полом (для настенных и потолочных предметов). */
  elevationCm: number;
  /** Угол вокруг вертикальной оси, градусы. */
  rotationDeg: number;
  /** Вариант из карточки каталога; произвольное растягивание выключено. */
  variantId: Id | null;
}

/** Данные проекта. Выбор, камера и этап сюда не входят (см. uiStore). */
export interface Apartment {
  id: Id;
  schemaVersion: number;
  ceilingHeightCm: number;
  vertices: Record<Id, Vertex>;
  walls: Record<Id, Wall>;
  rooms: Record<Id, Room>;
  openings: Record<Id, Opening>;
  furniture: Record<Id, FurnitureInstance>;
  /** Назначенный материал стороны стены; отсутствие ключа — материал по умолчанию. */
  surfaceMaterials: Record<WallSurfaceKey, Id>;
  /** Покрытие пола по комнатам: id комнаты → id покрытия (D-16). Нет записи — пол без покрытия. */
  floorMaterials: Record<Id, Id>;
}

// ---------- Каталог, материалы, шаблоны ----------

export type Mount = 'floor' | 'wall' | 'ceiling' | 'tabletop';
export type CatalogLayer = 'object' | 'floor-covering';
export type ModelUnit = 'm' | 'cm' | 'mm';

/** Упрощённый объём для проверки размещения, в локальных осях предмета, см. */
export interface ColliderBox {
  /** Центр по X и Z относительно опорной точки. */
  xCm: number;
  zCm: number;
  widthCm: number;
  depthCm: number;
  /** Диапазон высот от опоры. */
  y0Cm: number;
  y1Cm: number;
}

/**
 * Нормализация исходной модели, применяемая один раз: равномерный масштаб
 * (сантиметров в единице файла), точка опоры (центр основания) и поворот лицом к +Z.
 */
export interface ModelNormalization {
  url: string;
  /** Единицы файла; для моделей без реального масштаба — 'normalized'. */
  sourceUnit: ModelUnit | 'normalized';
  cmPerUnit: number;
  /** Точка модели в её единицах, которая становится опорой предмета. */
  origin: [number, number, number];
  /** Поворот вокруг Y, чтобы лицевая сторона смотрела в +Z (градусы). */
  yawDeg: number;
}

export interface CatalogVariant {
  id: Id;
  name: string;
  widthCm: number;
  depthCm: number;
  heightCm: number;
}

export interface AssetSource {
  url: string;
  author: string;
  license: string;
  attribution: string | null;
  retrievedAt: string;
}

export interface CatalogItem {
  id: Id;
  version: number;
  name: string;
  category: string;
  roomTypes: RoomType[];
  /** Габариты по осям модели: X — ширина, Z — глубина, Y — высота. */
  widthCm: number;
  depthCm: number;
  heightCm: number;
  /** Файл модели и её однократная нормализация к сантиметрам проекта. */
  model: ModelNormalization;
  previewUrl: string;
  mount: Mount;
  /** Высота установки по умолчанию для настенных предметов. */
  mountHeightCm: number | null;
  layer: CatalogLayer;
  /** Светильник: только светильники ставятся на потолок и на столешницу (D-05, D-11). */
  isLight: boolean;
  /** Высота столешницы от опоры, если на предмет можно поставить настольную лампу. */
  surfaceHeightCm: number | null;
  materialIds: Id[];
  variants: CatalogVariant[];
  colliders: ColliderBox[];
  source: AssetSource;
  /** Технический образец, не утверждённый каталог (SPEC §3). */
  technical: boolean;
  /** Источник света светильника: сила (кд), доля высоты и вынос вперёд, см (21.3). */
  light?: { intensity: number; yFrac: number; forwardCm: number };
  /** Вес файла модели после оптимизации, КБ. */
  weightKb?: number;
}

export type FinishKind = 'paint' | 'wallpaper';

/** Покрытие пола (D-16): ламинат, линолеум, ковролин; текстура процедурная. */
export interface FloorDefinition {
  id: Id;
  kind: 'laminate' | 'linoleum' | 'carpet';
  name: string;
  /** Основной цвет, #rrggbb (образец и подложка текстуры). */
  color: string;
  /** Физический размер повтора текстуры, см. */
  repeatWidthCm: number;
  repeatHeightCm: number;
  roughness: number;
}

export interface MaterialDefinition {
  id: Id;
  kind: FinishKind;
  name: string;
  /** Цвет краски или подложки, #rrggbb. */
  color: string;
  /** Карты текстур обоев; у краски отсутствуют. */
  maps: { baseColor: string; normal: string | null; roughness: string | null } | null;
  /** Физический размер одного повтора рисунка, см. */
  repeatWidthCm: number | null;
  repeatHeightCm: number | null;
  roughness: number;
  source: AssetSource | null;
}

export interface LayoutTemplate {
  id: Id;
  code: string;
  livingRooms: 1 | 2 | 3;
  description: string;
  /** Геометрия схемы без мебели (`furniture` пуст). */
  apartment: Apartment;
}
