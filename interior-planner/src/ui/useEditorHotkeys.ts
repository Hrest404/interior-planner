import { useEffect } from 'react';
import { isTextEntryTarget } from '../commands/hotkeys';
import { toggleSelectedLamp } from '../store/lightStore';
import {
  cancelDrag,
  deleteSelected,
  finishDrag,
  nudgeSelected,
  rotateDrag,
  rotateSelected,
  ROTATE_STEP_DEG,
  updateDrag,
  useDragStore,
} from '../interaction/drag';

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Общий цикл переноса и клавиши редактора (D-10): движение и отпускание отслеживаются
 * на окне, поэтому перенос корректно завершается и за пределами плана и сцены.
 */
export function useEditorHotkeys(): void {
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (useDragStore.getState().drag) updateDrag(e.clientX, e.clientY, !e.altKey);
    };
    const onUp = (e: PointerEvent) => {
      if (!useDragStore.getState().drag) return;
      updateDrag(e.clientX, e.clientY, !e.altKey);
      finishDrag();
    };
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntryTarget(e.target) || e.ctrlKey || e.metaKey) return;
      const dragging = !!useDragStore.getState().drag;
      if (e.code === 'Escape' && dragging) {
        e.preventDefault();
        cancelDrag();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        // R — против часовой стрелки на плане, Shift+R — по часовой.
        const step = e.shiftKey ? -ROTATE_STEP_DEG : ROTATE_STEP_DEG;
        if (dragging) rotateDrag(step);
        else rotateSelected(step);
      } else if (!dragging && ARROWS[e.code]) {
        e.preventDefault();
        const [ax, az] = ARROWS[e.code]!;
        const step = e.shiftKey ? 10 : 1;
        nudgeSelected(ax * step, az * step);
      } else if (e.code === 'KeyL' && !dragging) {
        e.preventDefault();
        toggleSelectedLamp();
      } else if (e.code === 'Delete' && !dragging) {
        e.preventDefault();
        deleteSelected();
      }
    };
    const onCancel = () => cancelDrag();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
