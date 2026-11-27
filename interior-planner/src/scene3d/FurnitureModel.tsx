import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { Component, Suspense, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { Mesh, type Material, type Object3D } from 'three';
import type { CatalogItem } from '../domain/types';
import { cmToScene, sceneScaleForCmPerUnit } from '../domain/units';
import { useModelLoad } from './modelLoad';
import { sceneProbe } from './sceneProbe';

interface Props {
  item: CatalogItem;
  xCm: number;
  zCm: number;
  /** Высота опоры над полом (настенные, потолочные, на столешнице). */
  elevationCm?: number;
  rotationDeg: number;
  /** Полупрозрачный кандидат переноса. */
  ghost?: boolean;
  /** Светильник включён: свечение плафона (по умолчанию включён). */
  lit?: boolean;
  onPointerDown?(e: ThreeEvent<PointerEvent>): void;
  furnitureId?: string;
  onPointerOver?(e: ThreeEvent<PointerEvent>): void;
  onPointerOut?(e: ThreeEvent<PointerEvent>): void;
}

/**
 * Модель предмета. Нормализация из карточки применяется один раз: смещение к опоре
 * (в единицах файла) → равномерный масштаб → поворот лицом к +Z. Положение и угол
 * предмета задаются отдельно из сантиметров проекта.
 */
export function FurnitureModel({ item, xCm, zCm, elevationCm = 0, rotationDeg, ghost, lit = true, onPointerDown, onPointerOver, onPointerOut, furnitureId }: Props) {
  const { scene } = useGLTF(item.model.url);
  const object = useMemo(() => {
    const clone = scene.clone(true);
    if (ghost) {
      clone.traverse((o: Object3D) => {
        if (o instanceof Mesh) {
          const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m: Material) => {
            const c = m.clone();
            c.transparent = true;
            c.opacity = 0.55;
            c.depthWrite = false;
            return c;
          });
          o.material = Array.isArray(o.material) ? mats : mats[0]!;
        }
      });
    }
    if (item.isLight) {
      // Материалы файла общие для всех экземпляров: светильнику нужны свои, чтобы включаться по отдельности.
      clone.traverse((o: Object3D) => {
        if (o instanceof Mesh) o.material = Array.isArray(o.material) ? o.material.map((m: Material) => m.clone()) : o.material.clone();
      });
    }
    return clone;
  }, [scene, ghost, item.isLight]);

  useLayoutEffect(() => {
    if (!item.isLight) return;
    object.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        const std = m as { emissive?: { r: number; g: number; b: number }; emissiveIntensity?: number };
        if (std.emissive && std.emissive.r + std.emissive.g + std.emissive.b > 0) std.emissiveIntensity = lit ? 1 : 0;
      }
    });
  }, [object, item.isLight, lit]);

  useLayoutEffect(() => {
    if (furnitureId && !ghost && sceneProbe.modelShownAt[furnitureId] === undefined) {
      sceneProbe.modelShownAt[furnitureId] = performance.now();
    }
    object.traverse((o) => {
      if (o instanceof Mesh) {
        o.castShadow = !ghost;
        o.receiveShadow = !ghost;
      }
    });
  }, [object, ghost, furnitureId]);

  const [ox, oy, oz] = item.model.origin;
  const s = sceneScaleForCmPerUnit(item.model.cmPerUnit);
  return (
    <group
      position={[cmToScene(xCm), cmToScene(elevationCm), cmToScene(zCm)]}
      rotation={[0, (rotationDeg * Math.PI) / 180, 0]}
      onPointerDown={onPointerDown}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      userData={{ furnitureId }}
      name={furnitureId ? `furniture:${furnitureId}` : ghost ? 'ghost-furniture' : undefined}
    >
      <group rotation={[0, (item.model.yawDeg * Math.PI) / 180, 0]}>
        <group scale={s}>
          <primitive object={object} position={[-ox, -oy, -oz]} />
        </group>
      </group>
    </group>
  );
}

/** Заглушка на месте модели: контур по габаритам предмета (загрузка — акцент, сбой — красный). */
function Placeholder({ item, props, failed }: { item: CatalogItem; props: Props; failed: boolean }) {
  return (
    <group
      position={[cmToScene(props.xCm), cmToScene(props.elevationCm ?? 0), cmToScene(props.zCm)]}
      rotation={[0, (props.rotationDeg * Math.PI) / 180, 0]}
      onPointerDown={props.onPointerDown}
      onPointerOver={props.onPointerOver}
      onPointerOut={props.onPointerOut}
      userData={{ furnitureId: props.furnitureId }}
      name={props.furnitureId ? `placeholder:${props.furnitureId}` : 'placeholder'}
    >
      <mesh position={[0, cmToScene(item.heightCm / 2), 0]}>
        <boxGeometry args={[cmToScene(item.widthCm), cmToScene(item.heightCm), cmToScene(item.depthCm)]} />
        <meshBasicMaterial color={failed ? '#d64545' : '#7d8aa6'} transparent opacity={failed ? 0.45 : 0.25} depthWrite={false} wireframe={!failed} />
      </mesh>
    </group>
  );
}

class ModelBoundary extends Component<{ item: CatalogItem; props: Props; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    useModelLoad.getState().markFailed(this.props.item.model.url, this.props.item.name);
  }
  override render() {
    return this.state.failed ? <Placeholder item={this.props.item} props={this.props.props} failed /> : this.props.children;
  }
}

/**
 * Предмет с загрузкой по требованию: пока файл идёт — контурная заглушка; при ошибке — красная заглушка
 * и запись в `useModelLoad` (кнопка «Повторить» в каталоге). Файл модели запрашивается один раз на URL.
 */
export function FurnitureSlot(props: Props) {
  const attempt = useModelLoad((s) => s.attempt[props.item.model.url] ?? 0);
  return (
    <ModelBoundary key={attempt} item={props.item} props={props}>
      <Suspense fallback={<Placeholder item={props.item} props={props} failed={false} />}>
        <FurnitureModel {...props} />
      </Suspense>
    </ModelBoundary>
  );
}
