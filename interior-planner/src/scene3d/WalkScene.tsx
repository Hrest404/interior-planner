import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Mesh, PerspectiveCamera } from 'three';
import { catalogById } from '../catalog/catalog';
import { isTextEntryTarget } from '../commands/hotkeys';
import { roomClearRect } from '../domain/rooms';
import { cmToScene } from '../domain/units';
import { buildObstacles, doorLeaves, EYE_HEIGHT_CM, JUMP_SPEED_CM_S, moveWithCollisions, nearestDoor, stepJump, type DoorLeaf } from '../geometry/walk';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { isLampOn, useLightStore } from '../store/lightStore';
import { useUiStore } from '../store/uiStore';
import { useWalkStore } from '../store/walkStore';
import { FurnitureSlot } from './FurnitureModel';
import { sceneFrame } from './frame';
import { outsideColliders, outsideLayout } from './outsideLayout';
import { RoomShell } from './RoomShell';
import { sceneProbe } from './sceneProbe';

const WALK_SPEED_CM_S = 150;
const RUN_FACTOR = 2;
const TURN_RAD_S = 1.8;
const MOUSE_SENS = 0.0022;
const MAX_PITCH = 1.25;
const WALK_FOV = 70;
const DOOR_COLOR = '#8b6b4a';
const DOOR_THICKNESS_CM = 4;
/** Скорость открывания створки: доля полного хода (90°) в секунду. */
const DOOR_SPEED = 1.6;
/** Разгон и торможение: насколько быстро скорость догоняет нажатые клавиши, 1/с. */
const ACCEL = 11;
/** Сглаживание обзора: камера догоняет мышь за ~30 мс — без дрожи от неровных событий мыши. */
const LOOK_SMOOTH = 32;
/** Плавный ход створки: медленный старт и мягкая остановка. */
const ease = (t: number) => t * t * (3 - 2 * t);

/** Поставить створку: t = 0 — закрыта, 1 — открыта на 90° в сторону открывания. */
function poseLeaf(mesh: Mesh, leaf: DoorLeaf, t: number): void {
  const a = (t * Math.PI) / 2;
  const dx = leaf.closedDir[0] * Math.cos(a) + leaf.openDir[0] * Math.sin(a);
  const dz = leaf.closedDir[1] * Math.cos(a) + leaf.openDir[1] * Math.sin(a);
  mesh.position.set(cmToScene(leaf.hinge[0] + (dx * leaf.widthCm) / 2), cmToScene(leaf.heightCm / 2), cmToScene(leaf.hinge[1] + (dz * leaf.widthCm) / 2));
  mesh.rotation.set(0, Math.atan2(-dz, dx), 0);
}

/** Створка двери в «Прогулке»: открывается и закрывается плавно по клавише E. */
function DoorLeafMesh({ leaf }: { leaf: DoorLeaf }) {
  const ref = useRef<Mesh>(null);
  const t = useRef(0);
  useFrame((_, delta) => {
    const target = useWalkStore.getState().openDoors.has(leaf.id) ? 1 : 0;
    const step = Math.min(delta, 0.05) * DOOR_SPEED;
    t.current = target > t.current ? Math.min(target, t.current + step) : Math.max(target, t.current - step);
    if (ref.current) poseLeaf(ref.current, leaf, ease(t.current));
  });
  return (
    <mesh ref={ref} name={`door-leaf:${leaf.id}`} castShadow receiveShadow>
      <boxGeometry args={[cmToScene(leaf.widthCm - 2), cmToScene(leaf.heightCm - 1), cmToScene(DOOR_THICKNESS_CM)]} />
      <meshStandardMaterial color={DOOR_COLOR} roughness={0.6} />
    </mesh>
  );
}

/**
 * Вся квартира в 3D (задача 24.2, D-17): пол, стены, створки дверей (открываются клавишей E), потолки,
 * окна, мебель и отделка всех комнат. Это единственный режим, где в 3D больше одной комнаты.
 */
export function WalkContent() {
  const apartment = useProjectStore(selectApartment);
  const roomOff = useLightStore((s) => s.roomOff);
  const lampOff = useLightStore((s) => s.lampOff);
  const leaves = useMemo(() => (apartment ? doorLeaves(apartment) : []), [apartment]);
  if (!apartment) return null;
  return (
    <>
      {Object.values(apartment.rooms).map((room) => (
        <RoomShell key={room.id} apartment={apartment} room={room} walk />
      ))}
      {leaves.map((leaf) => (
        <DoorLeafMesh key={leaf.id} leaf={leaf} />
      ))}
      {Object.values(apartment.furniture).map((f) => {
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
          />
        );
      })}
    </>
  );
}

