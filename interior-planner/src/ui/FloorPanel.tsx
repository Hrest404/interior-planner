import { DEFAULT_FLOOR, FLOOR_KIND_NAMES, floorById, floors } from '../catalog/floors';
import { setRoomFloor } from '../commands/finish';
import type { FloorDefinition } from '../domain/types';
import { formatCm } from '../domain/units';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const KINDS: FloorDefinition['kind'][] = ['laminate', 'linoleum', 'carpet'];

/**
 * Покрытие пола активной комнаты (D-16, задача 23.3): ламинат, линолеум, ковролин по три цвета.
 * Каждое назначение — один шаг истории отмены; цвет виден на плане и в 3D.
 */
export function FloorPanel() {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const room = apartment && activeRoomId ? apartment.rooms[activeRoomId] : undefined;
  if (!apartment || !room) return null;
  const currentId = apartment.floorMaterials[room.id] ?? null;
  const current = currentId ? floorById[currentId] : undefined;
  const apply = (id: string | null) => {
    const res = useProjectStore.getState().run(setRoomFloor(room.id, id));
    if (!res.ok) useUiStore.getState().setNotice(`Покрытие не применено: ${res.issues[0]?.message ?? ''}`);
  };
  return (
    <section className="floor-panel" aria-label="Пол" data-testid="floor-panel">
      <h2>Пол</h2>
      <p className="finish-where">
        «{room.name}»: {current ? current.name : currentId ? 'неизвестное покрытие' : DEFAULT_FLOOR.name}
      </p>
      {KINDS.map((kind) => (
        <div key={kind}>
          <h3>{FLOOR_KIND_NAMES[kind]}</h3>
          <ul className="floor-grid">
            {floors
              .filter((f) => f.kind === kind)
              .map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    className={`finish-swatch${currentId === f.id ? ' is-current' : ''}`}
                    data-floor-id={f.id}
                    aria-pressed={currentId === f.id}
                    title={`${f.name}${kind === 'laminate' ? ': доски 19 × 120 см' : `: повтор ${formatCm(f.repeatWidthCm)} × ${formatCm(f.repeatHeightCm)}`}`}
                    onClick={() => apply(f.id)}
                  >
                    <span className="finish-chip" style={{ backgroundColor: f.color }} />
                    <span className="finish-name">{f.name.replace(/^[^«]*«|»$/g, '')}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
      <div className="finish-actions">
        <button type="button" disabled={!currentId} onClick={() => apply(null)}>Снять покрытие</button>
      </div>
    </section>
  );
}
