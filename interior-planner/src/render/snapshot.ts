import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  InterleavedBufferAttribute,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  type Material,
  type Object3D,
} from 'three';
import { GradientEquirectTexture } from 'three-gpu-pathtracer';
import type { Apartment } from '../domain/types';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useTimeStore } from '../store/timeStore';
import { useUiStore } from '../store/uiStore';
import { timeState } from '../scene3d/timeOfDay';
import { getSceneSource } from './sceneSource';

/**
 * Контракт снимка сцены (задача 17.1). Снимок строится из текущего состояния проекта и камеры
 * интерактивного вида и однозначно определяется ключом: если изменились проект (в истории неизменяемые
 * состояния, поэтому достаточно сравнить ссылку), активная комната, камера или размер кадра —
 * прежний результат считается устаревшим и не показывается (17.4).
 *
 * Геометрия берётся из тех же мешей, что видит пользователь, в мировых координатах и в числах с
 * плавающей точкой (сжатые meshopt/квантованные атрибуты распаковываются, SPEC §13). Служебные
 * объекты (кольца выбора, подсветка, кандидат переноса, заглушки) в снимок не входят.
 */
export interface SnapshotKey {
  apartment: Apartment;
  roomId: string | null;
  camera: number[];
  fov: number;
  /** Время суток: смена часа делает снимок устаревшим (D-12). */
  hour: number;
  width: number;
  height: number;
}

export interface Snapshot {
  key: SnapshotKey;
  scene: Scene;
  camera: PerspectiveCamera;
  width: number;
  height: number;
  meshCount: number;
  triangleCount: number;
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** Ключ текущего состояния; null, пока сцена не создана или проекта нет. */
export function currentSnapshotKey(): SnapshotKey | null {
  const src = getSceneSource();
  const apartment = selectApartment(useProjectStore.getState());
  if (!src || !apartment) return null;
  src.camera.updateMatrixWorld();
  return {
    apartment,
    roomId: useUiStore.getState().activeRoomId,
    camera: src.camera.matrixWorld.elements.map(round),
    fov: (src.camera as PerspectiveCamera).fov ?? 0,
    hour: useTimeStore.getState().hour,
    width: src.width,
    height: src.height,
  };
}

export function sameKey(a: SnapshotKey | null, b: SnapshotKey | null): boolean {
  return !!a && !!b && a.apartment === b.apartment && a.roomId === b.roomId && a.fov === b.fov && a.hour === b.hour && a.width === b.width && a.height === b.height && a.camera.every((v, i) => v === b.camera[i]);
}

const HELPER = /ring|highlight|ghost|placeholder|hover|candidate/i;

function toFloat(attr: BufferAttribute | InterleavedBufferAttribute): BufferAttribute {
  const { count, itemSize } = attr;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    out[i * itemSize] = attr.getX(i);
    if (itemSize > 1) out[i * itemSize + 1] = attr.getY(i);
    if (itemSize > 2) out[i * itemSize + 2] = attr.getZ(i);
    if (itemSize > 3) out[i * itemSize + 3] = attr.getW(i);
  }
  return new BufferAttribute(out, itemSize);
}

function isTraceable(mat: Material | Material[]): boolean {
  const list = Array.isArray(mat) ? mat : [mat];
  return list.every((m) => m instanceof MeshStandardMaterial || m instanceof MeshPhysicalMaterial);
}

function insideHelper(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p.name && HELPER.test(p.name)) return true;
  return false;
}

/** Перенос видимых мешей живой сцены в отдельную сцену трассировки. */
export function buildSnapshot(): Snapshot | null {
  const src = getSceneSource();
  const key = currentSnapshotKey();
  if (!src || !key) return null;
  const live = src.camera as PerspectiveCamera;
  const scene = new Scene();
  const root = new Group();
  scene.add(root);
  let meshCount = 0;
  let triangleCount = 0;
  src.scene.updateMatrixWorld(true);
  src.scene.traverseVisible((o) => {
    if ((o as PointLight).isPointLight) {
      const src0 = o as PointLight;
      const lamp = new PointLight(src0.color.clone(), src0.intensity, 0, 2);
      lamp.position.setFromMatrixPosition(src0.matrixWorld);
      root.add(lamp);
      return;
    }
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.geometry || insideHelper(mesh) || !isTraceable(mesh.material)) return;
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const geo = new BufferGeometry();
    geo.setAttribute('position', toFloat(pos));
    const normal = g.getAttribute('normal');
    if (normal) geo.setAttribute('normal', toFloat(normal));
    const uv = g.getAttribute('uv');
    if (uv) geo.setAttribute('uv', toFloat(uv));
    if (g.index) geo.setIndex(g.index.clone());
    for (const grp of g.groups) geo.addGroup(grp.start, grp.count, grp.materialIndex);
    geo.applyMatrix4(mesh.matrixWorld); // нормали пересчитываются с матрицей нормалей
    if (!normal) geo.computeVertexNormals();
    root.add(new Mesh(geo, mesh.material));
    meshCount += 1;
    triangleCount += (g.index ? g.index.count : pos.count) / 3;
  });

  // Собственный свет трассировки: небо-градиент как окружение и фон, плюс солнце, как в интерактивном виде.
  const t = timeState(key.hour);
  const sky = new GradientEquirectTexture();
  sky.topColor = new Color(t.skyTop);
  sky.bottomColor = new Color(t.skyHorizon);
  sky.exponent = 1.5;
  sky.update();
  scene.environment = sky;
  scene.background = sky;
  scene.environmentIntensity = Math.max(0.25, t.environmentIntensity * 2);
  const sun = new DirectionalLight(t.sunColor, t.sunIntensity * 1.3);
  sun.position.set(t.sunDir[0] * 12, t.sunDir[1] * 12, t.sunDir[2] * 12);
  sun.visible = t.sunIntensity > 0.01;
  scene.add(sun);
  const moon = new DirectionalLight(t.moonColor, t.moonIntensity * 1.3);
  moon.position.set(t.moonDir[0] * 12, Math.max(t.moonDir[1], 0.05) * 12, t.moonDir[2] * 12);
  moon.visible = t.moonIntensity > 0.01;
  scene.add(moon);

  const camera = new PerspectiveCamera(live.fov, src.width / src.height, live.near, live.far);
  camera.position.copy(live.position);
  camera.quaternion.copy(live.quaternion);
  camera.updateMatrixWorld(true);
  return { key, scene, camera, width: src.width, height: src.height, meshCount, triangleCount };
}
