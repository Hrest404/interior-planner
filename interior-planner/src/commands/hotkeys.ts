export type HistoryAction = 'undo' | 'redo';

export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: unknown;
}

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

/** Цель события — поле ввода текста или числа: горячие клавиши не перехватываются. */
export function isTextEntryTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUTS.has((el.type ?? 'text').toLowerCase());
  return false;
}

/**
 * Ctrl+Z — отмена; Ctrl+Y и Ctrl+Shift+Z — повтор. Сравнение по физической клавише
 * (`code`), поэтому работает и в русской раскладке.
 */
export function historyActionForKey(e: KeyLike): HistoryAction | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (isTextEntryTarget(e.target)) return null;
  if (e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
  if (e.code === 'KeyY' && !e.shiftKey) return 'redo';
  return null;
}
