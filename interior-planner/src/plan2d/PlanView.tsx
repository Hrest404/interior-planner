import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { catalogById } from '../catalog/catalog';
import { roomAxisRect, roomClearRect, roomSideOfWall, roomsOfWall, wallLeftNormal, type Point, type Rect } from '../domain/rooms';
import type { Apartment, FurnitureInstance, Opening } from '../domain/types';
import { formatCm } from '../domain/units';
import { wallFrame } from '../geometry/openings';
import { footprintPolygons, localToWorld } from '../geometry/placement';
import { sectorPolygon } from '../geometry/polygon';
import { startMoveDrag, startRotateDrag, useDragStore } from '../interaction/drag';
import { registerView } from '../interaction/pointerRegistry';
import { selectApartment, useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { goThroughDoor } from '../store/navigation';
import { floorById } from '../catalog/floors';
import { FinishStrips } from './FinishStrips';
import { applyOpeningDraft, applyWallShift, useOpeningPreview, useSetupStore, useWallPreview } from '../store/setupStore';
import { doorZones, openingAxis, openingLowEdge } from '../geometry/openings';
import { snapCm, SNAP_STEP_CM } from '../geometry/placement';
import { fitViewBox, panBy, zoomAt, type ViewBox } from './viewTransform';

const WHEEL_STEP = 1.15;

/** Габарит квартиры по внешним граням стен. */
function apartmentBounds(a: Apartment): Rect {
  const vs = Object.values(a.vertices);
  const maxT = Math.max(0, ...Object.values(a.walls).map((w) => w.thicknessCm));
  return {
    x0: Math.min(...vs.map((v) => v.xCm)) - maxT / 2,
    x1: Math.max(...vs.map((v) => v.xCm)) + maxT / 2,
    z0: Math.min(...vs.map((v) => v.zCm)) - maxT / 2,
    z1: Math.max(...vs.map((v) => v.zCm)) + maxT / 2,
  };
}

/** Габарит активной комнаты по осям её стен (с половиной толщины). */
function roomBounds(a: Apartment, roomId: string | null): Rect | null {
  const room = roomId ? a.rooms[roomId] : undefined;
  const axis = room ? roomAxisRect(a, room) : null;
  if (!axis?.ok) return null;
  const maxT = Math.max(0, ...room!.boundary.map((r) => a.walls[r.wallId]?.thicknessCm ?? 0));
  const r = axis.value;
  return { x0: r.x0 - maxT / 2, x1: r.x1 + maxT / 2, z0: r.z0 - maxT / 2, z1: r.z1 + maxT / 2 };
}

/** Прямоугольник стены вокруг оси, продлённый на полтолщины для заполнения углов. */
function wallPolygon(a: Apartment, wallId: string): Point[] | null {
  const w = a.walls[wallId];
  const f = wallFrame(a, wallId);
  if (!w || !f) return null;
  const h = w.thicknessCm / 2;
  const nx = f.u.zCm * h;
  const nz = -f.u.xCm * h;
  const ax = f.origin.xCm - f.u.xCm * h;
  const az = f.origin.zCm - f.u.zCm * h;
  const bx = f.origin.xCm + f.u.xCm * (f.length + h);
  const bz = f.origin.zCm + f.u.zCm * (f.length + h);
  return [
    { xCm: ax + nx, zCm: az + nz },
    { xCm: bx + nx, zCm: bz + nz },
    { xCm: bx - nx, zCm: bz - nz },
    { xCm: ax - nx, zCm: az - nz },
  ];
}

const pts = (poly: Point[]) => poly.map((p) => `${p.xCm},${p.zCm}`).join(' ');

/** Проём на плане: разрыв в стене и ширина в см; у двери — створка и дуга открывания. */
function OpeningShape({
  a,
  opening,
  fontSize,
  state,
  onDown,
  hint,
}: {
  a: Apartment;
  opening: Opening;
  fontSize: number;
  state?: 'selected' | 'invalid';
  onDown?(e: React.PointerEvent): void;
  /** Подсказка при наведении: куда ведёт дверь. */
  hint?: string;
}) {
  const wall = a.walls[opening.wallId];
  const f = wallFrame(a, opening.wallId);
  const left = wall && wallLeftNormal(a, wall);
  if (!wall || !f || !left) return null;
  const at = (t: number, d: number, n: Point = left): Point => ({
    xCm: f.origin.xCm + f.u.xCm * t + n.xCm * d,
    zCm: f.origin.zCm + f.u.zCm * t + n.zCm * d,
  });
  const h = wall.thicknessCm / 2;
  const t0 = opening.offsetCm;
  const t1 = opening.offsetCm + opening.widthCm;
  const gap = [at(t0, h), at(t1, h), at(t1, -h), at(t0, -h)];
  const mid = at((t0 + t1) / 2, 0);
  const vertical = Math.abs(f.u.xCm) < 1e-9;
  const label = (
    <text
      className="plan-opening-dim"
      x={mid.xCm}
      y={mid.zCm}
      fontSize={fontSize * 0.8}
      textAnchor="middle"
      dominantBaseline="central"
      transform={vertical ? `rotate(-90 ${mid.xCm} ${mid.zCm})` : undefined}
    >
      {formatCm(opening.widthCm)}
    </text>
  );
  if (opening.kind === 'window') {
    return (
      <g className={`plan-window${state ? ` is-${state}` : ''}`} pointerEvents="none" data-opening-id={opening.id} data-width={opening.widthCm} data-offset={opening.offsetCm}>
        <polygon className="plan-opening-gap" points={pts(gap)} pointerEvents={onDown ? 'all' : 'none'} onPointerDown={onDown} />
        <line x1={at(t0, 0).xCm} y1={at(t0, 0).zCm} x2={at(t1, 0).xCm} y2={at(t1, 0).zCm} />
        {label}
      </g>
    );
  }
  const n = opening.swing === 'left' ? left : { xCm: -left.xCm, zCm: -left.zCm };
  const hingeT = opening.hinge === 'start' ? t0 : t1;
  const hinge = at(hingeT, h, n);
  const leafEnd = { xCm: hinge.xCm + n.xCm * opening.widthCm, zCm: hinge.zCm + n.zCm * opening.widthCm };
  const toward = opening.hinge === 'start' ? f.u : { xCm: -f.u.xCm, zCm: -f.u.zCm };
  const arc = sectorPolygon(hinge, opening.widthCm, toward, n).slice(1);
  return (
    <g className={`plan-door${state ? ` is-${state}` : ''}`} pointerEvents="none" data-opening-id={opening.id} data-width={opening.widthCm} data-offset={opening.offsetCm}>
      <polygon className={`plan-opening-gap${hint ? ' is-nav' : ''}`} points={pts(gap)} pointerEvents={onDown ? 'all' : 'none'} onPointerDown={onDown}>
        {hint && <title>{hint}</title>}
      </polygon>
      <line className="plan-door-leaf" x1={hinge.xCm} y1={hinge.zCm} x2={leafEnd.xCm} y2={leafEnd.zCm} />
      <polyline className="plan-door-arc" points={pts(arc)} />
      {label}
    </g>
  );
}

function FurnitureShape({ f, selected, hovered, conflict, onDown }: { f: FurnitureInstance; selected: boolean; hovered: boolean; conflict: boolean; onDown(e: React.PointerEvent): void }) {
  const item = catalogById[f.catalogItemId];
  if (!item) return null;
  const front = [
    localToWorld(-item.widthCm / 2, item.depthCm / 2, f.xCm, f.zCm, f.rotationDeg),
    localToWorld(item.widthCm / 2, item.depthCm / 2, f.xCm, f.zCm, f.rotationDeg),
  ];
  return (
    <g
      className={`plan-furniture${selected ? ' is-selected' : ''}${hovered && !selected ? ' is-hover' : ''}${conflict ? ' is-conflict' : ''}`}
      data-furniture-id={f.id}
      data-x={f.xCm}
      data-z={f.zCm}
      data-rotation={f.rotationDeg}
      onPointerDown={onDown}
      onPointerEnter={() => {
        if (!useDragStore.getState().drag) useUiStore.getState().setHover(f.id);
      }}
      onPointerLeave={() => {
        if (useUiStore.getState().hoverId === f.id) useUiStore.getState().setHover(null);
      }}
    >
      {footprintPolygons(item, f.xCm, f.zCm, f.rotationDeg).map((poly, i) => (
        <polygon key={i} points={pts(poly)} />
      ))}
      <line className="plan-front" x1={front[0]!.xCm} y1={front[0]!.zCm} x2={front[1]!.xCm} y2={front[1]!.zCm} />
    </g>
  );
}

/**
 * 2D-план из общей модели (SPEC §10.1). Видимая область — viewBox в сантиметрах;
 * колесо масштабирует вокруг указателя, средняя кнопка сдвигает, «Вписать» возвращает
 * исходный вид. Указатель переводится в см через getScreenCTM, поэтому масштаб и сдвиг
 * не влияют на координаты предметов.
 */
export function PlanView() {
  const svgRef = useRef<SVGSVGElement>(null);
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const selection = useUiStore((s) => s.selection);
  const hoverId = useUiStore((s) => s.hoverId);
  const planScope = useUiStore((s) => s.planScope);
  const stage = useUiStore((s) => s.stage);
  const drag = useDragStore((s) => s.drag);
  const scope = stage === 'interior' ? planScope : 'apartment';
  // Настройка квартиры (этап 8): выбранная стена, предпросмотр сдвига её линии.
  const setup = stage === 'setup';
  const selectedWallId = useSetupStore((s) => s.wallId);
  const preview = useWallPreview();
  const wallDrag = useRef<{ pointerId: number; startCm: number; axis: 'x' | 'z' } | null>(null);
  const selectedOpeningId = useSetupStore((s) => s.openingId);
  const openingPreview = useOpeningPreview();
  const openingDrag = useRef<{ pointerId: number; startCm: number; startLow: number; axis: 'x' | 'z' } | null>(null);

  const base = useMemo<ViewBox | null>(() => {
    if (!apartment) return null;
    const r = scope === 'room' ? (roomBounds(apartment, activeRoomId) ?? apartmentBounds(apartment)) : apartmentBounds(apartment);
    return fitViewBox(r);
  }, [apartment, activeRoomId, scope]);

  // Ручной вид сбрасывается при смене комнаты или режима плана.
  const [manual, setManual] = useState<{ key: string; vb: ViewBox } | null>(null);
  const viewKey = `${scope}:${activeRoomId}`;
  const vb = manual && manual.key === viewKey ? manual.vb : base;
  const vbRef = useRef(vb);
  const baseRef = useRef(base);
  useLayoutEffect(() => {
    vbRef.current = vb;
    baseRef.current = base;
  });
  // Элемент SVG появляется только после загрузки квартиры: обработчик колеса вешается на него.
  const [svgEl, setSvgEl] = useState<SVGSVGElement | null>(null);

  useEffect(
    () =>
      registerView('plan', {
        element: () => svgRef.current,
        toCm: (clientX, clientY) => {
          const ctm = svgRef.current?.getScreenCTM();
          if (!ctm) return null;
          const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
          return { xCm: p.x, zCm: p.y };
        },
      }),
    [],
  );

  // Колесо: масштаб вокруг указателя. Нативный обработчик — чтобы отменить прокрутку страницы.
  useEffect(() => {
    const svg = svgEl;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      const cur = vbRef.current;
      const b = baseRef.current;
      const ctm = svg.getScreenCTM();
      if (!cur || !b || !ctm) return;
      e.preventDefault();
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      const factor = e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
      setManual({ key: viewKey, vb: zoomAt(cur, b, { x: p.x, y: p.y }, factor) });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [viewKey, svgEl]);

  useEffect(() => {
    if (!setup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && (wallDrag.current || openingDrag.current)) {
        wallDrag.current = null;
        openingDrag.current = null;
        useSetupStore.getState().reset();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setup]);

  const pointerCm = (clientX: number, clientY: number) => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, z: p.y };
  };

  // Средняя кнопка: сдвиг плана.
  const pan = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Предметы, двери и стены в настройке останавливают событие: сюда доходит щелчок по пустому месту.
    if (e.button === 0 && stage === 'interior' && !useDragStore.getState().drag) useUiStore.getState().select(null);
    if (e.button !== 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const od = openingDrag.current;
    if (od && od.pointerId === e.pointerId) {
      const c = pointerCm(e.clientX, e.clientY);
      if (c) {
        const delta = (od.axis === 'x' ? c.x : c.z) - od.startCm;
        useSetupStore.getState().patchOpening({ lowEdgeCm: od.startLow + Math.round(snapCm(delta, SNAP_STEP_CM, !e.altKey)) });
      }
      return;
    }
    const wd = wallDrag.current;
    if (wd && wd.pointerId === e.pointerId) {
      const c = pointerCm(e.clientX, e.clientY);
      if (c) {
        const raw = (wd.axis === 'x' ? c.x : c.z) - wd.startCm;
        useSetupStore.getState().setDelta(Math.round(snapCm(raw, SNAP_STEP_CM, !e.altKey)));
      }
      return;
    }
    const p = pan.current;
    const cur = vbRef.current;
    const ctm = svgRef.current?.getScreenCTM();
    if (!p || p.id !== e.pointerId || !cur || !ctm) return;
    const dx = (e.clientX - p.x) / ctm.a;
    const dy = (e.clientY - p.y) / ctm.d;
    pan.current = { ...p, x: e.clientX, y: e.clientY };
    setManual({ key: viewKey, vb: panBy(cur, dx, dy) });
  };
  const endPan = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pan.current?.id === e.pointerId) pan.current = null;
    if (openingDrag.current?.pointerId === e.pointerId) {
      openingDrag.current = null;
      // Перетаскивание проёма применяется при отпускании, как и стены.
      if (e.type === 'pointerup') applyOpeningDraft();
      else useSetupStore.getState().reset();
    }
    if (wallDrag.current?.pointerId === e.pointerId) {
      wallDrag.current = null;
      // Перетаскивание стены применяется при отпускании (SPEC §9).
      if (e.type === 'pointerup') applyWallShift();
      else useSetupStore.getState().reset();
    }
  };

  const onOpeningDown = (e: React.PointerEvent, openingId: string) => {
    if (!setup || e.button !== 0 || !apartment) return;
    e.preventDefault();
    e.stopPropagation();
    const o = apartment.openings[openingId];
    const axis = o ? openingAxis(apartment, o.wallId) : null;
    const low = o ? openingLowEdge(apartment, o) : null;
    const c = pointerCm(e.clientX, e.clientY);
    if (!o || !axis || low === null || !c) return;
    if (useSetupStore.getState().openingId !== openingId) useSetupStore.getState().selectOpening(openingId);
    svgRef.current?.setPointerCapture(e.pointerId);
    openingDrag.current = { pointerId: e.pointerId, startCm: axis === 'x' ? c.x : c.z, startLow: low, axis };
  };

  const onWallDown = (e: React.PointerEvent<SVGPolygonElement>, wallId: string) => {
    if (stage === 'interior' && e.button === 0 && apartment && !useDragStore.getState().drag) {
      // Отделка: выбирается сторона стены, на которую нажали (комната по эту сторону оси).
      e.stopPropagation();
      const c = pointerCm(e.clientX, e.clientY);
      const w = apartment.walls[wallId];
      const n = w && wallLeftNormal(apartment, w);
      const va = w && apartment.vertices[w.a];
      if (!c || !n || !va) return;
      const clicked = (c.x - va.xCm) * n.xCm + (c.z - va.zCm) * n.zCm > 0 ? 'left' : 'right';
      const owners = roomsOfWall(apartment, wallId);
      const room = owners.find((r) => roomSideOfWall(apartment, wallId, r.id) === clicked) ?? (owners.length === 1 ? owners[0] : undefined);
      if (!room) return;
      if (room.id !== activeRoomId) useUiStore.getState().setActiveRoom(room.id);
      useUiStore.getState().select({ kind: 'surface', wallId, roomId: room.id });
      return;
    }
    if (!setup || e.button !== 0 || !apartment) return;
    e.preventDefault();
    e.stopPropagation();
    const w = apartment.walls[wallId];
    const va = w && apartment.vertices[w.a];
    const vEnd = w && apartment.vertices[w.b];
    const c = pointerCm(e.clientX, e.clientY);
    if (!va || !vEnd || !c) return;
    if (useSetupStore.getState().wallId !== wallId) useSetupStore.getState().selectWall(wallId);
    const axis = Math.abs(va.zCm - vEnd.zCm) < 0.01 ? 'z' : 'x';
    svgRef.current?.setPointerCapture(e.pointerId);
    wallDrag.current = { pointerId: e.pointerId, startCm: axis === 'x' ? c.x : c.z, axis };
  };

  if (!apartment || !vb) return <div className="plan-empty">Квартира не загружена</div>;

  // В настройке план показывает допустимый кандидат сдвига; иначе — действующую квартиру.
  const openingOk = setup && openingPreview?.proposal?.ok ? openingPreview.proposal.candidate : null;
  const view = openingOk ?? (setup && preview?.proposal?.ok ? preview.proposal.candidate : apartment);
  const openingGhost = setup && openingPreview?.proposal && !openingPreview.proposal.ok ? openingPreview.ghost : null;
  const zones = setup && selectedOpeningId
    ? Object.values(view.rooms).flatMap((r) => doorZones(view, r.id).filter((z) => z.doorId === selectedOpeningId && z.kind === 'swing'))
    : [];
  const lineWalls = new Set(setup && preview ? preview.line.wallIds : []);
  const affected = new Set(setup && preview && preview.deltaCm !== 0 ? preview.rooms.map((r) => r.id) : []);
  // Отказ из-за мебели (15.4): предметы, мешающие изменению, подсвечены красным, в том числе в скрытых комнатах.
  const conflictIds = new Set<string>();
  if (setup) {
    for (const pr of [preview?.proposal, openingPreview?.proposal]) {
      if (!pr || pr.ok) continue;
      for (const issue of pr.issues) {
        if (issue.code === 'furniture-conflict') for (const id of issue.ids) if (apartment.furniture[id]) conflictIds.add(id);
      }
    }
  }
  const ghost = setup && preview && preview.proposal && !preview.proposal.ok ? ghostLine(apartment, preview.line.vertexIds, preview.line.orientation, preview.deltaCm) : null;
  const rooms = Object.values(view.rooms);
  const dragItem = drag ? catalogById[drag.catalogItemId] : undefined;
  const fontSize = vb.w / 45;
  const multiRoom = rooms.length > 1;

  return (
    <div className="plan-wrap">
      <div className="plan-toolbar" role="toolbar" aria-label="Вид плана">
        {stage === 'interior' && multiRoom && (
          <>
            <button
              type="button"
              aria-pressed={planScope === 'room'}
              onClick={() => useUiStore.getState().setPlanScope('room')}
            >
              Комната
            </button>
            <button
              type="button"
              aria-pressed={planScope === 'apartment'}
              onClick={() => useUiStore.getState().setPlanScope('apartment')}
            >
              Вся квартира
            </button>
          </>
        )}
        <button type="button" onClick={() => setManual(null)} data-testid="plan-fit">
          Вписать
        </button>
      </div>
      <svg
        ref={(el) => {
          svgRef.current = el;
          setSvgEl(el);
        }}
        className="plan"
        data-testid="plan-svg"
        data-scope={scope}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        data-preview={
          setup && (preview?.proposal?.ok || openingPreview?.proposal?.ok)
            ? 'valid'
            : setup && (preview?.proposal || openingPreview?.proposal)
              ? 'invalid'
              : 'none'
        }
        onAuxClick={(e) => e.preventDefault()}
      >
        {rooms.map((room) => {
          const r = roomClearRect(view, room);
          if (!r.ok) return null;
          const c = r.value;
          const active = !setup && room.id === activeRoomId;
          const cls = ['plan-room', active ? 'is-active' : '', affected.has(room.id) ? 'is-affected' : ''].filter(Boolean).join(' ');
          return (
            <g key={room.id} className={cls}>
              <rect
                className="plan-floor"
                data-room-id={room.id}
                x={c.x0}
                y={c.z0}
                width={c.x1 - c.x0}
                height={c.z1 - c.z0}
                onClick={() => {
                  if (stage === 'interior' && !active && !useDragStore.getState().drag) {
                    useUiStore.getState().setActiveRoom(room.id);
                  }
                }}
              />
              {view.floorMaterials[room.id] && floorById[view.floorMaterials[room.id]!] && (
                <rect
                  className="plan-floor-finish"
                  data-floor-id={view.floorMaterials[room.id]}
                  x={c.x0}
                  y={c.z0}
                  width={c.x1 - c.x0}
                  height={c.z1 - c.z0}
                  fill={floorById[view.floorMaterials[room.id]!]!.color}
                  pointerEvents="none"
                />
              )}
              <text className="plan-room-name" x={(c.x0 + c.x1) / 2} y={(c.z0 + c.z1) / 2} fontSize={fontSize} textAnchor="middle" pointerEvents="none">
                {room.name}
              </text>
              <text className="plan-dim" data-dim="width" x={(c.x0 + c.x1) / 2} y={c.z0 + fontSize * 1.3} fontSize={fontSize * 0.85} textAnchor="middle" pointerEvents="none">
                {formatCm(c.x1 - c.x0)}
              </text>
              <text
                className="plan-dim"
                data-dim="depth"
                x={c.x0 + fontSize * 1.3}
                y={(c.z0 + c.z1) / 2}
                fontSize={fontSize * 0.85}
                textAnchor="middle"
                transform={`rotate(-90 ${c.x0 + fontSize * 1.3} ${(c.z0 + c.z1) / 2})`}
                pointerEvents="none"
              >
                {formatCm(c.z1 - c.z0)}
              </text>
            </g>
          );
        })}
        {Object.keys(view.walls).map((id) => {
          const poly = wallPolygon(view, id);
          if (!poly) return null;
          const cls = ['plan-wall', setup ? 'is-editable' : stage === 'interior' ? 'is-finishable' : '', lineWalls.has(id) ? 'is-line' : '', id === selectedWallId ? 'is-selected' : '']
            .filter(Boolean)
            .join(' ');
          return <polygon key={id} className={cls} data-wall-id={id} points={pts(poly)} onPointerDown={(e) => onWallDown(e, id)} />;
        })}
        <FinishStrips a={view} selected={stage === 'interior' && selection?.kind === 'surface' ? selection : null} />
        {zones.map((z) => (
          <polygon key={`zone-${z.doorId}`} className="plan-door-zone" data-testid="door-zone" points={pts(z.polygon)} pointerEvents="none" />
        ))}
        {Object.values(view.openings).map((o) => {
          const isGhost = openingGhost && o.id === selectedOpeningId;
          const src = isGhost ? openingGhost : view;
          return (
            <OpeningShape
              key={o.id}
              a={src}
              opening={isGhost ? (openingGhost.openings[o.id] ?? o) : o}
              fontSize={fontSize}
              state={isGhost ? 'invalid' : o.id === selectedOpeningId ? 'selected' : undefined}
              hint={stage === 'interior' && o.kind === 'door' ? doorHint(view, o, activeRoomId) : undefined}
              onDown={
                setup
                  ? (e) => onOpeningDown(e, o.id)
                  : stage === 'interior' && o.kind === 'door'
                    ? (e) => {
                        if (e.button !== 0 || useDragStore.getState().drag) return;
                        e.stopPropagation();
                        goThroughDoor(o.id, activeRoomId);
                      }
                    : undefined
              }
            />
          );
        })}
        {ghost && <line className="plan-ghost-line" data-testid="plan-ghost" x1={ghost[0].xCm} y1={ghost[0].zCm} x2={ghost[1].xCm} y2={ghost[1].zCm} />}
        {Object.values(view.furniture)
          .filter((f) => f.id !== drag?.instanceId)
          .map((f) => (
            <FurnitureShape
              key={f.id}
              f={f}
              selected={selection?.kind === 'furniture' && selection.id === f.id}
              hovered={hoverId === f.id}
              conflict={conflictIds.has(f.id)}
              onDown={(e) => {
                if (e.button !== 0 || stage !== 'interior') return;
                e.preventDefault();
                e.stopPropagation();
                if (f.roomId !== activeRoomId) useUiStore.getState().setActiveRoom(f.roomId);
                startMoveDrag(f.id, e.clientX, e.clientY);
              }}
            />
          ))}
        {stage === 'interior' && selection?.kind === 'furniture' && !drag && (() => {
          const f = view.furniture[selection.id];
          const it = f && catalogById[f.catalogItemId];
          if (!f || !it || it.mount === 'wall') return null;
          // Ручка поворота — перед лицевой стороной предмета (SPEC §11.1).
          const tip = localToWorld(0, it.depthCm / 2 + 28, f.xCm, f.zCm, f.rotationDeg);
          const front = localToWorld(0, it.depthCm / 2, f.xCm, f.zCm, f.rotationDeg);
          return (
            <g className="plan-rot" data-testid="plan-rotate-handle">
              <line x1={front.xCm} y1={front.zCm} x2={tip.xCm} y2={tip.zCm} pointerEvents="none" />
              <circle
                cx={tip.xCm}
                cy={tip.zCm}
                r={9}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  startRotateDrag(f.id);
                }}
              />
            </g>
          );
        })()}
        {drag && dragItem && drag.view !== null && (
          <g className={`plan-candidate ${drag.result?.valid ? 'is-valid' : 'is-invalid'}`} data-testid="plan-candidate" pointerEvents="none">
            {footprintPolygons(dragItem, drag.xCm, drag.zCm, drag.rotationDeg).map((poly, i) => (
              <polygon key={i} points={pts(poly)} />
            ))}
          </g>
        )}
      </svg>
    </div>
  );
}

