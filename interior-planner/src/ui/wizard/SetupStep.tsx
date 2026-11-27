import { useId, useState } from 'react';
import { AREA_LABELS, outerContourAreaCm2, totalClearAreaCm2 } from '../../domain/rooms';
import { formatCm, formatM2FromCm2, parseCmInput } from '../../domain/units';
import { CEILING_MAX_CM, CEILING_MIN_CM, ROOM_MAX_CM, ROOM_MIN_CM } from '../../geometry/apartmentChecks';
import { OPENING_LIMITS, openingAxis, openingLabel } from '../../geometry/openings';
import { roomSideOfWall, roomsOfWall } from '../../domain/rooms';
import type { Apartment, Opening } from '../../domain/types';
import type { OpeningPatch } from '../../commands/openings';
import { templateById } from '../../layouts/templates';
import { PlanView } from '../../plan2d/PlanView';
import { selectApartment, selectCanRedo, selectCanUndo, useProjectStore } from '../../store/projectStore';
import {
  applyCeilingHeight,
  applyOpeningDraft,
  applyWallShift,
  flipDoor,
  useOpeningPreview,
  useSetupStore,
  useWallPreview,
  type OpeningPreview,
  type RoomChange,
  type WallPreview,
} from '../../store/setupStore';
import { useUiStore } from '../../store/uiStore';
import { enterInterior, useWizardStore } from '../../store/wizard';

const sizeText = (w: number, d: number) => `${formatCm(w)} × ${formatCm(d)}`;

/** Поле размера одной комнаты поперёк линии: ввод нового размера задаёт сдвиг линии. */
function RoomDimField({ change, preview }: { change: RoomChange; preview: WallPreview }) {
  const id = useId();
  const across = preview.line.orientation === 'horizontal' ? 'depthCm' : 'widthCm';
  const label = preview.line.orientation === 'horizontal' ? 'длина' : 'ширина';
  const sign = preview.line.before.some((r) => r.id === change.id) ? 1 : -1;
  const current = Math.round(change.before[across]);
  const shown = Math.round(current + sign * preview.deltaCm);
  // Черновик ввода живёт только пока поле редактируется; иначе показывается размер из предпросмотра.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = draft ?? String(shown);

  const commit = () => {
    if (draft === null) return;
    const r = parseCmInput(draft, { min: ROOM_MIN_CM, max: ROOM_MAX_CM });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    setDraft(null);
    useSetupStore.getState().setDelta(sign * (r.value - current));
  };

  return (
    <li className="room-change" data-room-id={change.id}>
      <label htmlFor={id}>
        {change.name}: {label}, см
      </label>
      <input
        id={id}
        inputMode="numeric"
        value={text}
        aria-invalid={!!error}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            e.preventDefault();
          } else if (e.key === 'Escape') {
            setDraft(null);
            setError(null);
          }
        }}
      />
      <span className="room-change-size">
        {sizeText(change.before.widthCm, change.before.depthCm)}
        {change.after && preview.deltaCm !== 0 && <> → <strong>{sizeText(change.after.widthCm, change.after.depthCm)}</strong></>}
      </span>
      {error && <span className="field-error">{error}</span>}
    </li>
  );
}

function WallEditor() {
  const preview = useWallPreview();
  const message = useSetupStore((s) => s.message);
  if (!preview) {
    return (
      <section className="setup-section" aria-label="Стена">
        <h3>Размеры помещений</h3>
        <p className="field-hint">Выберите стену на плане: её можно перетащить мышью или задать новый размер числом. Противоположная стена остаётся на месте. Окно или дверь тоже выбираются на плане.</p>
        {message && <p className="field-error" data-testid="setup-reason">{message}</p>}
      </section>
    );
  }
  const { line, proposal, deltaCm } = preview;
  const invalid = proposal && !proposal.ok ? proposal.issues[0]?.message : null;
  const names = [...line.before, ...line.after].map((r) => r.name).join(', ');
  return (
    <section className="setup-section" aria-label="Стена" data-testid="wall-editor">
      <h3>{line.exterior ? 'Внешняя стена' : 'Перегородка'}</h3>
      <p className="field-hint">
        {line.wallIds.length > 1 ? `Сдвигается вся прямая линия (${line.wallIds.length} участка): ` : 'Сдвигается стена: '}
        {names}.
      </p>
      {line.exterior && <p className="notice">Меняется внешний контур: общая площадь квартиры изменится. Мебель не масштабируется.</p>}
      <ul className="room-changes">
        {preview.rooms.map((c) => (
          <RoomDimField key={c.id} change={c} preview={preview} />
        ))}
      </ul>
      {deltaCm !== 0 && (
        <dl className="scheme-areas" data-testid="area-change">
          <dt>Сдвиг линии</dt>
          <dd>{deltaCm > 0 ? '+' : '−'}{formatCm(Math.abs(deltaCm))}</dd>
          <dt>{AREA_LABELS.clear}</dt>
          <dd>
            {formatM2FromCm2(preview.areaBefore.clear)}
            {preview.areaAfter && <> → {formatM2FromCm2(preview.areaAfter.clear)}</>}
          </dd>
          <dt>{AREA_LABELS.outer}</dt>
          <dd>
            {formatM2FromCm2(preview.areaBefore.outer)}
            {preview.areaAfter && <> → {formatM2FromCm2(preview.areaAfter.outer)}</>}
          </dd>
        </dl>
      )}
      {invalid && <p className="field-error" role="alert" data-testid="setup-reason">Нельзя применить: {invalid}</p>}
      {!invalid && message && <p className="field-error" data-testid="setup-reason">{message}</p>}
      <div className="wizard-actions">
        <button type="button" className="btn-primary" disabled={deltaCm === 0 || !!invalid} onClick={applyWallShift}>
          Применить
        </button>
        <button type="button" disabled={deltaCm === 0} onClick={() => useSetupStore.getState().reset()}>
          Сбросить
        </button>
        <button type="button" onClick={() => useSetupStore.getState().selectWall(null)}>
          Снять выбор
        </button>
      </div>
    </section>
  );
}

