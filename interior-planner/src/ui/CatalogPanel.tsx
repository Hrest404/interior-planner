import { useMemo, useState } from 'react';
import { catalog, catalogCategories } from '../catalog/catalog';
import type { CatalogItem, RoomType } from '../domain/types';
import { startNewDrag } from '../interaction/drag';
import { preloadModel, useModelLoad } from '../scene3d/modelLoad';
import { useProjectStore, selectApartment } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const size = (n: number) => Math.round(n);

const ROOM_TYPE_NAMES: Record<RoomType, string> = {
  living: 'гостиной',
  bedroom: 'спальни',
  kitchen: 'кухни',
  'kitchen-living': 'кухни-гостиной',
  hallway: 'прихожей',
  bathroom: 'ванной',
  toilet: 'туалета',
  'combined-bathroom': 'совмещённого санузла',
};

const MOUNT_NAMES: Record<CatalogItem['mount'], string> = {
  floor: '',
  wall: 'на стену',
  ceiling: 'на потолок',
  tabletop: 'на стол',
};

function Preview({ item }: { item: CatalogItem }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="catalog-thumb is-empty" aria-hidden="true">{item.category.slice(0, 1)}</span>;
  return <img className="catalog-thumb" src={item.previewUrl} alt="" width={56} height={56} onError={() => setBroken(true)} />;
}

/** Каталог (13.5): карточки с превью и размерами в см, категории, фильтр по типу активной комнаты. */
export function CatalogPanel() {
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const room = apartment && activeRoomId ? apartment.rooms[activeRoomId] : undefined;
  const [onlyRoom, setOnlyRoom] = useState(true);
  const [category, setCategory] = useState<string>('');
  const failed = useModelLoad((s) => s.failed);
  const retry = useModelLoad((s) => s.retry);

  const filterByRoom = onlyRoom && !!room;
  const forRoom = useMemo(() => catalog.filter((i) => !filterByRoom || i.roomTypes.includes(room!.type)), [filterByRoom, room]);
  const categories = useMemo(() => catalogCategories.filter((c) => forRoom.some((i) => i.category === c)), [forRoom]);
  // Выбранная категория, которой нет у этой комнаты, считается снятой.
  const activeCategory = categories.includes(category) ? category : '';
  const shown = activeCategory ? forRoom.filter((i) => i.category === activeCategory) : forRoom;

  return (
    <aside className="catalog" aria-label="Каталог мебели">
      <h2>Каталог</h2>
      {room && (
        <label className="catalog-filter">
          <input type="checkbox" checked={onlyRoom} onChange={(e) => setOnlyRoom(e.target.checked)} />
          Только для {ROOM_TYPE_NAMES[room.type]}
        </label>
      )}
      <nav className="catalog-cats" aria-label="Категории">
        <button type="button" className={activeCategory === '' ? 'is-active' : ''} onClick={() => setCategory('')}>Все</button>
        {categories.map((c) => (
          <button key={c} type="button" className={activeCategory === c ? 'is-active' : ''} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </nav>
      {Object.entries(failed).map(([url, name]) => (
        <p key={url} className="catalog-error" role="alert">
          Не удалось загрузить модель «{name}».{' '}
          <button type="button" onClick={() => retry(url)}>Повторить</button>
        </p>
      ))}
      <ul>
        {shown.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="catalog-item"
              data-catalog-id={item.id}
              onPointerEnter={() => preloadModel(item.model.url)}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                startNewDrag(item.id);
              }}
            >
              <Preview item={item} />
              <span className="catalog-text">
                <span className="catalog-name">{item.name}</span>
                <span className="catalog-size">
                  {size(item.widthCm)} × {size(item.depthCm)} × {size(item.heightCm)} см
                  {MOUNT_NAMES[item.mount] ? ` · ${MOUNT_NAMES[item.mount]}` : ''}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="catalog-hint">Для этого фильтра предметов нет.</p>}
      <p className="catalog-hint">Перетащите предмет на план или в 3D-комнату. Всего в каталоге: {catalog.length}.</p>
    </aside>
  );
}
