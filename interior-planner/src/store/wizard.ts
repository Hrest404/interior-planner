import { cancelDrag } from '../interaction/drag';
import { create } from 'zustand';
import type { Id, RoomType } from '../domain/types';
import { LAYOUT_SCALE } from '../layouts/builder';
import { instantiateTemplate } from '../layouts/templates';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';

/**
 * Данные стартового сценария (SPEC §8): число жилых комнат, введённая площадь
 * и выбранная схема. Возврат между шагами их не теряет.
 */
export interface WizardState {
  livingRooms: 1 | 2 | 3 | null;
  areaText: string;
  templateId: Id | null;
  /** Масштаб загруженной схемы (подбирается под введённую площадь). */
  templateScale: number;
  /** Схема, ожидающая подтверждения замены (в текущей квартире есть правки). */
  pendingTemplateId: Id | null;
  pendingScale: number;
  setLivingRooms(n: 1 | 2 | 3): void;
  setAreaText(text: string): void;
}

export const useWizardStore = create<WizardState>((set) => ({
  livingRooms: null,
  areaText: '',
  templateId: null,
  templateScale: LAYOUT_SCALE,
  pendingTemplateId: null,
  pendingScale: LAYOUT_SCALE,
  setLivingRooms: (livingRooms) => set({ livingRooms }),
  setAreaText: (areaText) => set({ areaText }),
}));

const LIVING_FIRST: RoomType[] = ['kitchen-living', 'living', 'bedroom'];

function hasEdits(): boolean {
  const h = useProjectStore.getState().history;
  return !!h && h.past.length > 0;
}

function loadTemplate(id: Id, scale: number): void {
  const apartment = instantiateTemplate(id, scale);
  if (!apartment) return;
  useProjectStore.getState().load(apartment); // история отмены очищается
  useWizardStore.setState({ templateId: id, templateScale: scale, pendingTemplateId: null });
  useUiStore.getState().setActiveRoom(null);
  useUiStore.getState().setStage('setup');
}

/**
 * Выбор схемы. Та же схема продолжает работу с текущей квартирой; другая заменяет её
 * сразу, если правок не было, иначе — только после подтверждения (confirmReplace).
 */
export function chooseTemplate(id: Id, scale: number = LAYOUT_SCALE): void {
  const { templateId, templateScale } = useWizardStore.getState();
  const loaded = !!useProjectStore.getState().history;
  if (loaded && templateId === id && Math.abs(templateScale - scale) < 0.001) {
    useUiStore.getState().setStage('setup');
    return;
  }
  if (loaded && templateId !== null && hasEdits()) {
    useWizardStore.setState({ pendingTemplateId: id, pendingScale: scale });
    return;
  }
  loadTemplate(id, scale);
}

export function confirmReplace(): void {
  const { pendingTemplateId: id, pendingScale } = useWizardStore.getState();
  if (id) loadTemplate(id, pendingScale);
}

export function cancelReplace(): void {
  useWizardStore.setState({ pendingTemplateId: null });
}

/** Переход к интерьеру: активной становится жилая комната. */
export function enterInterior(): void {
  const a = useProjectStore.getState().history?.present;
  if (!a) return;
  const rooms = Object.values(a.rooms);
  const ui = useUiStore.getState();
  const current = ui.activeRoomId && a.rooms[ui.activeRoomId] ? ui.activeRoomId : null;
  const first = LIVING_FIRST.map((t) => rooms.find((r) => r.type === t)).find(Boolean) ?? rooms[0];
  ui.setActiveRoom(current ?? first?.id ?? null);
  ui.setPlanScope('room');
  ui.setStage('interior');
}

/**
 * Возврат из интерьера в настройку (15.2): проект, мебель, отделка и история не трогаются;
 * сбрасываются только временные состояния — перенос, выбор и наведение.
 */
export function leaveInterior(): void {
  cancelDrag();
  const ui = useUiStore.getState();
  ui.select(null);
  ui.setHover(null);
  ui.setNotice(null);
  ui.setStage('setup');
}
