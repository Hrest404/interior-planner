import { roomsOfWall } from '../domain/rooms';
import type { Id } from '../domain/types';
import { cancelDrag } from '../interaction/drag';
import { selectApartment, useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/**
 * Переход в другую комнату. Незавершённый перенос предмета отменяется, выбор сбрасывается
 * (SPEC §8, §14); проект — мебель и отделка — не меняется и в историю не попадает.
 */
export function goToRoom(roomId: Id, viaDoorId: Id | null = null): void {
  const a = selectApartment(useProjectStore.getState());
  if (!a?.rooms[roomId]) return;
  cancelDrag();
  useUiStore.getState().setActiveRoom(roomId, viaDoorId);
}

/**
 * Нажатие на дверь: межкомнатная ведёт в соседнюю комнату, входная — наружу, перехода нет
 * (фиктивной комнаты не создаётся, SPEC §7).
 */
export function goThroughDoor(doorId: Id, fromRoomId: Id | null): void {
  const a = selectApartment(useProjectStore.getState());
  const door = a?.openings[doorId];
  if (!a || !door || door.kind !== 'door') return;
  const owners = roomsOfWall(a, door.wallId);
  if (owners.length < 2) {
    useUiStore.getState().setNotice('Входная дверь ведёт наружу: перехода нет');
    return;
  }
  const from = fromRoomId && owners.some((r) => r.id === fromRoomId) ? fromRoomId : null;
  const target = from ? owners.find((r) => r.id !== from) : owners[0];
  if (target) goToRoom(target.id, doorId);
}
