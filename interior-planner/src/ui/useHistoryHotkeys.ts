import { useEffect } from 'react';
import { historyActionForKey } from '../commands/hotkeys';
import { useProjectStore } from '../store/projectStore';

/** Подключает Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z к истории проекта. */
export function useHistoryHotkeys(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = historyActionForKey(e);
      if (!action) return;
      e.preventDefault();
      const store = useProjectStore.getState();
      if (action === 'undo') store.undo();
      else store.redo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
