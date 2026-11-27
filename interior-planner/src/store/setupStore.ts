import { useMemo } from 'react';
import { create } from 'zustand';
import { catalogById } from '../catalog/catalog';
import { moveWallLine, setCeilingHeight } from '../commands/geometry';
import { flipHinge, flipSwing, updateOpening, type OpeningPatch } from '../commands/openings';
import { proposeChange, type Proposal } from '../commands/history';
import { roomClearRect, outerContourAreaCm2, totalClearAreaCm2 } from '../domain/rooms';
import type { Apartment, Id } from '../domain/types';
import { freeIntervalOnWall, openingLowEdge } from '../geometry/openings';
import { wallLine, type WallLine } from '../geometry/wallLines';
import { apartmentValidator, selectApartment, useProjectStore } from './projectStore';

/**
 * Черновик настройки квартиры (этап 8): выбранная стена и предлагаемый сдвиг её линии.
 * Предпросмотр строится через proposeChange и не попадает в историю; применение —
 * одна команда. Не входит в проект.
 */
interface SetupState {
  wallId: Id | null;
  deltaCm: number;
  /** Выбранный проём (этап 9) и его черновик; стена и проём не выбираются одновременно. */
  openingId: Id | null;
  openingDraft: OpeningPatch;
  /** Сообщение о последнем отказе (конкретная причина). */
  message: string | null;
  selectWall(id: Id | null): void;
  selectOpening(id: Id | null): void;
  setDelta(deltaCm: number): void;
  patchOpening(patch: OpeningPatch): void;
  reset(): void;
}

export const useSetupStore = create<SetupState>((set) => ({
  wallId: null,
  deltaCm: 0,
  openingId: null,
  openingDraft: {},
  message: null,
  selectWall: (wallId) => set({ wallId, deltaCm: 0, openingId: null, openingDraft: {}, message: null }),
  selectOpening: (openingId) => set({ openingId, openingDraft: {}, wallId: null, deltaCm: 0, message: null }),
  setDelta: (deltaCm) => set({ deltaCm, message: null }),
  patchOpening: (patch) => set((s) => ({ openingDraft: { ...s.openingDraft, ...patch }, message: null })),
  reset: () => set({ deltaCm: 0, openingDraft: {}, message: null }),
}));

export interface RoomChange {
  id: Id;
  name: string;
  before: { widthCm: number; depthCm: number; areaCm2: number };
  after: { widthCm: number; depthCm: number; areaCm2: number } | null;
}

export interface WallPreview {
  line: WallLine;
  deltaCm: number;
  proposal: Proposal | null;
  rooms: RoomChange[];
  areaBefore: { clear: number; outer: number };
  areaAfter: { clear: number; outer: number } | null;
}

function dims(a: Apartment, id: Id) {
  const room = a.rooms[id];
  const r = room ? roomClearRect(a, room) : null;
  if (!r?.ok) return null;
  const w = r.value.x1 - r.value.x0;
  const d = r.value.z1 - r.value.z0;
  return { widthCm: w, depthCm: d, areaCm2: w * d };
}

export function computeWallPreview(a: Apartment, wallId: Id, deltaCm: number): WallPreview | null {
  const line = wallLine(a, wallId);
  if (!line) return null;
  const proposal = deltaCm === 0 ? null : proposeChange(a, moveWallLine(wallId, deltaCm), apartmentValidator);
  const cand = proposal?.ok ? proposal.candidate : null;
  const rooms = [...line.before, ...line.after].map((r) => ({
    id: r.id,
    name: r.name,
    before: dims(a, r.id)!,
    after: cand ? dims(cand, r.id) : null,
  }));
  return {
    line,
    deltaCm,
    proposal,
    rooms,
    areaBefore: { clear: totalClearAreaCm2(a), outer: outerContourAreaCm2(a) },
    areaAfter: cand ? { clear: totalClearAreaCm2(cand), outer: outerContourAreaCm2(cand) } : null,
  };
}