/** Числовое поле проёма: черновик живёт, пока поле редактируется; Enter или уход фокуса — в предпросмотр. */
function OpeningField({
  label,
  value,
  range,
  allowZero,
  onCommit,
}: {
  label: string;
  value: number;
  range: { min: number; max: number };
  allowZero?: boolean;
  onCommit(v: number): void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const r = parseCmInput(draft, range, { allowZero });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    setDraft(null);
    if (r.value !== Math.round(value)) onCommit(r.value);
  };
  return (
    <li className="room-change">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="numeric"
        value={draft ?? String(Math.round(value))}
        aria-invalid={!!error}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            e.preventDefault();
          } else if (e.key === 'Escape') {
            setDraft(null);
            setError(null);
          }
        }}
      />
      {error && <span className="field-error">{error}</span>}
    </li>
  );
}

/** В какую комнату открывается створка: комната на стороне `swing` относительно стены. */
function swingInto(a: Apartment, o: Opening): string {
  if (o.kind !== 'door') return '';
  const owners = roomsOfWall(a, o.wallId);
  if (owners.length === 1) return roomSideOfWall(a, o.wallId, owners[0]!.id) === o.swing ? 'внутрь квартиры' : 'наружу';
  const into = owners.find((r) => roomSideOfWall(a, o.wallId, r.id) === o.swing);
  return into ? `в комнату «${into.name}»` : '';
}

const patch = (p: OpeningPatch) => useSetupStore.getState().patchOpening(p);

function OpeningEditor({ apartment, preview }: { apartment: Apartment; preview: OpeningPreview }) {
  const message = useSetupStore((s) => s.message);
  const draft = useSetupStore((s) => s.openingDraft);
  const o = apartment.openings[preview.id];
  if (!o) return null;
  const axis = openingAxis(apartment, o.wallId);
  const lim = o.kind === 'door' ? OPENING_LIMITS.door : OPENING_LIMITS.window;
  const proposal = preview.proposal;
  const invalid = proposal && !proposal.ok ? proposal.issues[0]?.message : null;
  const shown = proposal?.ok ? (proposal.candidate.openings[o.id] ?? o) : (preview.ghost?.openings[o.id] ?? o);
  const free = preview.free;
  const low = preview.lowEdge;
  const hasDraft = Object.keys(draft).length > 0;
  const edgeName = axis === 'x' ? 'левого' : 'верхнего';
  const edgeNameEnd = axis === 'x' ? 'правого' : 'нижнего';

  return (
    <section className="setup-section" aria-label="Проём" data-testid="opening-editor">
      <h3>{o.kind === 'door' ? 'Дверь' : 'Окно'}</h3>
      <p className="field-hint">
        {openingLabel(apartment, o)}. Двигается вдоль своей стены, меняются ширина и высота; перенос на другую стену не предусмотрен.
        Мышью проём можно перетащить вдоль стены.
      </p>
      <ul className="room-changes">
        {free && low !== null && (
          <OpeningField
            label={`От ${edgeName} края стены до проёма, см`}
            value={low - free[0]}
            range={{ min: 0, max: 5000 }}
            allowZero
            onCommit={(v) => patch({ lowEdgeCm: free[0] + v })}
          />
        )}
        <OpeningField
          label={`Ширина, см (${lim.width[0]}–${lim.width[1]})`}
          value={shown.widthCm}
          range={{ min: lim.width[0], max: lim.width[1] }}
          onCommit={(v) => patch({ widthCm: v })}
        />
        <OpeningField
          label={`Высота, см (${lim.height[0]}–${lim.height[1]})`}
          value={shown.heightCm}
          range={{ min: lim.height[0], max: lim.height[1] }}
          onCommit={(v) => patch({ heightCm: v })}
        />
        {shown.kind === 'window' && (
          <OpeningField
            label={`Подоконник, см (${OPENING_LIMITS.window.sill[0]}–${OPENING_LIMITS.window.sill[1]})`}
            value={shown.sillCm}
            range={{ min: OPENING_LIMITS.window.sill[0], max: OPENING_LIMITS.window.sill[1] }}
            allowZero
            onCommit={(v) => patch({ sillCm: v })}
          />
        )}
      </ul>
      {free && low !== null && (
        <p className="field-hint" data-testid="opening-free">
          До {edgeNameEnd} края стены: {formatCm(free[1] - (low + shown.widthCm))}. Свободный участок стены: {formatCm(free[1] - free[0])}.
        </p>
      )}
      {o.kind === 'door' && (
        <div className="door-swing">
          <p className="field-hint" data-testid="door-swing">Створка открывается {swingInto(apartment, o)}.</p>
          <div className="wizard-actions">
            <button type="button" onClick={() => flipDoor('swing')}>Открывать в другую сторону</button>
            <button type="button" onClick={() => flipDoor('hinge')}>Петли с другого края</button>
          </div>
        </div>
      )}
      {invalid && <p className="field-error" role="alert" data-testid="setup-reason">Нельзя применить: {invalid}</p>}
      {!invalid && message && <p className="field-error" data-testid="setup-reason">{message}</p>}
      <div className="wizard-actions">
        <button type="button" className="btn-primary" disabled={!hasDraft || !!invalid} onClick={applyOpeningDraft}>Применить</button>
        <button type="button" disabled={!hasDraft} onClick={() => useSetupStore.getState().reset()}>Сбросить</button>
        <button type="button" onClick={() => useSetupStore.getState().selectOpening(null)}>Снять выбор</button>
      </div>
    </section>
  );
}

