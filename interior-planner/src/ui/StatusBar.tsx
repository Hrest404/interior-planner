import { useDragStore } from '../interaction/drag';
import { useUiStore } from '../store/uiStore';

const HINT = 'R / Shift+R — поворот на 15° · Alt — без привязки к сетке 5 см · Esc — отмена переноса · Delete — удалить';

export function StatusBar() {
  const drag = useDragStore((s) => s.drag);
  const notice = useDragStore((s) => s.notice);
  const uiNotice = useUiStore((s) => s.notice);
  const invalid = drag?.result && !drag.result.valid ? drag.result.message : null;
  return (
    <output className="status-bar" aria-live="polite">
      {invalid ? (
        <span className="status-error" data-testid="placement-reason">{invalid}</span>
      ) : notice ? (
        <span className="status-error" data-testid="placement-notice">{notice}</span>
      ) : uiNotice ? (
        <span className="status-info" data-testid="ui-notice">{uiNotice}</span>
      ) : (
        <span className="muted">{HINT}</span>
      )}
    </output>
  );
}
