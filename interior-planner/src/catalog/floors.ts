import type { FloorDefinition } from '../domain/types';

/**
 * Покрытия пола (SPEC D-16, задача 23): ламинат, линолеум, ковролин — по три цвета.
 * Текстуры процедурные (src/scene3d/floorTextures.ts), без загрузки файлов. Физический размер
 * повтора задан в см: ламинат — доски 19 × 120 см (повтор 95 × 120 см), линолеум — 100 × 100 см,
 * ковролин — 50 × 50 см. Цвет на экране — ориентир, не образец реального покрытия.
 */
export const FLOOR_KIND_NAMES: Record<FloorDefinition['kind'], string> = {
  laminate: 'Ламинат',
  linoleum: 'Линолеум',
  carpet: 'Ковролин',
};

const REPEAT = {
  laminate: { repeatWidthCm: 95, repeatHeightCm: 120, roughness: 0.55 },
  linoleum: { repeatWidthCm: 100, repeatHeightCm: 100, roughness: 0.4 },
  carpet: { repeatWidthCm: 50, repeatHeightCm: 50, roughness: 1 },
} as const;

const floor = (kind: FloorDefinition['kind'], id: string, name: string, color: string): FloorDefinition => ({
  id: `floor-${kind}-${id}`,
  kind,
  name: `${FLOOR_KIND_NAMES[kind]} «${name}»`,
  color,
  ...REPEAT[kind],
});

export const floors: FloorDefinition[] = [
  floor('laminate', 'oak', 'Дуб', '#c9a36b'),
  floor('laminate', 'walnut', 'Орех', '#7a5236'),
  floor('laminate', 'ash', 'Серый ясень', '#b3aca2'),
  floor('linoleum', 'beige', 'Бежевый', '#d7c9a9'),
  floor('linoleum', 'grey', 'Серый', '#a5a8ab'),
  floor('linoleum', 'blue', 'Серо-голубой', '#8e9aa6'),
  floor('carpet', 'sand', 'Песок', '#cbb99b'),
  floor('carpet', 'graphite', 'Графит', '#5a5d63'),
  floor('carpet', 'sage', 'Шалфей', '#8a9a88'),
];

export const floorById: Record<string, FloorDefinition> = Object.fromEntries(floors.map((f) => [f.id, f]));

/** Пол комнаты без назначенного покрытия (цвет прежнего пола). */
export const DEFAULT_FLOOR = { color: '#b89a76', roughness: 0.75, name: 'Без покрытия' } as const;
