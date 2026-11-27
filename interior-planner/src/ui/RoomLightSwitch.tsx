import { useLightStore } from '../store/lightStore';

/**
 * Выключатель света комнаты (D-11): включает и выключает потолочный светильник (или люстру)
 * и лампы активной комнаты. Состояние сохраняется при переходах между комнатами.
 */
export function RoomLightSwitch({ roomId }: { roomId: string | null }) {
  const off = useLightStore((s) => (roomId ? !!s.roomOff[roomId] : false));
  if (!roomId) return null;
  return (
    <button
      type="button"
      aria-pressed={!off}
      className={off ? '' : 'is-active'}
      onClick={() => useLightStore.getState().toggleRoom(roomId)}
      data-testid="room-light-switch"
      title="Свет в комнате. Клавиша L — выбранный светильник"
    >
      Свет: {off ? 'выкл' : 'вкл'}
    </button>
  );
}
