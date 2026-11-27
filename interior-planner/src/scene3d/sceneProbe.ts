/**
 * Точки наблюдения за сценой для браузерных проверок и замеров (не функция продукта):
 * проекция см → экран, положение камеры, момент готовности сцены.
 */
export const sceneProbe = {
  readyAt: null as number | null,
  project: null as ((xCm: number, zCm: number, yCm?: number) => { x: number; y: number }) | null,
  cameraPosition: null as (() => [number, number, number]) | null,
  /** Габариты загруженной модели предмета в сцене, см (X, Y, Z); null — модель ещё не в сцене. */
  measure: null as ((furnitureId: string) => [number, number, number] | null) | null,
  /** Счётчики ресурсов отрисовки: геометрии, текстуры, сетки в сцене. */
  stats: null as (() => { geometries: number; textures: number; meshes: number; calls: number; triangles: number; programs: number; programNames: string[] }) | null,
  /** Оболочка активной комнаты: полы и стороны стен с признаком видимости. */
  shell: null as (() => { name: string; visible: boolean }[]) | null,
  /** Число объектов сцены, имя которых начинается с префикса. */
  count: null as ((prefix: string) => number) | null,
  /** Положение и угол предмета в сцене, см и градусы. */
  pose: null as ((furnitureId: string) => { xCm: number; yCm: number; zCm: number; rotationDeg: number } | null) | null,
  /** Координаты текстуры внутренних граней кусков стены стороны: размах u, v и размеры куска, см. */
  /** Живая сцена three.js для отладочных проверок. */
  raw: null as (() => unknown) | null,
  surfaceUv: null as ((groupName: string) => { wallId: string | null; materialId: string | null; lenCm: number; heightCm: number; uSpan: number; vSpan: number }[]) | null,
  /** Габариты (см) участков стены группы: [x0, y0, z0, x1, y1, z1]; без дверей и окон. */
  wallBoxes: null as ((groupName: string) => [number, number, number, number, number, number][]) | null,
  /** Экранная точка центра створки двери. */
  doorScreen: null as ((openingId: string) => { x: number; y: number } | null) | null,
  /** Прогулка: поставить игрока в точку плана (см) с углом обзора, рад. */
  walkTeleport: null as ((xCm: number, zCm: number, yaw: number) => void) | null,
  /** Прогулка: положение игрока (см) и высота прыжка. */
  walkState: null as (() => { x: number; z: number; jump: number; yaw: number }) | null,
  /** Время появления модели предмета в сцене (performance.now). */
  modelShownAt: {} as Record<string, number>,
  markReady() {
    if (this.readyAt === null) this.readyAt = performance.now();
  },
};
