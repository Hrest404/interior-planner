import { useTimeStore } from '../store/timeStore';
import { formatHour, HOUR_PRESETS } from '../scene3d/timeOfDay';

const PRESETS: { label: string; hour: number }[] = [
  { label: 'Утро', hour: HOUR_PRESETS.morning },
  { label: 'День', hour: HOUR_PRESETS.day },
  { label: 'Вечер', hour: HOUR_PRESETS.evening },
  { label: 'Ночь', hour: HOUR_PRESETS.night },
];

/** Время суток (20.2): ползунок 0–24 ч и быстрые кнопки. Не входит в проект и историю отмены. */
export function TimeControl() {
  const hour = useTimeStore((s) => s.hour);
  const setHour = useTimeStore((s) => s.setHour);
  return (
    <fieldset className="time-control">
      <legend className="visually-hidden">Время суток</legend>
      <label className="time-slider">
        <span>Время суток</span>
        <input
          type="range"
          min={0}
          max={24}
          step={0.25}
          value={hour}
          onChange={(e) => setHour(Number(e.target.value))}
          data-testid="time-slider"
          aria-valuetext={formatHour(hour)}
        />
        <output data-testid="time-value">{formatHour(hour)}</output>
      </label>
      {PRESETS.map((p) => (
        <button key={p.label} type="button" className={hour === p.hour ? 'is-active' : ''} onClick={() => setHour(p.hour)}>
          {p.label}
        </button>
      ))}
    </fieldset>
  );
}
