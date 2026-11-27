import type { AssetSource, MaterialDefinition } from '../domain/types';

/**
 * Отделка стен (SPEC §13): краска — цвет, обои — бесплатные текстуры тканей Poly Haven (CC0)
 * с физическим размером одного повтора рисунка в сантиметрах. Источники — в ASSETS.md.
 */

/** Материал стороны стены без назначенной отделки. */
export const DEFAULT_WALL = { color: '#d9d6cf', roughness: 0.9, name: 'Без отделки' } as const;

const polyHaven = (id: string, author: string): AssetSource => ({
  url: `https://polyhaven.com/a/${id}`,
  author,
  license: 'CC0',
  attribution: null,
  retrievedAt: '2026-11-23',
});

const paint = (id: string, name: string, color: string): MaterialDefinition => ({
  id: `paint-${id}`,
  kind: 'paint',
  name,
  color,
  maps: null,
  repeatWidthCm: null,
  repeatHeightCm: null,
  roughness: 0.92,
  source: null,
});

const wallpaper = (
  id: string,
  name: string,
  swatchColor: string,
  repeatWidthCm: number,
  repeatHeightCm: number,
  file: string,
  phId: string,
  author: string,
): MaterialDefinition => ({
  id: `wp-${id}`,
  kind: 'wallpaper',
  name,
  color: swatchColor,
  maps: { baseColor: `/textures/wallpaper/${file}-diff.jpg`, normal: `/textures/wallpaper/${file}-nor.jpg`, roughness: null },
  repeatWidthCm,
  repeatHeightCm,
  roughness: 0.85,
  source: polyHaven(phId, author),
});

export const paints: MaterialDefinition[] = [
  paint('white', 'Белый', '#f4f1ea'),
  paint('warm-white', 'Тёплый белый', '#ece3d3'),
  paint('beige', 'Бежевый', '#d8c7a8'),
  paint('sand', 'Песочный', '#c8b08a'),
  paint('light-grey', 'Светло-серый', '#cfd2d6'),
  paint('grey', 'Серый', '#9aa0a8'),
  paint('graphite', 'Графит', '#4b4f57'),
  paint('mint', 'Мятный', '#a8c7b5'),
  paint('sage', 'Шалфей', '#8fa58a'),
  paint('sky', 'Голубой', '#a9c3d6'),
  paint('terracotta', 'Терракота', '#b9694c'),
  paint('navy', 'Тёмно-синий', '#35475e'),
];

/** Размеры повтора — по данным Poly Haven (`dimensions`, мм → см): 500, 280 × 284, 271, 253 × 384. */
export const wallpapers: MaterialDefinition[] = [
  wallpaper('fabric-pattern-05', 'Хлопок с рисунком', '#949785', 50, 50, 'fabric-pattern-05', 'fabric_pattern_05', 'Rob Tuytel'),
  wallpaper('quatrefoil', 'Жаккард «четырёхлистник»', '#930320', 28, 28.4, 'quatrefoil', 'quatrefoil_jacquard_fabric', 'colormass, Rico Cilliers'),
  wallpaper('rough-linen', 'Грубый лён', '#91abce', 27.1, 27.1, 'rough-linen', 'rough_linen', 'colormass, Rico Cilliers'),
  wallpaper('floral-jacquard', 'Цветочный жаккард', '#414045', 25.3, 38.4, 'floral-jacquard', 'floral_jacquard', 'colormass, Rico Cilliers'),
];

export const allMaterials: MaterialDefinition[] = [...paints, ...wallpapers];
export const materialById: Record<string, MaterialDefinition> = Object.fromEntries(allMaterials.map((m) => [m.id, m]));
