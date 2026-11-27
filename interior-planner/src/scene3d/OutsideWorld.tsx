import { useEffect, useMemo, useRef } from 'react';
import {
  BackSide,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  EqualStencilFunc,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  SphereGeometry,
  type ShaderMaterial,
} from 'three';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useTimeStore } from '../store/timeStore';
import { useUiStore } from '../store/uiStore';
import { sceneFrame } from './frame';
import { bakeLandmarks, bakePanels } from './outsideMeshes';
import { outsideLayout, rng } from './outsideLayout';
import { facadeTextures } from './outsideTextures';
import { timeState } from './timeOfDay';

/**
 * Внешний мир за окнами — Ташкент (задача 20.3, D-12): небо с солнцем, луной и звёздами, земля,
 * двор с тополями, кольцевая дорога, чинары, панельные дома с окнами (ночью часть окон горит),
 * мечеть с бирюзовым куполом, телебашня и горы Чимгана. Всё процедурное, без файлов.
 * В редакторе мир виден только через окна: окна рисуют в буфер трафарета (см. RoomShell, `windowMask`),
 * а материалы мира рисуются только там, где трафарет равен 1. Мир центрируется на активной комнате.
 * В «Прогулке» мир виден целиком: через окна, открытую входную дверь и на улице; земля на уровне пола.
 */
export const WORLD_STENCIL = { stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc } as const;
const NO_STENCIL = { stencilWrite: false } as const;
type Stencil = typeof WORLD_STENCIL | typeof NO_STENCIL;

