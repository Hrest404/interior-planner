import { AlwaysStencilFunc, PlaneGeometry, ReplaceStencilOp } from 'three';
import { DEFAULT_FLOOR, floorById } from '../catalog/floors';
import { floorTexture, floorUv } from './floorTextures';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, type Group, type Material } from 'three';
import { materialById } from '../catalog/materials';
import { wallSurfaceKey, type Apartment, type Id, type Room } from '../domain/types';
import { cmToScene, sceneToCm } from '../domain/units';
import { useDragStore } from '../interaction/drag';
import { roomsOfWall } from '../domain/rooms';
import { pieceSegments, roomShell, wallPieces, type FinishPiece, type RoomSide } from '../geometry/roomWalls';
import { goThroughDoor } from '../store/navigation';
import { useUiStore } from '../store/uiStore';
import { themeColors } from '../ui/theme';
import { defaultWallMaterial, wallMaterial } from './wallMaterials';

const noRaycast = () => null;
const DOOR_COLOR = '#8b6b4a';
const DOOR_THICKNESS_CM = 4;

const sc = (v: number[]) => v.map(cmToScene) as [number, number, number];

/**
 * Индекс внутренней грани коробки (порядок граней BoxGeometry: +x, −x, +y, −y, +z, −z) и
 * направление «слева направо» для зрителя внутри комнаты, смотрящего на эту стену.
 */
function innerFace(side: RoomSide): { face: number; uSign: 1 | -1 } {
  switch (side.side) {
    case 'z0': return { face: 4, uSign: 1 };
    case 'z1': return { face: 5, uSign: -1 };
    case 'x0': return { face: 0, uSign: -1 };
    default: return { face: 1, uSign: 1 };
  }
}

/** Центр куска стены в сантиметрах проекта: x, y, z. */
function pieceCenter(piece: FinishPiece, side: RoomSide, thicknessCm: number = side.thicknessCm): [number, number, number] {
  const perp = side.faceCm - side.inwardSign * (thicknessCm / 2);
  const s = (piece.s0 + piece.s1) / 2;
  const y = (piece.y0 + piece.y1) / 2;
  return side.horizontal ? [s, y, perp] : [perp, y, s];
}

/**
 * Один кусок стены. Внутренняя грань получает материал своей поверхности; у обоев координаты
 * текстуры задаются в сантиметрах от угла стороны (u — вдоль стены, v — от пола), делённых на
 * размер повтора: рисунок не растягивается при изменении длины и продолжается между кусками.
 */
