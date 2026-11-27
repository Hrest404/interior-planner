import { selectApartment, useProjectStore } from '../store/projectStore';
import { goToRoom } from '../store/navigation';
import { useUiStore } from '../store/uiStore';

/**
 * Список комнат: навигация не зависит от того, видна ли дверь за мебелью (PRD §4).
 * В комнате показано число предметов; переход не меняет проект.
 */
export function RoomList() {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  if (!apartment) return null;
  const counts: Record<string, number> = {};
  for (const f of Object.values(apartment.furniture)) counts[f.roomId] = (counts[f.roomId] ?? 0) + 1;
  return (
    <nav className="room-list" aria-label="Комнаты">
      <h2>Комнаты</h2>
      <ul>
        {Object.values(apartment.rooms).map((r) => (
          <li key={r.id}>
            <button
              type="button"
              data-room-id={r.id}
              aria-current={r.id === activeRoomId ? 'true' : undefined}
              className={r.id === activeRoomId ? 'is-active' : ''}
              onClick={() => goToRoom(r.id)}
            >
              <span>{r.name}</span>
              {(counts[r.id] ?? 0) > 0 && <span className="room-count-badge" title="Предметов в комнате">{counts[r.id]}</span>}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
