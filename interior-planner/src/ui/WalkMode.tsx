import { useUiStore } from '../store/uiStore';
import { useWalkStore } from '../store/walkStore';

/** Полноэкранный режим браузера для прогулки; отказ браузера не мешает (3D и так занимает всё окно). */
function enterFullscreen(): void {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) void el.requestFullscreen().catch(() => {});
}

/**
 * Вход и выход из режима «Прогулка» (D-17, задачи 24.1, 24.5). Прогулка открывается на весь экран;
 * выход возвращает редактор в ту же комнату с исходным видом камеры; проект при ходьбе не меняется.
 */
export function WalkButton() {
  const walking = useUiStore((s) => s.walking);
  return (
    <button
      type="button"
      aria-pressed={walking}
      className={walking ? 'is-active' : ''}
      onClick={(e) => {
        // Фокус не остаётся на кнопке: пробел в прогулке — прыжок, а не повторное нажатие.
        e.currentTarget.blur();
        if (!walking) enterFullscreen();
        useUiStore.getState().setWalking(!walking);
      }}
      data-testid="walk-toggle"
      title="Вид от первого лица по всей квартире, на весь экран"
    >
      {walking ? 'Выйти из прогулки' : 'Прогулка'}
    </button>
  );
}

/** Панель поверх 3D в прогулке: подсказка по управлению, дверь рядом, кнопка выхода. */
export function WalkHint() {
  const nearDoorId = useWalkStore((s) => s.nearDoorId);
  const doorOpen = useWalkStore((s) => (s.nearDoorId ? s.openDoors.has(s.nearDoorId) : false));
  const outside = useWalkStore((s) => s.outside);
  return (
    <div className="walk-overlay">
      <button type="button" className="walk-exit" onClick={() => useUiStore.getState().setWalking(false)} data-testid="walk-exit">
        Выйти из прогулки (Esc)
      </button>
      {nearDoorId && (
        <output className="walk-door-hint" data-testid="walk-door-hint">
          E — {doorOpen ? 'закрыть' : 'открыть'} {nearDoorId === 'entrance' ? (outside ? 'дверь в квартиру' : 'дверь на улицу') : 'дверь'}
        </output>
      )}
      <output className="walk-hint" data-testid="walk-hint">
        W A S D или стрелки — ходьба, ← → — поворот, мышь — обзор (нажмите на сцену), Shift — быстрее, пробел — прыжок,
        E — дверь, Esc — выход
      </output>
    </div>
  );
}