const lookAtCenter = (o: Object3D) => o.lookAt(0, 0, 0);
const SKY_FRAGMENT = `
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 ground;
varying vec3 vDir;
void main() {
  float y = vDir.y;
  vec3 c = y > 0.0 ? mix(horizon, top, pow(y, 0.55)) : mix(horizon, ground, smoothstep(0.0, 0.25, -y));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;
const ORDER = -5;
/** Уровень земли: в прогулке — у пола квартиры, в редакторе — чуть ниже (вид из окна). */
const walkingGround = (walking: boolean) => (walking ? -0.02 : -0.4);
/** Объекты мира не участвуют в выборе мышью. */
const nr = () => null;

// Общие геометрии: объявлены вне компонента, чтобы не пересоздаваться при перерисовке.
const TRUNK_GEO = new CylinderGeometry(0.5, 0.6, 1, 7);
const CHINAR_GEO = new IcosahedronGeometry(1, 1);
const POPLAR_GEO = new SphereGeometry(1, 10, 8);
const MOUNTAIN_GEO = new ConeGeometry(1, 1, 7);

/** Часть сцены для отрисовки экземплярами: положение, масштаб, поворот, цвет. */
interface Part {
  p: [number, number, number];
  s: [number, number, number];
  rot: number;
  color: string;
}

function Parts({ items, geometry, stencil, roughness = 1 }: { items: Part[]; geometry: BufferGeometry; stencil: Stencil; roughness?: number }) {
  const ref = useRef<InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new Object3D();
    const c = new Color();
    items.forEach((it, i) => {
      o.position.set(...it.p);
      o.rotation.set(0, it.rot, 0);
      o.scale.set(...it.s);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(it.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items]);
  if (items.length === 0) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[geometry, undefined, items.length]} renderOrder={ORDER + 1} frustumCulled={false} raycast={() => null}>
      <meshStandardMaterial roughness={roughness} {...stencil} />
    </instancedMesh>
  );
}

/**
 * Все панельные дома — один вызов отрисовки: фасад с окнами и лоджиями, цвет дома в вершинах;
 * ночью часть окон горит (карта свечения).
 */
function Panels({ geometry, stencil, glow }: { geometry: BufferGeometry; stencil: Stencil; glow: number }) {
  const { map, glow: glowMap } = facadeTextures();
  return (
    <mesh name="outside-panels" geometry={geometry} renderOrder={ORDER + 1} raycast={nr} frustumCulled={false}>
      <meshStandardMaterial vertexColors map={map} emissiveMap={glowMap} emissive="#ffffff" emissiveIntensity={glow} roughness={0.9} {...stencil} />
    </mesh>
  );
}

export function OutsideWorld() {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const hour = useTimeStore((s) => s.hour);
  const st = useMemo(() => timeState(hour), [hour]);
  const walking = useUiStore((s) => s.walking);
  const [cx, , cz] = useMemo(() => sceneFrame(apartment, activeRoomId, walking).center, [apartment, activeRoomId, walking]);
  const apartmentRadius = useMemo(() => sceneFrame(apartment, null, true).half, [apartment]);
  const layout = useMemo(() => outsideLayout(apartmentRadius), [apartmentRadius]);
  const { skyRadius, groundRadius } = layout;
  // Дома, мечеть и башня запечены в две геометрии (два вызова отрисовки вместо десятков).
  const panels = useMemo(() => bakePanels(layout.buildings, walkingGround(walking)), [layout, walking]);
  const landmarks = useMemo(() => bakeLandmarks(layout, walkingGround(walking)), [layout, walking]);
  useEffect(() => () => panels?.dispose(), [panels]);
  useEffect(() => () => landmarks?.dispose(), [landmarks]);
  const stencil: Stencil = walking ? NO_STENCIL : WORLD_STENCIL;
  const groundY = walkingGround(walking);
  // Окна домов загораются в сумерках; шаг 0,1 — материалы не обновляются на каждый сдвиг ползунка.
  const glow = Math.round(st.starsOpacity * 10) / 10;
  const sky = useRef<ShaderMaterial>(null);
  // Один объект униформ на всё время жизни: новый объект при перерисовке сбрасывал небо в белый цвет.
  const skyUniforms = useMemo(() => ({ top: { value: new Color() }, horizon: { value: new Color() }, ground: { value: new Color() } }), []);

  const stars = useMemo(() => {
    const r = rng(7);
    const pos: number[] = [];
    for (let i = 0; i < 450; i++) {
      const u = r();
      const v = r() * 0.95 + 0.05;
      const th = u * Math.PI * 2;
      const rad = Math.sqrt(1 - v * v);
      pos.push(Math.cos(th) * rad * skyRadius * 0.95, v * skyRadius * 0.95, Math.sin(th) * rad * skyRadius * 0.95);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    return g;
  }, [skyRadius]);

  const parts = useMemo(() => {
    const trunks: Part[] = [];
    const chinars: Part[] = [];
    const poplars: Part[] = [];
    for (const t of layout.trees) {
      const trunkH = t.kind === 'chinar' ? t.h * 0.45 : t.h * 0.3;
      trunks.push({ p: [t.x, groundY + trunkH / 2, t.z], s: [t.kind === 'chinar' ? 0.55 : 0.35, trunkH, t.kind === 'chinar' ? 0.55 : 0.35], rot: 0, color: t.kind === 'chinar' ? '#8a7f6e' : '#6b5a45' });
      if (t.kind === 'chinar') chinars.push({ p: [t.x, groundY + t.h - t.r * 0.8, t.z], s: [t.r, t.r * 0.82, t.r], rot: t.x, color: t.color });
      else poplars.push({ p: [t.x, groundY + t.h * 0.58, t.z], s: [t.r, t.h * 0.45, t.r], rot: 0, color: t.color });
    }
    const mountains: Part[] = [];
    const snow: Part[] = [];
    for (const m of layout.mountains) {
      const y0 = groundY - 3;
      mountains.push({ p: [m.x, y0 + m.h / 2, m.z], s: [m.r, m.h, m.r], rot: m.x, color: '#8e909d' });
      if (m.snow) snow.push({ p: [m.x, y0 + m.h * 0.85, m.z], s: [m.r * 0.31, m.h * 0.3, m.r * 0.31], rot: m.x, color: '#f3f5f9' });
    }
    return { trunks, chinars, poplars, mountains, snow };
  }, [layout, groundY]);

  useEffect(() => {
    const m = sky.current;
    if (!m) return;
    m.uniforms.top!.value.set(st.skyTop);
    m.uniforms.horizon!.value.set(st.skyHorizon);
    m.uniforms.ground!.value.set(st.ground);
  }, [st]);

  const sunPos: [number, number, number] = st.sunDir.map((v) => v * skyRadius * 0.9) as [number, number, number];
  const moonPos: [number, number, number] = st.moonDir.map((v) => v * skyRadius * 0.9) as [number, number, number];

  return (
    <group position={[cx, 0, cz]} name="outside-world" raycast={() => null}>
      <mesh renderOrder={ORDER} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[skyRadius, 32, 16]} />
        <shaderMaterial
          ref={sky}
          side={BackSide}
          depthWrite={false}
          toneMapped={false}
          fog={false}
          uniforms={skyUniforms}
          vertexShader="varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
          fragmentShader={SKY_FRAGMENT}
          {...stencil}
        />
      </mesh>
      {/*
        Солнце, луна, звёзды и огонь башни всегда в сцене, а не появляются по времени: иначе в сумерках
        браузер компилировал для них шейдеры прямо во время движения ползунка (зависание до секунды).
        Скрываются нулевым масштабом или прозрачностью.
      */}
      <mesh position={sunPos} scale={st.sunElevation > -0.08 ? 1 : 0} onUpdate={lookAtCenter} renderOrder={ORDER + 1} raycast={() => null}>
        <circleGeometry args={[3.4, 24]} />
        <meshBasicMaterial color={st.sunColor} toneMapped={false} depthWrite={false} {...stencil} />
      </mesh>
      <mesh position={moonPos} scale={st.sunElevation < 0.08 ? 1 : 0} onUpdate={lookAtCenter} renderOrder={ORDER + 1} raycast={() => null}>
        <circleGeometry args={[2.4, 24]} />
        <meshBasicMaterial color="#e8eeff" toneMapped={false} depthWrite={false} {...stencil} />
      </mesh>
      <points geometry={stars} renderOrder={ORDER + 1} frustumCulled={false} raycast={() => null}>
        <pointsMaterial color="#ffffff" size={2} sizeAttenuation={false} transparent opacity={st.starsOpacity} depthWrite={false} toneMapped={false} {...stencil} />
      </points>
      <mesh name="outside-ground" rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY, 0]} renderOrder={ORDER + 1} raycast={() => null} receiveShadow={walking}>
        <circleGeometry args={[groundRadius, 64]} />
        <meshStandardMaterial color={st.ground} roughness={1} {...stencil} />
      </mesh>
      <mesh name="outside-road" rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY + 0.01, 0]} renderOrder={ORDER + 1} raycast={() => null} receiveShadow={walking}>
        <ringGeometry args={[layout.road.inner, layout.road.outer, 96]} />
        <meshStandardMaterial color="#55565b" roughness={0.95} {...stencil} />
      </mesh>
      {panels && <Panels geometry={panels} stencil={stencil} glow={glow} />}
      {landmarks && (
        <mesh name="outside-landmarks" geometry={landmarks} renderOrder={ORDER + 1} raycast={nr} frustumCulled={false}>
          <meshStandardMaterial vertexColors roughness={0.6} {...stencil} />
        </mesh>
      )}
      <mesh
        name="outside-tower-light"
        geometry={POPLAR_GEO}
        position={[layout.tower.x, groundY + layout.tower.h + 0.3, layout.tower.z]}
        scale={st.starsOpacity > 0.2 ? 0.9 : 0}
        renderOrder={ORDER + 1}
        raycast={nr}
      >
        <meshBasicMaterial color="#ff3b2f" toneMapped={false} {...stencil} />
      </mesh>
      <Parts items={parts.mountains} geometry={MOUNTAIN_GEO} stencil={stencil} />
      <Parts items={parts.snow} geometry={MOUNTAIN_GEO} stencil={stencil} roughness={0.7} />
      <Parts items={parts.trunks} geometry={TRUNK_GEO} stencil={stencil} />
      <Parts items={parts.chinars} geometry={CHINAR_GEO} stencil={stencil} />
      <Parts items={parts.poplars} geometry={POPLAR_GEO} stencil={stencil} />
    </group>
  );
}