/** Положение линии стены после недопустимого сдвига — красной чертой поверх действующего плана. */
function ghostLine(a: Apartment, vertexIds: string[], orientation: 'horizontal' | 'vertical', delta: number): [Point, Point] | null {
  const vs = vertexIds.map((id) => a.vertices[id]).filter((v): v is NonNullable<typeof v> => !!v);
  if (vs.length === 0) return null;
  if (orientation === 'horizontal') {
    const z = vs[0]!.zCm + delta;
    return [{ xCm: Math.min(...vs.map((v) => v.xCm)), zCm: z }, { xCm: Math.max(...vs.map((v) => v.xCm)), zCm: z }];
  }
  const x = vs[0]!.xCm + delta;
  return [{ xCm: x, zCm: Math.min(...vs.map((v) => v.zCm)) }, { xCm: x, zCm: Math.max(...vs.map((v) => v.zCm)) }];
}

/** Куда ведёт дверь, если нажать на неё на плане (SPEC §10.1). */
function doorHint(a: Apartment, o: Opening, activeRoomId: string | null): string {
  const owners = roomsOfWall(a, o.wallId);
  if (owners.length < 2) return 'Входная дверь: ведёт наружу';
  const target = owners.find((r) => r.id !== activeRoomId) ?? owners[0];
  return target ? `Перейти в «${target.name}»` : '';
}
