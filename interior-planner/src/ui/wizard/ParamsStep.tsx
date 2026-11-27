import { useId, useState } from 'react';
import { areaRange, parseAreaInput } from '../../layouts/ranking';
import { useUiStore } from '../../store/uiStore';
import { useWizardStore } from '../../store/wizard';

const OPTIONS = [
  { n: 1 as const, label: '1 комната', hint: 'студия или однокомнатная' },
  { n: 2 as const, label: '2 комнаты', hint: 'с кухней-гостиной или отдельной кухней' },
  { n: 3 as const, label: '3 комнаты', hint: 'с кухней-гостиной или отдельной кухней' },
];

/** Шаг 1: число жилых комнат и примерная площадь (SPEC §8, задача 7.1). */
export function ParamsStep() {
  const livingRooms = useWizardStore((s) => s.livingRooms);
  const areaText = useWizardStore((s) => s.areaText);
  const [touched, setTouched] = useState(false);
  const areaId = useId();
  const errId = useId();
  const parsed = parseAreaInput(areaText);
  const showError = touched && !parsed.ok;
  const canGo = livingRooms !== null && parsed.ok;
  const range = livingRooms ? areaRange(livingRooms) : null;

  return (
    <form
      className="wizard-step"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (canGo) useUiStore.getState().setStage('layout');
      }}
    >
      <h2>Параметры квартиры</h2>
      <fieldset className="room-count">
        <legend>Сколько жилых комнат?</legend>
        <p className="field-hint">Кухня-гостиная считается одной жилой комнатой.</p>
        <div className="room-count-options">
          {OPTIONS.map((o) => (
            <label key={o.n} className={`room-count-option${livingRooms === o.n ? ' is-checked' : ''}`}>
              <input
                type="radio"
                name="living-rooms"
                value={o.n}
                checked={livingRooms === o.n}
                onChange={() => useWizardStore.getState().setLivingRooms(o.n)}
              />
              <span className="room-count-label">{o.label}</span>
              <span className="room-count-hint">{o.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor={areaId}>Примерная площадь квартиры, м²</label>
        <input
          id={areaId}
          inputMode="decimal"
          autoComplete="off"
          value={areaText}
          placeholder="например, 52"
          aria-invalid={showError}
          aria-describedby={errId}
          onChange={(e) => useWizardStore.getState().setAreaText(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        <p id={errId} className={showError ? 'field-error' : 'field-hint'}>
          {showError && !parsed.ok
            ? parsed.error
            : 'Сумма площадей помещений без стен. Это ориентир для подбора схемы, а не точный размер.'}
        </p>
        {range && <p className="field-hint">Площадь распределяется между всеми комнатами схемы поровну по пропорциям. Минимальный размер для этого числа комнат — от {range[0].toFixed(1).replace('.', ',')} м².</p>}
      </div>

      <div className="wizard-actions">
        <button type="submit" className="btn-primary" disabled={livingRooms === null}>
          Подобрать схему
        </button>
        {livingRooms === null && <span className="field-hint">Сначала выберите число комнат.</span>}
      </div>
    </form>
  );
}
