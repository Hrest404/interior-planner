import { useEffect, useRef, useState } from 'react';
import { cancelQuality, currentImage, startQuality, TARGET_SAMPLES, useQualityStore } from '../render/qualityStore';

const seconds = (ms: number) => (ms / 1000).toFixed(1);

/**
 * Кнопка и окно «Качественный снимок» (D-09). Открытие запускает трассировку; закрытие и Esc
 * отменяют её. Прежний готовый снимок показывается только если проект и камера не менялись (17.4).
 */
export function QualityButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="quality-open">Качественный снимок</button>
      {open && <QualityDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function QualityDialog({ onClose }: { onClose(): void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const status = useQualityStore((s) => s.status);
  const samples = useQualityStore((s) => s.samples);
  const elapsedMs = useQualityStore((s) => s.elapsedMs);
  const error = useQualityStore((s) => s.error);
  const meshCount = useQualityStore((s) => s.meshCount);
  const triangleCount = useQualityStore((s) => s.triangleCount);
  const [cached, setCached] = useState<string | null>(() => currentImage());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (useQualityStore.getState().status === 'rendering') cancelQuality();
      else onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      cancelQuality();
    };
  }, [onClose]);

  // Актуальный результат (проект и камера те же) показывается сразу; иначе трассировка стартует сама.
  useEffect(() => {
    if (!cached && canvasRef.current) startQuality(canvasRef.current);
  }, [cached]);

  return (
    <div className="quality-backdrop">
      <dialog open className="quality-dialog" aria-label="Качественный снимок">
        <header>
          <h2>Качественный снимок</h2>
          <button type="button" onClick={onClose}>Закрыть</button>
        </header>
        {cached ? (
          <>
            <img className="quality-image" src={cached} alt="Готовый качественный снимок активной комнаты" />
            <p className="muted">Снимок актуален: проект и камера не менялись.</p>
            <div className="quality-actions">
              <button type="button" onClick={() => setCached(null)}>Построить заново</button>
            </div>
          </>
        ) : (
          <>
            <canvas ref={canvasRef} className="quality-canvas" data-testid="quality-canvas" />
            <output className="muted" data-testid="quality-progress">
              {status === 'preparing' && 'Подготовка сцены…'}
              {status === 'rendering' && `Выборок: ${samples} из ${TARGET_SAMPLES} · ${seconds(elapsedMs)} с · объектов ${meshCount}, треугольников ${triangleCount}`}
              {status === 'done' && `Готово: ${samples} выборок за ${seconds(elapsedMs)} с`}
              {status === 'cancelled' && 'Построение отменено. Редактор не изменён.'}
              {status === 'error' && `Ошибка: ${error}`}
            </output>
            <div className="quality-actions">
              {status === 'rendering' && <button type="button" onClick={cancelQuality}>Отменить</button>}
              {(status === 'cancelled' || status === 'error') && (
                <button type="button" onClick={() => canvasRef.current && startQuality(canvasRef.current)}>Повторить</button>
              )}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
