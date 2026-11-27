import { useEffect, useRef } from 'react';
import { formatCm, formatM2FromCm2 } from '../../domain/units';
import { parseAreaInput, rankTemplates } from '../../layouts/ranking';
import { templateById } from '../../layouts/templates';
import { useUiStore } from '../../store/uiStore';
import { cancelReplace, chooseTemplate, confirmReplace, useWizardStore } from '../../store/wizard';
import { SchemePreview } from './SchemePreview';

const fmt = (m2: number) => m2.toFixed(1).replace('.', ',');

/** Шаг 2: подбор схемы по числу комнат и площади (задача 7.3). */
export function LayoutStep() {
  const livingRooms = useWizardStore((s) => s.livingRooms);
  const areaText = useWizardStore((s) => s.areaText);
  const selected = useWizardStore((s) => s.templateId);
  const selectedScale = useWizardStore((s) => s.templateScale);
  const pending = useWizardStore((s) => s.pendingTemplateId);
  const area = parseAreaInput(areaText);
  if (!livingRooms || !area.ok) {
    return (
      <div className="wizard-step">
        <p>Сначала укажите параметры квартиры.</p>
        <button type="button" onClick={() => useUiStore.getState().setStage('params')}>Назад</button>
      </div>
    );
  }
  const ranked = rankTemplates(livingRooms, area.value);
  const pendingT = pending ? templateById(pending) : null;

  return (
    <div className="wizard-step wizard-step-wide">
      <h2>Выберите похожую схему</h2>
      <p className="notice">
        Схемы приблизительные: по одной площади нельзя восстановить вашу квартиру. Все комнаты схемы увеличены пропорционально,
        чтобы площадь была близка к введённой ({fmt(area.value)} м²); меньше стартового размера схема не бывает. Стены, окна и двери
        уточняются на следующем шаге.
      </p>
      <ul className="scheme-list">
        {ranked.map((r, i) => {
          const t = r.template;
          const isSelected = selected === t.id && Math.abs(selectedScale - r.scale) < 0.001;
          return (
            <li key={t.id} className={`scheme-card${isSelected ? ' is-selected' : ''}`} data-template-id={t.id}>
              <div className="scheme-head">
                <h3>Схема {t.code}</h3>
                {i === 0 && <span className="badge">Ближе всего по площади</span>}
                {isSelected && <span className="badge badge-muted">Выбрана</span>}
              </div>
              <SchemePreview apartment={t.apartment} label={`Схема ${t.code}`} />
              <p className="scheme-desc">{t.description}</p>
              <dl className="scheme-areas">
                <dt>Площадь помещений (без стен)</dt>
                <dd data-testid="scheme-area">{formatM2FromCm2(t.clearAreaCm2)}</dd>
                <dt>Площадь по внешнему контуру (со стенами)</dt>
                <dd>{formatM2FromCm2(t.outerAreaCm2)}</dd>
                <dt>Отличие от введённой</dt>
                <dd>{r.deltaM2 === 0 ? 'совпадает' : `${r.deltaM2 > 0 ? 'больше' : 'меньше'} на ${fmt(Math.abs(r.deltaM2))} м²`}</dd>
              </dl>
              <details>
                <summary>Состав помещений</summary>
                <ul className="scheme-rooms">
                  {t.composition.map((c) => (
                    <li key={c.name}>
                      {c.name}: {formatCm(c.widthCm)} × {formatCm(c.depthCm)}, {formatM2FromCm2(c.areaCm2)}
                    </li>
                  ))}
                </ul>
              </details>
              <button type="button" className="btn-primary" onClick={() => chooseTemplate(t.id, r.scale)}>
                {isSelected ? 'Продолжить с этой схемой' : 'Выбрать'}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="wizard-actions">
        <button type="button" onClick={() => useUiStore.getState().setStage('params')}>Назад к параметрам</button>
      </div>

      {pendingT && <ReplaceDialog code={pendingT.code} />}
    </div>
  );
}

/** Подтверждение замены квартиры; фокус — на безопасном действии «Оставить текущую». */
function ReplaceDialog({ code }: { code: string }) {
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keepRef.current?.focus();
  }, []);
  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="replace-title" aria-describedby="replace-text">
        <h3 id="replace-title">Заменить квартиру схемой {code}?</h3>
        <p id="replace-text">
          В текущей квартире есть изменения. Новая схема заменит её целиком: размеры, расставленная мебель и отделка будут
          потеряны, история отмены очистится.
        </p>
        <div className="wizard-actions">
          <button type="button" className="btn-danger" onClick={confirmReplace}>Заменить</button>
          <button type="button" ref={keepRef} onClick={cancelReplace}>Оставить текущую</button>
        </div>
      </div>
    </div>
  );
}