/** Камера прогулки: угол обзора и порядок поворота; возвращает функцию восстановления угла обзора. */
function setWalkCamera(cam: PerspectiveCamera): () => void {
  const prevFov = cam.fov;
  cam.fov = WALK_FOV;
  cam.near = 0.05;
  cam.far = 400;
  cam.updateProjectionMatrix();
  cam.rotation.order = 'YXZ';
  return () => {
    cam.fov = prevFov;
    cam.updateProjectionMatrix();
  };
}

/**
 * Управление от первого лица (24.1): камера на высоте глаз 160 см; W A S D и стрелки вверх и вниз —
 * движение, стрелки влево и вправо — поворот, мышь — обзор (клик по сцене захватывает курсор;
 * без захвата — обзор с зажатой левой кнопкой), Shift — быстрее, пробел — прыжок, E — открыть или
 * закрыть ближайшую дверь. Шаг считается по времени кадра, столкновения — `moveWithCollisions`
 * (стены, закрытые двери, мебель; на улице — дома, деревья и край земли). Через открытую входную
 * дверь можно выйти на улицу. Выход из прогулки — Esc (или выход из полноэкранного режима) и кнопка;
 * проект при ходьбе не меняется.
 */
export function WalkControls() {
  const { camera, gl } = useThree();
  const apartment = useProjectStore(selectApartment);
  const openDoors = useWalkStore((s) => s.openDoors);
  const world = useMemo(() => {
    const frame = sceneFrame(apartment, null, true);
    const layout = outsideLayout(frame.half);
    const centerCm: [number, number] = [frame.center[0] * 100, frame.center[2] * 100];
    return { centerCm, polys: outsideColliders(layout, centerCm), limitCm: layout.groundRadius * 100 - 200 };
  }, [apartment]);
  const leaves = useMemo(() => (apartment ? doorLeaves(apartment) : []), [apartment]);
  const roomRects = useMemo(
    () => (apartment ? Object.values(apartment.rooms).map((r) => roomClearRect(apartment, r)).flatMap((r) => (r.ok ? [r.value] : [])) : []),
    [apartment],
  );
  const obstacles = useMemo(
    () => (apartment ? buildObstacles(apartment, (id) => catalogById[id], openDoors, world.polys) : { rects: [], polys: [] }),
    [apartment, openDoors, world],
  );
  // yaw/pitch — куда смотрит игрок (мышь, клавиши); viewYaw/viewPitch — сглаженный взгляд камеры; vx/vz — скорость, см/с.
  const state = useRef({ x: 0, z: 0, yaw: 0, pitch: 0, viewYaw: 0, viewPitch: 0, vx: 0, vz: 0, jump: 0, vy: 0, keys: new Set<string>() });
  const live = useRef({ obstacles, world, leaves, roomRects });
  useEffect(() => {
    live.current = { obstacles, world, leaves, roomRects };
  }, [obstacles, world, leaves, roomRects]);

  // Старт: центр активной комнаты, взгляд в сторону центра квартиры.
  useEffect(() => {
    const a = selectApartment(useProjectStore.getState());
    const roomId = useUiStore.getState().activeRoomId;
    const room = a && roomId ? a.rooms[roomId] : undefined;
    const clear = a && room ? roomClearRect(a, room) : null;
    const s = state.current;
    if (clear?.ok) {
      s.x = (clear.value.x0 + clear.value.x1) / 2;
      s.z = (clear.value.z0 + clear.value.z1) / 2;
    }
    let cx = s.x;
    let cz = s.z;
    if (a) {
      const all = Object.values(a.rooms).map((r) => roomClearRect(a, r)).filter((r) => r.ok);
      if (all.length) {
        cx = all.reduce((m, r) => m + (r.value.x0 + r.value.x1) / 2, 0) / all.length;
        cz = all.reduce((m, r) => m + (r.value.z0 + r.value.z1) / 2, 0) / all.length;
      }
    }
    // Направление взгляда (−sin yaw, −cos yaw) к центру квартиры; если мы в центре — на север.
    const dx = cx - s.x;
    const dz = cz - s.z;
    s.yaw = Math.hypot(dx, dz) > 50 ? Math.atan2(-dx, -dz) : 0;
    s.pitch = 0;
    s.viewYaw = s.yaw;
    s.viewPitch = 0;
    s.vx = 0;
    s.vz = 0;
    s.jump = 0;
    s.vy = 0;
    useWalkStore.getState().reset();
    const restore = setWalkCamera(camera as PerspectiveCamera);
    // Выход из полноэкранного режима (Esc браузера) завершает прогулку.
    const onFullscreen = () => {
      if (!document.fullscreenElement) useUiStore.getState().setWalking(false);
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    sceneProbe.walkTeleport = (x, z, yaw) => {
      s.x = x;
      s.z = z;
      s.yaw = yaw;
      s.viewYaw = yaw;
      s.vx = 0;
      s.vz = 0;
    };
    sceneProbe.walkState = () => ({ x: s.x, z: s.z, jump: s.jump, yaw: s.yaw });
    return () => {
      sceneProbe.walkTeleport = null;
      sceneProbe.walkState = null;
      restore();
      document.removeEventListener('fullscreenchange', onFullscreen);
      if (document.pointerLockElement === gl.domElement) document.exitPointerLock();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      useWalkStore.getState().reset();
    };
  }, [camera, gl]);

  useEffect(() => {
    const s = state.current;
    const el = gl.domElement;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextEntryTarget(e.target)) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        useUiStore.getState().setWalking(false);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat && s.jump === 0) s.vy = JUMP_SPEED_CM_S;
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        if (e.repeat) return;
        const door = nearestDoor(live.current.leaves, s.x, s.z);
        if (door) useWalkStore.getState().toggleDoor(door.id);
        return;
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
        e.preventDefault();
        s.keys.add(e.code);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      // Пробел не должен «нажать» кнопку, оставшуюся в фокусе.
      if (e.code === 'Space') e.preventDefault();
      s.keys.delete(e.code);
    };
    const onBlur = () => s.keys.clear();
    const look = (dx: number, dy: number) => {
      s.yaw -= dx * MOUSE_SENS;
      s.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, s.pitch - dy * MOUSE_SENS));
    };
    const onMove = (e: PointerEvent) => {
      if (document.pointerLockElement === el || (e.buttons & 1) === 1) look(e.movementX, e.movementY);
    };
    const onClick = () => {
      if (document.pointerLockElement !== el) void el.requestPointerLock?.();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('click', onClick);
    };
  }, [gl]);

  useFrame((_, delta) => {
    const s = state.current;
    const dt = Math.min(delta, 0.05);
    const k = s.keys;
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    s.yaw += turn * TURN_RAD_S * dt;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    // Желаемая скорость по клавишам; фактическая плавно догоняет её (разгон и торможение без рывка).
    let tx = 0;
    let tz = 0;
    if (fwd !== 0 || side !== 0) {
      const len = Math.hypot(fwd, side);
      const speed = WALK_SPEED_CM_S * (k.has('ShiftLeft') || k.has('ShiftRight') ? RUN_FACTOR : 1);
      const sy = Math.sin(s.yaw);
      const cy = Math.cos(s.yaw);
      // Вперёд — (−sin yaw, −cos yaw), вправо — (cos yaw, −sin yaw).
      tx = ((-sy * fwd + cy * side) / len) * speed;
      tz = ((-cy * fwd - sy * side) / len) * speed;
    }
    const blend = 1 - Math.exp(-ACCEL * dt);
    s.vx += (tx - s.vx) * blend;
    s.vz += (tz - s.vz) * blend;
    if (Math.hypot(s.vx, s.vz) < 0.5 && tx === 0 && tz === 0) {
      s.vx = 0;
      s.vz = 0;
    }
    if (s.vx !== 0 || s.vz !== 0) {
      const { obstacles: o, world: w } = live.current;
      const p = moveWithCollisions(o, { x: s.x, z: s.z }, s.vx * dt, s.vz * dt);
      // Край земли: дальше мира не уйти.
      const ox = p.x - w.centerCm[0];
      const oz = p.z - w.centerCm[1];
      const r = Math.hypot(ox, oz);
      const nx = r > w.limitCm ? w.centerCm[0] + (ox / r) * w.limitCm : p.x;
      const nz = r > w.limitCm ? w.centerCm[1] + (oz / r) * w.limitCm : p.z;
      // Упёрлись — скорость по фактическому смещению: игрок скользит вдоль стены, а не «копит» разгон.
      if (dt > 0) {
        s.vx = (nx - s.x) / dt;
        s.vz = (nz - s.z) / dt;
      }
      s.x = nx;
      s.z = nz;
    }
    if (s.jump > 0 || s.vy > 0) {
      const j = stepJump(s.jump, s.vy, dt);
      s.jump = j.heightCm;
      s.vy = j.speedCmS;
    }
    camera.position.set(cmToScene(s.x), cmToScene(EYE_HEIGHT_CM + s.jump), cmToScene(s.z));
    const look = 1 - Math.exp(-LOOK_SMOOTH * dt);
    s.viewYaw += (s.yaw - s.viewYaw) * look;
    s.viewPitch += (s.pitch - s.viewPitch) * look;
    camera.rotation.set(s.viewPitch, s.viewYaw, 0, 'YXZ');
    const ws = useWalkStore.getState();
    ws.setCell(cmToScene(s.x), cmToScene(s.z));
    ws.setNearDoor(nearestDoor(live.current.leaves, s.x, s.z)?.id ?? null);
    ws.setOutside(!live.current.roomRects.some((r) => s.x > r.x0 - 20 && s.x < r.x1 + 20 && s.z > r.z0 - 20 && s.z < r.z1 + 20));
  });

  return null;
}
