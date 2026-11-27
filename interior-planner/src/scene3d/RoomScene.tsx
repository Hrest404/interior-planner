import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Box3, NeutralToneMapping, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { catalogById } from '../catalog/catalog';
import { roomClearRect } from '../domain/rooms';
import { roomShell } from '../geometry/roomWalls';
import { cmToScene, sceneToCm } from '../domain/units';
import { localToWorld } from '../geometry/placement';
import { startMoveDrag, startRotateDrag, useDragStore } from '../interaction/drag';
import { registerView } from '../interaction/pointerRegistry';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { isLampOn, useLightStore } from '../store/lightStore';
import { useUiStore } from '../store/uiStore';
import { themeColors } from '../ui/theme';
import { FurnitureSlot } from './FurnitureModel';
import { Lighting } from './Lighting';
import { OutsideWorld } from './OutsideWorld';
import { RoomLights } from './RoomLights';
import { WalkContent, WalkControls } from './WalkScene';
import { registerSceneSource } from '../render/sceneSource';
import { RoomShell } from './RoomShell';
import { sceneProbe } from './sceneProbe';

const FLOOR = new Plane(new Vector3(0, 1, 0), 0);

/** Луч из экранной точки на плоскость пола y = 0 → см проекта. Используется для переноса в 3D. */
function SceneRegistrar() {
  const { camera, gl, scene } = useThree();
  useEffect(() => {
    sceneProbe.raw = () => scene;
    sceneProbe.measure = (furnitureId) => {
      const obj = scene.getObjectByName(`furniture:${furnitureId}`);
      if (!obj) return null;
      const box = new Box3().setFromObject(obj);
      if (box.isEmpty()) return null;
      const s = box.getSize(new Vector3());
      return [sceneToCm(s.x), sceneToCm(s.y), sceneToCm(s.z)];
    };
    const unregisterSource = registerSceneSource(() => ({ scene, camera, width: gl.domElement.clientWidth, height: gl.domElement.clientHeight }));
    const ray = new Raycaster();
    const ndc = new Vector2();
    const hit = new Vector3();
    sceneProbe.project = (xCm, zCm, yCm = 0) => {
      const r = gl.domElement.getBoundingClientRect();
      const v = new Vector3(cmToScene(xCm), cmToScene(yCm), cmToScene(zCm)).project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    sceneProbe.cameraPosition = () => camera.position.toArray() as [number, number, number];
    sceneProbe.stats = () => ({
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      programs: gl.info.programs?.length ?? 0,
      programNames: (gl.info.programs ?? []).map((pr) => `${pr.name}#${pr.cacheKey.length}`),
      meshes: (() => {
        let n = 0;
        scene.traverse((o) => {
          if ((o as { isMesh?: boolean }).isMesh) n += 1;
        });
        return n;
      })(),
    });
    sceneProbe.shell = () => {
      const out: { name: string; visible: boolean }[] = [];
      scene.traverse((o) => {
        if (o.name.startsWith('wall-side:') || o.name.startsWith('floor:')) out.push({ name: o.name, visible: o.visible });
      });
      return out;
    };
    sceneProbe.count = (prefix) => {
      let n = 0;
      scene.traverse((o) => {
        if (o.name.startsWith(prefix)) n += 1;
      });
      return n;
    };
    sceneProbe.pose = (furnitureId) => {
      const o = scene.getObjectByName(`furniture:${furnitureId}`);
      if (!o) return null;
      return { xCm: sceneToCm(o.position.x), yCm: sceneToCm(o.position.y), zCm: sceneToCm(o.position.z), rotationDeg: (o.rotation.y * 180) / Math.PI };
    };
    sceneProbe.surfaceUv = (groupName) => {
      const g = scene.getObjectByName(groupName);
      const out: { wallId: string | null; materialId: string | null; lenCm: number; heightCm: number; uSpan: number; vSpan: number }[] = [];
      g?.children.forEach((ch) => {
        const d = ch.userData as { innerFace?: number; wallId?: string | null; materialId?: string | null; lenCm?: number; heightCm?: number };
        const geo = (ch as { geometry?: { attributes: { uv?: { getX(i: number): number; getY(i: number): number } } } }).geometry;
        if (d.innerFace === undefined || !geo?.attributes.uv) return;
        const us: number[] = [];
        const vs: number[] = [];
        for (let i = d.innerFace * 4; i < d.innerFace * 4 + 4; i++) {
          us.push(geo.attributes.uv.getX(i));
          vs.push(geo.attributes.uv.getY(i));
        }
        out.push({
          wallId: d.wallId ?? null,
          materialId: d.materialId ?? null,
          lenCm: d.lenCm ?? 0,
          heightCm: d.heightCm ?? 0,
          uSpan: Math.max(...us) - Math.min(...us),
          vSpan: Math.max(...vs) - Math.min(...vs),
        });
      });
      return out;
    };
    sceneProbe.wallBoxes = (groupName) => {
      const g = scene.getObjectByName(groupName);
      const boxes: [number, number, number, number, number, number][] = [];
      g?.children.forEach((ch) => {
        if (ch.name.startsWith('door:') || ch.name.startsWith('window:')) return;
        const b = new Box3().setFromObject(ch);
        boxes.push([sceneToCm(b.min.x), sceneToCm(b.min.y), sceneToCm(b.min.z), sceneToCm(b.max.x), sceneToCm(b.max.y), sceneToCm(b.max.z)]);
      });
      return boxes;
    };
    sceneProbe.doorScreen = (openingId) => {
      const o = scene.getObjectByName(`door:${openingId}`);
      if (!o) return null;
      const r = gl.domElement.getBoundingClientRect();
      const v = new Vector3();
      new Box3().setFromObject(o).getCenter(v);
      v.project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    const unregisterView = registerView('scene', {
      element: () => gl.domElement,
      toCm: (clientX, clientY) => {
        const r = gl.domElement.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        if (!ray.ray.intersectPlane(FLOOR, hit)) return null;
        return { xCm: sceneToCm(hit.x), zCm: sceneToCm(hit.z) };
      },
    });
    return () => {
      unregisterView();
      unregisterSource();
    };
  }, [camera, gl, scene]);
  return null;
}

function RoomContent() {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const drag = useDragStore((s) => s.drag);
  const room = apartment && activeRoomId ? apartment.rooms[activeRoomId] : undefined;
  const selection = useUiStore((s) => s.selection);
  const hoverId = useUiStore((s) => s.hoverId);
  const roomOff = useLightStore((s) => s.roomOff);
  const lampOff = useLightStore((s) => s.lampOff);
  if (!apartment || !room) return null;
  const furniture = Object.values(apartment.furniture).filter((f) => f.roomId === room.id && f.id !== drag?.instanceId);
  const dragItem = drag && drag.view !== null ? catalogById[drag.catalogItemId] : undefined;

  return (
    <>
      <RoomShell apartment={apartment} room={room} />
      {furniture.map((f) => {
        const item = catalogById[f.catalogItemId];
        if (!item) return null;
        return (
          <FurnitureSlot
              key={f.id}
              item={item}
              furnitureId={f.id}
              lit={isLampOn({ roomOff, lampOff }, f.roomId, f.id)}
              xCm={f.xCm}
              zCm={f.zCm}
              elevationCm={f.elevationCm}
              rotationDeg={f.rotationDeg}
              onPointerDown={(e) => {
                if (e.button !== 0 || useDragStore.getState().drag) return;
                e.stopPropagation();
                startMoveDrag(f.id, e.nativeEvent.clientX, e.nativeEvent.clientY);
              }}
              onPointerOver={(e) => {
                if (useDragStore.getState().drag) return;
                e.stopPropagation();
                useUiStore.getState().setHover(f.id);
              }}
              onPointerOut={() => {
                if (useUiStore.getState().hoverId === f.id) useUiStore.getState().setHover(null);
              }}
            />
        );
      })}
      {furniture.map((f) => {
        const item = catalogById[f.catalogItemId];
        const selected = selection?.kind === 'furniture' && selection.id === f.id;
        const hovered = hoverId === f.id && !selected && !drag;
        if (!item || (!selected && !hovered)) return null;
        return (
          <group key={`sel-${f.id}`}>
          <mesh
            name={selected ? 'selection-ring' : 'hover-ring'}
            position={[cmToScene(f.xCm), 0.004, cmToScene(f.zCm)]}
            rotation={[-Math.PI / 2, 0, (f.rotationDeg * Math.PI) / 180]}
            raycast={() => null}
          >
            <planeGeometry args={[cmToScene(item.widthCm + 8), cmToScene(item.depthCm + 8)]} />
            <meshBasicMaterial color={themeColors.accent} transparent opacity={selected ? 0.4 : 0.18} depthWrite={false} />
          </mesh>
          {selected && !drag && item.mount !== 'wall' && (
            // Кольцо поворота вокруг предмета (SPEC §11.1): тянуть по кругу, привязка 15°, Alt — свободно.
            <mesh
              name="rotate-ring"
              position={[cmToScene(f.xCm), 0.006, cmToScene(f.zCm)]}
              rotation={[-Math.PI / 2, 0, 0]}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                startRotateDrag(f.id);
              }}
            >
              <ringGeometry args={[cmToScene(Math.hypot(item.widthCm, item.depthCm) / 2 + 14), cmToScene(Math.hypot(item.widthCm, item.depthCm) / 2 + 24), 48]} />
              <meshBasicMaterial color={themeColors.accent} transparent opacity={0.75} depthWrite={false} />
            </mesh>
          )}
          </group>
        );
      })}
      {drag && dragItem && (
        <>
          <FurnitureSlot item={dragItem} xCm={drag.xCm} zCm={drag.zCm} elevationCm={drag.elevationCm} rotationDeg={drag.rotationDeg} ghost />
          {dragItem.colliders.map((box, i) => {
            const c = localToWorld(box.xCm, box.zCm, drag.xCm, drag.zCm, drag.rotationDeg);
            return (
              <mesh
                key={i}
                position={[cmToScene(c.xCm), 0.005, cmToScene(c.zCm)]}
                rotation={[-Math.PI / 2, 0, (drag.rotationDeg * Math.PI) / 180]}
                raycast={() => null}
              >
                <planeGeometry args={[cmToScene(box.widthCm), cmToScene(box.depthCm)]} />
                <meshBasicMaterial
                  color={drag.result?.valid ? themeColors.success : themeColors.danger}
                  transparent
                  opacity={0.45}
                  depthWrite={false}
                />
              </mesh>
            );
          })}
        </>
      )}
    </>
  );
}

