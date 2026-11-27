import { useEffect } from 'react';
import { PlanView } from './plan2d/PlanView';
import { SceneGuard } from './scene3d/SceneGuard';
import { RoomScene } from './scene3d/RoomScene';
import { sceneProbe } from './scene3d/sceneProbe';
import { useDragStore } from './interaction/drag';
import { selectApartment, useProjectStore } from './store/projectStore';
import { goThroughDoor, goToRoom } from './store/navigation';
import { installSyncGuards } from './store/syncGuards';
import { useLightStore } from './store/lightStore';
import { useUiStore, type Stage } from './store/uiStore';
import { leaveInterior, useWizardStore } from './store/wizard';
import { TECH_ROOM_ID, techApartment } from './tech/techApartment';
import { CatalogPanel } from './ui/CatalogPanel';
import { RoomList } from './ui/RoomList';
import { FinishPanel } from './ui/FinishPanel';
import { FloorPanel } from './ui/FloorPanel';
import { QualityButton } from './ui/QualityDialog';
import { WalkButton, WalkHint } from './ui/WalkMode';
import { RoomLightSwitch } from './ui/RoomLightSwitch';
import { TimeControl } from './ui/TimeControl';
import { StatusBar } from './ui/StatusBar';
import { useEditorHotkeys } from './ui/useEditorHotkeys';
import { useHistoryHotkeys } from './ui/useHistoryHotkeys';
import { LayoutStep } from './ui/wizard/LayoutStep';
import { ParamsStep } from './ui/wizard/ParamsStep';
import { SetupStep } from './ui/wizard/SetupStep';

// Доступ для браузерных проверок и замеров в режиме разработки (не попадает в сборку).
if (import.meta.env.DEV) {
  Object.assign(window, { __planner: { project: useProjectStore, ui: useUiStore, drag: useDragStore, wizard: useWizardStore, light: useLightStore, scene: sceneProbe, nav: { goToRoom, goThroughDoor } } });
}

const STEPS: { stage: Stage; label: string }[] = [
  { stage: 'params', label: 'Параметры' },
  { stage: 'layout', label: 'Схема' },
  { stage: 'setup', label: 'Настройка' },
  { stage: 'interior', label: 'Интерьер' },
];

function Stepper({ stage }: { stage: Stage }) {
  const current = STEPS.findIndex((s) => s.stage === stage);
  return (
    <ol className="stepper" aria-label="Шаги">
      {STEPS.map((s, i) => (
        <li key={s.stage} className={i === current ? 'is-current' : i < current ? 'is-done' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="stepper-num">{i + 1}</span> {s.label}
        </li>
      ))}
    </ol>
  );
}

function Interior() {
  const walking = useUiStore((s) => s.walking);
  const apartment = useProjectStore(selectApartment);
  const activeRoomId = useUiStore((s) => s.activeRoomId);
  const room = apartment && activeRoomId ? apartment.rooms[activeRoomId] : undefined;
  return (
    <>
      <div className="interior-bar">
        <button type="button" onClick={leaveInterior}>← Настройка квартиры</button>
        <span className="muted" data-testid="active-room">{room ? room.name : ''}</span>
        <span className="muted interior-hint" data-testid="interior-hint">Размеры стен, проёмы и высота потолка меняются в настройке квартиры.</span>
        <button type="button" onClick={() => useUiStore.getState().resetCamera()} data-testid="camera-reset">Сбросить вид</button>
        <TimeControl />
        <RoomLightSwitch roomId={room?.id ?? null} />
        <WalkButton />
        <QualityButton />
      </div>
      <div className={`workspace${walking ? ' is-walking' : ''}`}>
        <div className="side-panel">
          <RoomList />
          <FinishPanel />
          <FloorPanel />
          <CatalogPanel />
        </div>
        <section className="plan-pane" aria-label="План">
          <PlanView />
        </section>
        <main className="app-main" data-testid="scene-root" aria-label="3D-комната">
          {walking && <WalkHint />}
          <SceneGuard>
            <RoomScene />
          </SceneGuard>
        </main>
      </div>
      <StatusBar />
    </>
  );
}

/**
 * Стартовый сценарий (этап 7): параметры → схема → настройка → интерьер.
 * Адрес `/?tech` открывает техническую сцену этапов 4–6 сразу на шаге интерьера
 * (для браузерных проверок и замеров).
 */
export function App() {
  useHistoryHotkeys();
  useEditorHotkeys();
  const stage = useUiStore((s) => s.stage);

  useEffect(() => installSyncGuards(), []);

  useEffect(() => {
    if (useProjectStore.getState().history) return;
    if (new URLSearchParams(window.location.search).has('tech')) {
      useProjectStore.getState().load(techApartment());
      useUiStore.getState().setActiveRoom(TECH_ROOM_ID);
      useUiStore.getState().setStage('interior');
    }
  }, []);

  return (
    <div className={`app app-stage-${stage}`}>
      <header className="app-header">
        <h1>Планировщик квартиры</h1>
        <Stepper stage={stage} />
      </header>
      {stage === 'params' && <ParamsStep />}
      {stage === 'layout' && <LayoutStep />}
      {stage === 'setup' && <SetupStep />}
      {stage === 'interior' && <Interior />}
    </div>
  );
}
