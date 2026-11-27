import { DEFAULT_WALL, materialById, paints, wallpapers } from '../catalog/materials';
import { setSideMaterial } from '../commands/finish';
import { wallSurfaceKey, type MaterialDefinition } from '../domain/types';
import { formatCm } from '../domain/units';
import { SIDE_NAMES, surfaceInfo } from '../geometry/roomWalls';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/**
 * Отделка выбранной внутренней стороны стены (SPEC §13, задачи 12.1–12.3): краска или обои.
 * Сторона общей перегородки адресуется парой «стена + комната», поэтому соседняя комната
 * не меняется. Каждое назначение — один шаг истории отмены.
 */
export function FinishPanel() {
  const apartment = useProjectStore(selectApartment);
  const selection = useUiStore((s) => s.selection);
  if (!apartment) return null;
  if (selection?.kind !== 'surface') {
    return (
      <section className="finish-panel" aria-label="Отделка стены">
        <h2>Отделка стены</h2>
        <p className="catalog-note">Нажмите на стену в 3D или на плане, чтобы выбрать краску или обои.</p>
      </section>
    );
  }
  const info = surfaceInfo(apartment, selection.roomId, selection.wallId);
  if (!info) return null;
  const { room, side, others } = info;
  const wallIds = side.segments.map((g) => g.wallId);
  const assigned = new Set(wallIds.map((id) => apartment.surfaceMaterials[wallSurfaceKey(id, room.id)] ?? null));
  const current = assigned.size === 1 ? [...assigned][0]! : undefined; // undefined — на участках разная отделка
  const currentName = current === undefined ? 'разная на участках' : current ? (materialById[current]?.name ?? 'неизвестный материал') : DEFAULT_WALL.name;
  const apply = (id: string | null) => {
    const res = useProjectStore.getState().run(setSideMaterial(room.id, wallIds, id));
    if (!res.ok) useUiStore.getState().setNotice(`Отделка не применена: ${res.issues[0]?.message ?? ''}`);
  };
  const swatch = (m: MaterialDefinition) => (
    <li key={m.id}>
      <button
        type="button"
        className={`finish-swatch${current === m.id ? ' is-current' : ''}`}
        data-material-id={m.id}
        aria-pressed={current === m.id}
        title={m.kind === 'wallpaper' && m.repeatWidthCm && m.repeatHeightCm ? `${m.name}: повтор ${formatCm(m.repeatWidthCm)} × ${formatCm(m.repeatHeightCm)}` : m.name}
        onClick={() => apply(m.id)}
      >
        <span
          className="finish-chip"
          style={m.maps ? { backgroundImage: `url(${m.maps.baseColor})`, backgroundColor: m.color } : { backgroundColor: m.color }}
        />
        <span className="finish-name">{m.name}</span>
      </button>
    </li>
  );

  return (
    <section className="finish-panel" aria-label="Отделка стены" data-testid="finish-panel">
      <h2>Отделка стены</h2>
      <p className="finish-where">
        «{room.name}», {SIDE_NAMES[side.side]} стена на плане
        {side.segments.length > 1 ? ` (${side.segments.length} участка)` : ''}.
      </p>
      <p className="catalog-note" data-testid="finish-side-note">
        {others.length > 0
          ? `Общая стена с «${others.map((r) => r.name).join('», «')}»: меняется только сторона комнаты «${room.name}».`
          : 'Внешняя стена квартиры.'}
      </p>
      <p className="catalog-note">
        Сейчас: <strong data-testid="finish-current">{currentName}</strong>
      </p>
      <h3>Краска</h3>
      <ul className="finish-grid">{paints.map(swatch)}</ul>
      <h3>Обои</h3>
      <ul className="finish-grid finish-grid-wide">{wallpapers.map(swatch)}</ul>
      <div className="finish-actions">
        <button type="button" disabled={current === null} onClick={() => apply(null)}>
          Сбросить отделку
        </button>
        <button type="button" onClick={() => useUiStore.getState().select(null)}>
          Снять выбор
        </button>
      </div>
    </section>
  );
}
