import { useMemo } from 'react';
import { catalogById } from '../catalog/catalog';
import { roomClearRect } from '../domain/rooms';
import { cmToScene } from '../domain/units';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { isLampOn, useLightStore } from '../store/lightStore';
import { useUiStore } from '../store/uiStore';
import { useWalkStore } from '../store/walkStore';

/** Тёплый свет ламп накаливания. */
export const LAMP_COLOR = '#ffd9a8';
/** Предел одновременно активных источников (задачи 21.3, 24.4, D-08); тени — у одного. */
export const MAX_ACTIVE_LIGHTS = 6;
const DEFAULT_FIXTURE = { intensity: 14, yFrac: 0.2, heightCm: 12, radiusCm: 22 };
const PRIORITY: Record<string, number> = { ceiling: 0, wall: 1, floor: 2, tabletop: 3 };

interface Source {
  key: string;
  x: number;
  y: number;
  z: number;
  intensity: number;
  order: number;
  on: boolean;
}

interface Standard {
  key: string;
  x: number;
  y: number;
  z: number;
  on: boolean;
}

/**
 * Искусственный свет (D-11, D-14). В обычном режиме — активная комната, в «Прогулке» (D-17) —
 * все комнаты. В каждой комнате стандартный подвесной светильник в центре (скрывается, если в ней
 * есть светильник на потолок из каталога) и по точечной лампе на каждый включённый светильник.
 * Число источников ограничено `MAX_ACTIVE_LIGHTS`: в обычном режиме — по порядку (потолочные,
 * настенные, напольные, настольные), в прогулке — ближайшие к игроку.
 *
 * Плавность: выключенная лампа остаётся источником с нулевой яркостью, а набор источников упорядочен
 * по ключу — число и порядок источников не меняются при щелчке выключателя и при ходьбе, поэтому
 * three.js не пересобирает шейдеры (раньше это давало зависание до секунды). Тени от ламп — только
 * в редакторе и у одного источника; в прогулке ламповые тени выключены (шесть проходов на кадр).
 */
export function RoomLights({ walk = false }: { walk?: boolean }) {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const roomOff = useLightStore((s) => s.roomOff);
  const lampOff = useLightStore((s) => s.lampOff);
  const cell = useWalkStore((s) => s.cell);

  const { sources, standards } = useMemo(() => {
    if (!apartment) return { sources: [] as Source[], standards: [] as Standard[] };
    const state = { roomOff, lampOff };
    const rooms = walk ? Object.values(apartment.rooms) : activeRoomId && apartment.rooms[activeRoomId] ? [apartment.rooms[activeRoomId]] : [];
    const list: Source[] = [];
    const stds: Standard[] = [];
    for (const room of rooms) {
      const lamps = Object.values(apartment.furniture)
        .filter((f) => f.roomId === room.id)
        .map((f) => ({ f, item: catalogById[f.catalogItemId] }))
        .filter((e): e is { f: typeof e.f; item: NonNullable<typeof e.item> } => !!e.item?.light);
      const clear = roomClearRect(apartment, room);
      if (!lamps.some((e) => e.item.mount === 'ceiling') && clear.ok) {
        const x = cmToScene((clear.value.x0 + clear.value.x1) / 2);
        const z = cmToScene((clear.value.z0 + clear.value.z1) / 2);
        const top = apartment.ceilingHeightCm - DEFAULT_FIXTURE.heightCm;
        const on = !roomOff[room.id];
        stds.push({ key: `standard:${room.id}`, x, y: cmToScene(top), z, on });
        list.push({ key: `standard:${room.id}`, x, y: cmToScene(top + DEFAULT_FIXTURE.heightCm * DEFAULT_FIXTURE.yFrac), z, intensity: DEFAULT_FIXTURE.intensity, order: 0, on });
      }
      for (const { f, item } of lamps) {
        const l = item.light!;
        const r = (f.rotationDeg * Math.PI) / 180;
        list.push({
          key: f.id,
          x: cmToScene(f.xCm + Math.sin(r) * l.forwardCm),
          y: cmToScene(f.elevationCm + item.heightCm * l.yFrac),
          z: cmToScene(f.zCm + Math.cos(r) * l.forwardCm),
          intensity: l.intensity,
          order: PRIORITY[item.mount] ?? 4,
          on: isLampOn(state, room.id, f.id),
        });
      }
    }
    // Отбор: в редакторе — по типу светильника, в прогулке — ближайшие (только если ламп больше предела).
    if (walk) list.sort((a, b) => Math.hypot(a.x - cell[0], a.z - cell[1]) - Math.hypot(b.x - cell[0], b.z - cell[1]));
    else list.sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
    const chosen = list.slice(0, MAX_ACTIVE_LIGHTS);
    // Порядок в сцене — по ключу: смена ближайшей лампы не переставляет источники.
    if (walk) chosen.sort((a, b) => a.key.localeCompare(b.key));
    return { sources: chosen, standards: stds };
  }, [apartment, activeRoomId, roomOff, lampOff, walk, cell]);

  return (
    <>
      {standards.map((s) => (
        <group key={s.key} position={[s.x, s.y, s.z]} name="standard-ceiling-light">
          <mesh position={[0, cmToScene(DEFAULT_FIXTURE.heightCm / 2), 0]} raycast={() => null}>
            <cylinderGeometry args={[cmToScene(DEFAULT_FIXTURE.radiusCm), cmToScene(DEFAULT_FIXTURE.radiusCm), cmToScene(DEFAULT_FIXTURE.heightCm), 28]} />
            <meshStandardMaterial color="#f2f2ee" emissive={LAMP_COLOR} emissiveIntensity={s.on ? 1 : 0} roughness={0.6} />
          </mesh>
        </group>
      ))}
      {sources.map((s, i) => (
        <pointLight
          key={s.key}
          name={`lamp-light:${s.key}`}
          position={[s.x, s.y, s.z]}
          color={LAMP_COLOR}
          intensity={s.on ? s.intensity : 0}
          distance={0}
          decay={2}
          castShadow={!walk && i === 0}
          shadow-mapSize={[512, 512]}
          shadow-bias={-0.002}
        />
      ))}
    </>
  );
}