function CeilingField({ heightCm }: { heightCm: number }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = draft ?? String(heightCm);
  const commit = () => {
    if (draft === null) return;
    const r = parseCmInput(draft, { min: CEILING_MIN_CM, max: CEILING_MAX_CM });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setDraft(null);
    if (r.value === heightCm) {
      setError(null);
      return;
    }
    const err = applyCeilingHeight(r.value);
    setError(err ? `Нельзя применить: ${err}` : null);
  };
  return (
    <div className="field field-inline">
      <label htmlFor={id}>Высота потолка, см</label>
      <input
        id={id}
        inputMode="numeric"
        value={text}
        aria-invalid={!!error}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            e.preventDefault();
          }
        }}
      />
      <p className={error ? 'field-error' : 'field-hint'} data-testid="ceiling-message">
        {error ?? `Одна для всей квартиры, от ${CEILING_MIN_CM} до ${CEILING_MAX_CM} см.`}
      </p>
    </div>
  );
}

/**
 * Шаг 3: настройка квартиры (этап 8). Стену выбирают на плане и сдвигают мышью или
 * числом; изменение показывается заранее и применяется целиком либо не применяется.
 */
export function SetupStep() {
  const apartment = useProjectStore(selectApartment);
  const canUndo = useProjectStore(selectCanUndo);
  const canRedo = useProjectStore(selectCanRedo);
  const templateId = useWizardStore((s) => s.templateId);
  const openingPreview = useOpeningPreview();
  const t = templateId ? templateById(templateId) : null;
  if (!apartment) return null;
  const furnitureCount = Object.keys(apartment.furniture).length;

  return (
    <div className="setup">
      <aside className="setup-panel">
        <h2>Настройка квартиры</h2>
        {t && <p className="muted">Схема {t.code}: {t.description}</p>}
        <div className="wizard-actions">
          <button type="button" disabled={!canUndo} onClick={() => useProjectStore.getState().undo()} title="Ctrl+Z">Отменить</button>
          <button type="button" disabled={!canRedo} onClick={() => useProjectStore.getState().redo()} title="Ctrl+Y">Повторить</button>
        </div>
        <dl className="scheme-areas">
          <dt>{AREA_LABELS.clear}</dt>
          <dd data-testid="setup-clear-area">{formatM2FromCm2(totalClearAreaCm2(apartment))}</dd>
          <dt>{AREA_LABELS.outer}</dt>
          <dd data-testid="setup-outer-area">{formatM2FromCm2(outerContourAreaCm2(apartment))}</dd>
          <dt>Мебель</dt>
          <dd data-testid="setup-furniture">{furnitureCount === 0 ? 'нет' : `${furnitureCount} шт.`}</dd>
        </dl>
        <CeilingField heightCm={apartment.ceilingHeightCm} />
        {openingPreview ? <OpeningEditor apartment={apartment} preview={openingPreview} /> : <WallEditor />}
        <div className="wizard-actions wizard-actions-column">
          <button type="button" className="btn-primary" onClick={enterInterior}>Перейти к интерьеру</button>
          <button type="button" onClick={() => useUiStore.getState().setStage('layout')}>Назад к схемам</button>
        </div>
      </aside>
      <section className="setup-plan" aria-label="План квартиры">
        <PlanView />
      </section>
    </div>
  );
}