export function useWallPreview(): WallPreview | null {
  const apartment = useProjectStore(selectApartment);
  const wallId = useSetupStore((s) => s.wallId);
  const deltaCm = useSetupStore((s) => s.deltaCm);
  return useMemo(
    () => (apartment && wallId && apartment.walls[wallId] ? computeWallPreview(apartment, wallId, deltaCm) : null),
    [apartment, wallId, deltaCm],
  );
}

/** Применить сдвиг: при отказе квартира не меняется, причина сохраняется для показа. */
export function applyWallShift(): boolean {
  const { wallId, deltaCm } = useSetupStore.getState();
  if (!wallId || deltaCm === 0) return false;
  const res = useProjectStore.getState().run(moveWallLine(wallId, deltaCm));
  if (res.ok) {
    useSetupStore.setState({ deltaCm: 0, message: null });
    return true;
  }
  useSetupStore.setState({ deltaCm: 0, message: res.issues[0]?.message ?? 'Изменение не применено' });
  return false;
}

export function applyCeilingHeight(heightCm: number): string | null {
  const res = useProjectStore.getState().run(setCeilingHeight(heightCm, (id) => catalogById[id]));
  return res.ok ? null : (res.issues[0]?.message ?? 'Высота не изменена');
}

// ---------- Проёмы (этап 9) ----------

export interface OpeningPreview {
  id: Id;
  /** Текущие значения (после черновика, если кандидат допустим). */
  proposal: Proposal | null;
  /** Квартира с применённым черновиком даже при отказе — для красного контура на плане. */
  ghost: Apartment | null;
  /** Свободный участок стены в координатах плана и меньший край проёма. */
  free: [number, number] | null;
  lowEdge: number | null;
}

export function computeOpeningPreview(a: Apartment, id: Id, draft: OpeningPatch): OpeningPreview | null {
  const o = a.openings[id];
  if (!o) return null;
  const hasDraft = Object.keys(draft).length > 0;
  const command = updateOpening(id, draft);
  const proposal = hasDraft ? proposeChange(a, command, apartmentValidator) : null;
  let ghost: Apartment | null = null;
  if (proposal && !proposal.ok) {
    try {
      ghost = command.apply(structuredClone(a));
    } catch {
      ghost = null;
    }
  }
  const shown = proposal?.ok ? proposal.candidate : (ghost ?? a);
  const so = shown.openings[id] ?? o;
  return { id, proposal, ghost, free: freeIntervalOnWall(a, o.wallId), lowEdge: openingLowEdge(shown, so) };
}

export function useOpeningPreview(): OpeningPreview | null {
  const apartment = useProjectStore(selectApartment);
  const openingId = useSetupStore((s) => s.openingId);
  const draft = useSetupStore((s) => s.openingDraft);
  return useMemo(
    () => (apartment && openingId && apartment.openings[openingId] ? computeOpeningPreview(apartment, openingId, draft) : null),
    [apartment, openingId, draft],
  );
}

/** Применить черновик проёма: при отказе квартира не меняется, причина сохраняется. */
export function applyOpeningDraft(): boolean {
  const { openingId, openingDraft } = useSetupStore.getState();
  if (!openingId || Object.keys(openingDraft).length === 0) return false;
  const res = useProjectStore.getState().run(updateOpening(openingId, openingDraft));
  if (res.ok) {
    useSetupStore.setState({ openingDraft: {}, message: null });
    return true;
  }
  useSetupStore.setState({ openingDraft: {}, message: res.issues[0]?.message ?? 'Изменение не применено' });
  return false;
}

/** Смена стороны открывания или петель: применяется сразу, конфликт с мебелью блокирует. */
export function flipDoor(kind: 'swing' | 'hinge'): boolean {
  const { openingId } = useSetupStore.getState();
  if (!openingId) return false;
  const res = useProjectStore.getState().run(kind === 'swing' ? flipSwing(openingId) : flipHinge(openingId));
  useSetupStore.setState({ message: res.ok ? null : (res.issues[0]?.message ?? 'Изменение не применено') });
  return res.ok;
}