/**
 * Начальная камера комнаты (SPEC §10.2): со стороны, противоположной двери, через которую
 * вошли (иначе — входной или первой двери комнаты), чтобы дверь была видна; расстояние
 * пропорционально размеру комнаты. Ближние стены при этом скрыты автоматически.
 * Перекадрирование — при смене комнаты, двери входа и по кнопке «Сбросить вид».
 */
function CameraFraming() {
  const { camera } = useThree();
  useEffect(() => {
    const frame = () => {
      const { activeRoomId, focusDoorId } = useUiStore.getState();
      const a = selectApartment(useProjectStore.getState());
      const room = a && activeRoomId ? a.rooms[activeRoomId] : undefined;
      const shell = a && room ? roomShell(a, room) : null;
      if (!shell) return;
      const f = shell.floor;
      const w = cmToScene(f.x1 - f.x0);
      const d = cmToScene(f.z1 - f.z0);
      const cx = cmToScene((f.x0 + f.x1) / 2);
      const cz = cmToScene((f.z0 + f.z1) / 2);
      const doors = shell.sides.flatMap((side) => side.holes.filter((h) => h.kind === 'door').map((h) => ({ side, h })));
      const pick = doors.find((x) => x.h.openingId === focusDoorId) ?? doors.find((x) => x.h.openingId === 'entrance') ?? doors[0];
      // Направление «в комнату» от стены с дверью; без двери — прежний общий ракурс.
      let inward = new Vector3(-0.55, 0, -0.85);
      let lateral = new Vector3(0, 0, 0);
      if (pick) {
        inward = pick.side.horizontal ? new Vector3(0, 0, pick.side.inwardSign) : new Vector3(pick.side.inwardSign, 0, 0);
        // Сдвиг вбок, чтобы смотреть не строго вдоль оси: в сторону от центра двери к центру комнаты.
        const doorMid = (pick.h.lo + pick.h.hi) / 2;
        const center = pick.side.horizontal ? (f.x0 + f.x1) / 2 : (f.z0 + f.z1) / 2;
        const dir = doorMid < center ? 1 : -1;
        lateral = pick.side.horizontal ? new Vector3(dir, 0, 0) : new Vector3(0, 0, dir);
      }
      // От центра комнаты — к камере: дальше от двери (по направлению «в комнату») и немного вбок.
      const dist = Math.hypot(w, d) * 1.45 + 1.5;
      const from = inward.clone().multiplyScalar(0.85).add(lateral.multiplyScalar(0.4)).normalize();
      camera.position.set(cx + from.x * dist, dist * 0.62, cz + from.z * dist);
      camera.lookAt(cx, 0.6, cz);
    };
    frame();
    const floorKey = () => {
      const a = selectApartment(useProjectStore.getState());
      const id = useUiStore.getState().activeRoomId;
      const room = a && id ? a.rooms[id] : undefined;
      const f = a && room ? roomShell(a, room)?.floor : undefined;
      return f ? `${id}:${f.x0},${f.x1},${f.z0},${f.z1}` : '';
    };
    let lastKey = floorKey();
    const unUi = useUiStore.subscribe((s, prev) => {
      if (s.activeRoomId !== prev.activeRoomId || s.focusDoorId !== prev.focusDoorId || s.cameraResetTick !== prev.cameraResetTick) {
        frame();
        lastKey = floorKey();
      }
    });
    // Размер активной комнаты изменился (отмена или повтор изменения геометрии): камера не должна оказаться внутри.
    const unProject = useProjectStore.subscribe(() => {
      const key = floorKey();
      if (key !== lastKey) {
        lastKey = key;
        frame();
      }
    });
    return () => {
      unUi();
      unProject();
    };
  }, [camera]);
  return null;
}