function WallPieceMesh({
  piece,
  side,
  roomId,
  materialId,
  live,
  thicknessCm,
  interactive,
}: {
  piece: FinishPiece;
  side: RoomSide;
  roomId: Id;
  materialId: Id | undefined;
  live(): boolean;
  /** Толщина куска: в «Прогулке» общая стена делится пополам между комнатами, чтобы грани не совпадали. */
  thicknessCm: number;
  /** В «Прогулке» щелчок по стене ничего не выбирает. */
  interactive: boolean;
}) {
  const def = materialId ? materialById[materialId] : undefined;
  const { face } = innerFace(side);
  const centerCm = pieceCenter(piece, side, thicknessCm);

  const geometry = useMemo(() => {
    const { uSign } = innerFace(side);
    const t = thicknessCm;
    const len = piece.s1 - piece.s0;
    const h = piece.y1 - piece.y0;
    const center = pieceCenter(piece, side, thicknessCm);
    const size = side.horizontal ? sc([len, h, t]) : sc([t, h, len]);
    const g = new BoxGeometry(size[0], size[1], size[2]);
    if (def?.repeatWidthCm && def.repeatHeightCm) {
      const pos = g.attributes.position!;
      const uv = g.attributes.uv!;
      const origin = uSign > 0 ? side.range[0] : side.range[1];
      for (let i = face * 4; i < face * 4 + 4; i++) {
        const wx = center[0] + sceneToCm(pos.getX(i));
        const wy = center[1] + sceneToCm(pos.getY(i));
        const wz = center[2] + sceneToCm(pos.getZ(i));
        const along = side.horizontal ? wx : wz;
        uv.setXY(i, (uSign * (along - origin)) / def.repeatWidthCm, wy / def.repeatHeightCm);
      }
      uv.needsUpdate = true;
    }
    // Две группы вместо шести: пять граней с материалом по умолчанию и внутренняя грань —
    // два вызова отрисовки на кусок стены вместо шести (BoxGeometry: по 6 индексов на грань).
    const index = g.getIndex()!;
    const all = Array.from(index.array);
    const inner = all.slice(face * 6, face * 6 + 6);
    const rest = all.filter((_, i) => i < face * 6 || i >= face * 6 + 6);
    g.setIndex([...rest, ...inner]);
    g.clearGroups();
    g.addGroup(0, rest.length, 0);
    g.addGroup(rest.length, inner.length, 1);
    return g;
  }, [piece, side, def, face, thicknessCm]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const materials = useMemo((): Material[] => [defaultWallMaterial, wallMaterial(materialId)], [materialId]);

  return (
    <mesh
      position={sc(centerCm)}
      geometry={geometry}
      material={materials}
      castShadow
      receiveShadow
      userData={{ wallId: piece.wallId, innerFace: face, lenCm: piece.s1 - piece.s0, heightCm: piece.y1 - piece.y0, materialId: materialId ?? null }}
      onPointerDown={(e) => {
        if (live()) e.stopPropagation(); // видимая стена закрывает предметы за ней
      }}
      onClick={(e) => {
        if (!interactive || !live() || !piece.wallId || useDragStore.getState().drag) return;
        e.stopPropagation();
        useUiStore.getState().select({ kind: 'surface', wallId: piece.wallId, roomId });
      }}
    />
  );
}

/**
 * Одна сторона комнаты: стена с настоящими отверстиями (простенки, перемычки, подоконные
 * участки), створки дверей и стёкла окон. Вся сторона — одна группа: когда камера снаружи
 * за этой стеной, скрываются и стена, и откосы проёмов, и створки (SPEC §10.2).
 * Скрытая группа не перехватывает выбор: обработчики проверяют видимость.
 */
function WallSide({
  side,
  roomId,
  heightCm,
  surfaceMaterials,
  selected,
  walk,
  sharedWalls,
}: {
  side: RoomSide;
  roomId: string;
  heightCm: number;
  surfaceMaterials: Record<string, string>;
  selected: boolean;
  /** Режим «Прогулка» (D-17): общие стены делятся пополам, створок дверей нет. */
  walk: boolean;
  sharedWalls: ReadonlySet<string>;
}) {
  const ref = useRef<Group>(null);
  const pieces = useMemo(() => pieceSegments(side, wallPieces(side.range, heightCm, side.holes)), [side, heightCm]);
  const t = side.thicknessCm;
  const perp = side.faceCm - side.inwardSign * (t / 2);

  useFrame(({ camera }) => {
    const g = ref.current;
    if (!g) return;
    // В «Прогулке» стены видны всегда: с улицы квартира выглядит как здание, а не как макет без стен.
    if (walk) {
      g.visible = true;
      return;
    }
    const camCm = sceneToCm(side.horizontal ? camera.position.z : camera.position.x);
    g.visible = (camCm - side.faceCm) * side.inwardSign > 0;
  });

  const place = (s0: number, s1: number, y0: number, y1: number, thick: number, perpCm: number): { position: [number, number, number]; size: [number, number, number] } => {
    const s = (s0 + s1) / 2;
    const y = (y0 + y1) / 2;
    return side.horizontal
      ? { position: sc([s, y, perpCm]), size: sc([s1 - s0, y1 - y0, thick]) }
      : { position: sc([perpCm, y, s]), size: sc([thick, y1 - y0, s1 - s0]) };
  };
  const live = () => ref.current?.visible !== false;
  // Подсветка выбранной поверхности: тонкая плоскость чуть перед внутренней гранью.
  const hl = place(side.clearRange[0], side.clearRange[1], 0, heightCm, 0.4, side.faceCm + side.inwardSign * 0.6);

  return (
    <group ref={ref} name={`wall-side:${roomId}:${side.side}`} userData={{ roomId, side: side.side }}>
      {pieces.map((p, i) => (
        <WallPieceMesh
          key={i}
          piece={p}
          side={side}
          roomId={roomId}
          materialId={p.wallId ? surfaceMaterials[wallSurfaceKey(p.wallId, roomId)] : undefined}
          live={live}
          interactive={!walk}
          thicknessCm={walk && p.wallId && sharedWalls.has(p.wallId) ? side.thicknessCm / 2 : side.thicknessCm}
        />
      ))}
      {selected && !walk && (
        <mesh name="surface-highlight" position={hl.position} raycast={noRaycast}>
          <boxGeometry args={hl.size} />
          <meshBasicMaterial color={themeColors.accent} transparent opacity={0.16} depthWrite={false} />
        </mesh>
      )}
      {side.holes.map((h) => {
        if (h.kind === 'door') {
          if (walk) return null; // створки «Прогулки» рисует DoorLeaves (одна на проём, открываются клавишей E)
          const { position, size } = place(h.lo, h.hi, 0, h.y1, DOOR_THICKNESS_CM, perp);
          return (
            <mesh
              key={h.openingId}
              name={`door:${h.openingId}`}
              position={position}
              castShadow
              receiveShadow
              onClick={(e) => {
                if (!live() || useDragStore.getState().drag) return;
                e.stopPropagation();
                goThroughDoor(h.openingId, roomId);
              }}
              onPointerOver={() => {
                if (live()) document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = '';
              }}
            >
              <boxGeometry args={size} />
              <meshStandardMaterial color={DOOR_COLOR} roughness={0.6} />
            </mesh>
          );
        }
        const { position, size } = place(h.lo, h.hi, h.y0, h.y1, 1, perp);
        return (
          <group key={h.openingId}>
            <mesh name={`window-mask:${h.openingId}`} position={position} renderOrder={-10} raycast={noRaycast}>
              <boxGeometry args={size} />
              <meshBasicMaterial colorWrite={false} depthWrite={false} stencilWrite stencilRef={1} stencilFunc={AlwaysStencilFunc} stencilZPass={ReplaceStencilOp} />
            </mesh>
            <mesh name={`window:${h.openingId}`} position={position} raycast={noRaycast}>
              <boxGeometry args={size} />
              <meshStandardMaterial color="#bcd6ee" transparent opacity={0.22} roughness={0.1} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Пол и четыре внутренние стороны активной комнаты, построенные из общей геометрии. */
export function RoomShell({ apartment, room, walk = false }: { apartment: Apartment; room: Room; walk?: boolean }) {
  const shell = useMemo(() => roomShell(apartment, room), [apartment, room]);
  const selection = useUiStore((s) => s.selection);
  const sharedWalls = useMemo(
    () => new Set(walk ? Object.keys(apartment.walls).filter((id) => roomsOfWall(apartment, id).length === 2) : []),
    [apartment, walk],
  );
  const floorDef = floorById[apartment.floorMaterials[room.id] ?? ''];
  const fl = shell?.floor;
  const floorGeometry = useMemo(() => {
    if (!fl) return null;
    const g = new PlaneGeometry(cmToScene(fl.x1 - fl.x0), cmToScene(fl.z1 - fl.z0));
    if (floorDef) {
      // Координаты текстуры в сантиметрах: масштаб покрытия не зависит от размера комнаты.
      const { uMax, vMax } = floorUv(floorDef, fl.x1 - fl.x0, fl.z1 - fl.z0);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uMax, uv.getY(i) * vMax);
    }
    return g;
  }, [fl, floorDef]);
  const floorMap = useMemo(() => (floorDef ? floorTexture(floorDef) : null), [floorDef]);
  if (!shell || !floorGeometry) return null;
  const f = shell.floor;
  const selWall = selection?.kind === 'surface' && selection.roomId === room.id ? selection.wallId : null;
  return (
    <>
      <mesh
        name={`floor:${room.id}`}
        rotation={[-Math.PI / 2, 0, 0]}
        position={sc([(f.x0 + f.x1) / 2, 0, (f.z0 + f.z1) / 2])}
        receiveShadow
      >
        <primitive object={floorGeometry} attach="geometry" />
        {/* key: смена покрытия создаёт новый материал — three не пересобирает шейдер при появлении карты у того же материала */}
        {floorDef ? (
          <meshStandardMaterial key={floorDef.id} map={floorMap} color="#ffffff" roughness={floorDef.roughness} />
        ) : (
          <meshStandardMaterial key="default-floor" color={DEFAULT_FLOOR.color} roughness={DEFAULT_FLOOR.roughness} />
        )}
      </mesh>
      {walk && (
        <mesh
          name={`ceiling:${room.id}`}
          rotation={[Math.PI / 2, 0, 0]}
          position={sc([(f.x0 + f.x1) / 2, apartment.ceilingHeightCm, (f.z0 + f.z1) / 2])}
          castShadow
          receiveShadow
        >
          <planeGeometry args={[cmToScene(f.x1 - f.x0), cmToScene(f.z1 - f.z0)]} />
          <meshStandardMaterial color="#f1eee8" roughness={0.9} />
        </mesh>
      )}
      {shell.sides.map((side) => (
        <WallSide
          key={side.side}
          side={side}
          roomId={room.id}
          heightCm={apartment.ceilingHeightCm}
          surfaceMaterials={apartment.surfaceMaterials}
          selected={!!selWall && side.segments.some((g) => g.wallId === selWall)}
          walk={walk}
          sharedWalls={sharedWalls}
        />
      ))}
    </>
  );
}
