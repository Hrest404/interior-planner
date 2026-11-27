import { MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { DEFAULT_WALL, materialById } from '../catalog/materials';

/**
 * Материалы стен сцены. Общие для всех участков и комнат: кеш держит по одному материалу на
 * отделку, поэтому при смене комнаты ничего не создаётся заново и не освобождается, пока материал
 * нужен другим участкам. Текстуры загружаются асинхронно: пока файл не пришёл, показывается цвет.
 */
export const defaultWallMaterial = new MeshStandardMaterial({ color: DEFAULT_WALL.color, roughness: DEFAULT_WALL.roughness });

const cache = new Map<string, MeshStandardMaterial>();
const loader = new TextureLoader();

function load(url: string, srgb: boolean, onLoad: () => void): Texture {
  const t = loader.load(url, onLoad);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

export function wallMaterial(materialId: string | undefined): MeshStandardMaterial {
  const def = materialId ? materialById[materialId] : undefined;
  if (!def) return defaultWallMaterial; // нет назначения или неизвестный материал
  const hit = cache.get(def.id);
  if (hit) return hit;
  const m = new MeshStandardMaterial({ color: def.color, roughness: def.roughness });
  if (def.maps) {
    const done = () => {
      m.color.set('#ffffff');
      m.needsUpdate = true;
    };
    m.map = load(def.maps.baseColor, true, done);
    if (def.maps.normal) m.normalMap = load(def.maps.normal, false, () => (m.needsUpdate = true));
  }
  cache.set(def.id, m);
  return m;
}