function Controls() {
  const dragging = useDragStore((s) => s.drag !== null);
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const room = apartment && activeRoomId ? apartment.rooms[activeRoomId] : undefined;
  const clear = apartment && room ? roomClearRect(apartment, room) : null;
  const target: [number, number, number] = clear?.ok
    ? [cmToScene((clear.value.x0 + clear.value.x1) / 2), 0.6, cmToScene((clear.value.z0 + clear.value.z1) / 2)]
    : [0, 0, 0];
  return <OrbitControls makeDefault enableDamping={false} enabled={!dragging} target={target} maxPolarAngle={Math.PI / 2 - 0.05} minDistance={1} maxDistance={25} />;
}

export function RoomScene() {
  const walking = useUiStore((s) => s.walking);
  return (
    <Canvas
      shadows="percentage"
      gl={{ toneMapping: NeutralToneMapping, toneMappingExposure: 1, stencil: true }}
      camera={{ position: [7.2, 5.2, 8.4], fov: 45, near: 0.05, far: 400 }}
      onCreated={() => sceneProbe.markReady()}
      onPointerMissed={() => {
        if (!useDragStore.getState().drag) useUiStore.getState().select(null);
      }}
      data-testid="scene-canvas"
    >
      <color attach="background" args={[themeColors.bg]} />
      <Lighting />
      <OutsideWorld />
      <RoomLights walk={walking} />
      <SceneRegistrar />
      <CameraFraming />
      {walking ? <WalkContent /> : <RoomContent />}
      {walking ? <WalkControls /> : <Controls />}
    </Canvas>
  );
}
