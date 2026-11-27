import { selectApartment, useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/**
 * Согласование состояния интерфейса с проектом (SPEC §14): отмена, повтор и смена схемы могут
 * убрать предмет или комнату, на которые ссылаются выбор, наведение и активная комната.
 * Без этого план и 3D показали бы выбор несуществующего предмета.
 */
function reconcile(): void {
  const a = selectApartment(useProjectStore.getState());
  if (!a) return;
  const ui = useUiStore.getState();
  const sel = ui.selection;
  if (sel?.kind === 'furniture' && !a.furniture[sel.id]) ui.select(null);
  if (sel?.kind === 'surface' && !a.rooms[sel.roomId]?.boundary.some((r) => r.wallId === sel.wallId)) ui.select(null);
  if (ui.hoverId && !a.furniture[ui.hoverId]) ui.setHover(null);
  if (ui.activeRoomId && !a.rooms[ui.activeRoomId]) {
    const first = Object.keys(a.rooms)[0] ?? null;
    useUiStore.getState().setActiveRoom(first);
  }
  if (ui.focusDoorId && !a.openings[ui.focusDoorId]) useUiStore.setState({ focusDoorId: null });
}

export function installSyncGuards(): () => void {
  reconcile();
  return useProjectStore.subscribe(reconcile);
}
