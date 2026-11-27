import { Component, useMemo, useState, type ReactNode } from 'react';

/** Поддерживает ли браузер WebGL 2 (нужен three.js r187 и режиму «Качественный снимок»). */
function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="scene-fallback" role="alert" data-testid="scene-fallback">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

class Boundary extends Component<{ onRetry(): void; children: ReactNode }, { error: string | null }> {
  override state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  override render() {
    if (this.state.error === null) return this.props.children;
    return (
      <Message title="Не удалось показать 3D-сцену">
        <p>План и список комнат работают как прежде. Причина: {this.state.error}</p>
        <button
          type="button"
          onClick={() => {
            this.setState({ error: null });
            this.props.onRetry();
          }}
        >
          Повторить
        </button>
      </Message>
    );
  }
}

/**
 * Защита 3D-вида (задача 18.5): без WebGL 2 — понятное сообщение вместо пустого экрана,
 * сбой отрисовки не роняет приложение, а предлагает повтор. 2D-план остаётся рабочим.
 */
export function SceneGuard({ children }: { children: ReactNode }) {
  const supported = useMemo(() => supportsWebGL2(), []);
  const [attempt, setAttempt] = useState(0);
  if (!supported) {
    return (
      <Message title="3D недоступно в этом браузере">
        <p>Не найден WebGL 2. Откройте приложение в актуальном Chrome или Edge и включите аппаратное ускорение графики. 2D-план работает без 3D.</p>
      </Message>
    );
  }
  return (
    <Boundary key={attempt} onRetry={() => setAttempt((n) => n + 1)}>
      {children}
    </Boundary>
  );
}
