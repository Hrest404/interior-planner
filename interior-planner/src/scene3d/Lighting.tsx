import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { PMREMGenerator, type DirectionalLight, type Scene, type Texture } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useTimeStore } from '../store/timeStore';
import { useUiStore } from '../store/uiStore';
import { sceneFrame } from './frame';
import { timeState } from './timeOfDay';

/**
 * Единое освещение интерактивного вида (задачи 16.1, 20.4).
 *
 * - Окружение: процедурная «комната-студия» (RoomEnvironment → PMREM), без файлов; даёт мягкое
 *   непрямое освещение и отражения для металла, стекла и лака. Интенсивность следует за временем суток.
 * - Ключевой свет: один направленный свет с тенями PCF — днём это солнце, ночью холодная луна (что
 *   из них ярче). Один источник вместо двух: на рассвете и закате число источников не меняется,
 *   поэтому шейдеры не пересобираются (рывок при движении ползунка времени), и строится одна карта
 *   теней вместо двух. Камера теней подгоняется под размер активной комнаты.
 *   Направление, цвет и сила — из модели времени суток (`timeState`); свет входит через окна,
 *   ночью без светильников комната тёмная.
 * - Заполняющий: полусфера, цвета и яркость по времени суток.
 * - Цветопередача: sRGB-вывод и нейтральное тональное отображение (на Canvas).
 */
export const LIGHTING = {
  shadowMapSize: 2048,
  shadowBias: -0.0004,
  shadowNormalBias: 0.02,
} as const;

/** Изменение сцены three.js вынесено из компонента: объект сцены принадлежит библиотеке, не React. */
function setSceneEnvironment(scene: Scene, texture: Texture | null, intensity?: number) {
  scene.environment = texture;
  if (intensity !== undefined) scene.environmentIntensity = intensity;
}

function Environment() {
  const { gl, scene } = useThree();
  const hour = useTimeStore((s) => s.hour);
  const intensity = useMemo(() => timeState(hour).environmentIntensity, [hour]);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const target = pmrem.fromScene(env, 0.04);
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    setSceneEnvironment(scene, target.texture);
    return () => {
      setSceneEnvironment(scene, prevEnv, prevIntensity);
      target.dispose();
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  useEffect(() => {
    setSceneEnvironment(scene, scene.environment, intensity);
  }, [scene, intensity]);
  return null;
}

function Key({ dir, color, intensity, center, half, mapSize, name }: {
  dir: [number, number, number];
  color: string;
  intensity: number;
  center: readonly [number, number, number];
  half: number;
  mapSize: number;
  name: string;
}) {
  const { scene } = useThree();
  const ref = useRef<DirectionalLight>(null);
  // Цель света должна быть в сцене, иначе её положение не учитывается в направлении и тенях.
  useEffect(() => {
    const light = ref.current;
    if (!light) return;
    light.target.position.set(center[0], 0, center[2]);
    scene.add(light.target);
    return () => {
      scene.remove(light.target);
    };
  }, [scene, center]);
  const dist = half * 2 + 6;
  return (
    <directionalLight
      ref={ref}
      name={name}
      color={color}
      intensity={intensity}
      position={[center[0] + dir[0] * dist, Math.max(dir[1], 0.05) * dist, center[2] + dir[2] * dist]}
      castShadow
      shadow-mapSize={[mapSize, mapSize]}
      shadow-camera-left={-half}
      shadow-camera-right={half}
      shadow-camera-top={half}
      shadow-camera-bottom={-half}
      shadow-camera-near={0.5}
      shadow-camera-far={dist * 2 + 10}
      shadow-bias={LIGHTING.shadowBias}
      shadow-normalBias={LIGHTING.shadowNormalBias}
    />
  );
}

export function Lighting() {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const hour = useTimeStore((s) => s.hour);
  const st = useMemo(() => timeState(hour), [hour]);
  const walking = useUiStore((s) => s.walking);
  const frame = useMemo(() => sceneFrame(apartment, activeRoomId, walking), [apartment, activeRoomId, walking]);
  const sunKey = st.sunIntensity >= st.moonIntensity;
  return (
    <>
      <Environment />
      {/* Свойства, а не args: при смене времени свет обновляется, а не пересоздаётся. */}
      <hemisphereLight color={st.ambientSky} groundColor={st.ambientGround} intensity={st.ambientIntensity} />
      <Key
        name={sunKey ? 'sun' : 'moon'}
        dir={sunKey ? st.sunDir : st.moonDir}
        color={sunKey ? st.sunColor : st.moonColor}
        intensity={sunKey ? st.sunIntensity : st.moonIntensity}
        center={frame.center}
        half={frame.half}
        mapSize={LIGHTING.shadowMapSize}
      />
    </>
  );
}
