import type { GuidedEngine, GuidedPanel } from '../guided/types';
import type { GuidedPacing, Scene, StudioGuidedPanelNamespace } from './types';
import { clamp } from './util';

interface InteractionRecord {
  index: number;
  cleanup: (() => void) | null;
  cleaned: boolean;
}

interface GuidedState {
  engine: GuidedEngine;
  panel: GuidedPanel | null;
  interaction: InteractionRecord | null;
}

/** The player-owned state a guided bridge reads and writes. */
export interface GuidedHost {
  readonly scene: Scene;
  duration(): number;
  setTime(value: number): void;
  setPlaying(value: boolean): void;
  clearTimestamp(): void;
  drawCurrent(): void;
  updateUI(): void;
  showControls(): void;
  scheduleFrame(): void;
  cancelFrame(): void;
  panelHasFocus(): boolean;
  isDestroyed(): boolean;
}

export interface GuidedBridge {
  readonly engine: GuidedEngine;
  activeIndex(): number | null;
  hasInteraction(): boolean;
  sync(focusHeading?: boolean): void;
  settle(focusHeading?: boolean): void;
  dispatch(action: string, value?: number): void;
  replay(): void;
  retry(): void;
  setPacing(value: GuidedPacing): void;
  submit(index: number): void;
  reveal(): void;
  complete(): void;
  continue(): void;
  releaseInteraction(): void;
  mountPanel(
    root: HTMLElement,
    nav: HTMLElement,
    labels: Record<string, string>,
    namespace: StudioGuidedPanelNamespace | undefined
  ): void;
  destroy(): void;
}

/**
 * Connects a guided engine to the player clock and an optional panel.
 * The engine owns checkpoint progress; this bridge only mirrors it and
 * guarantees each scene interaction is cleaned up exactly once.
 */
export function createGuidedBridge(engine: GuidedEngine, host: GuidedHost): GuidedBridge {
  const state: GuidedState = { engine, panel: null, interaction: null };

  function activeIndex(): number | null {
    const active = engine.active;
    return active === undefined || active === null ? null : active;
  }

  function hasInteraction(): boolean {
    return state.interaction !== null;
  }

  function closeInteraction(): void {
    const record = state.interaction;
    if (!record) return;
    state.interaction = null;
    if (record.cleaned) return;
    record.cleaned = true;
    if (record.cleanup) {
      try {
        record.cleanup();
      } catch {
        // A scene cleanup must not break the player.
      }
    }
  }

  function syncInteraction(): void {
    const active = activeIndex();
    let record = state.interaction;
    // Each opening has its own lifetime: a different checkpoint closes it.
    if (record && record.index !== active) {
      closeInteraction();
      record = null;
    }
    if (record || active === null) return;
    const checkpoints = engine.checkpoints || [];
    const checkpoint = checkpoints[active];
    if (!checkpoint || checkpoint.kind !== 'interaction') return;
    if (typeof host.scene.beginInteraction !== 'function') {
      // Without the hook the prompt is an informational pause.
      engine.complete();
      return;
    }
    if (checkpoint.resetsSimulation === true && typeof host.scene.reset === 'function') {
      host.scene.reset();
    }
    // Draw the authored frame before handing the picture to the scene.
    host.drawCurrent();
    const current: InteractionRecord = { index: active, cleanup: null, cleaned: false };
    state.interaction = current;
    const done = (): void => {
      // done() from an earlier opening must never resolve a later one.
      if (host.isDestroyed() || state.interaction !== current) return;
      engine.complete();
      sync();
    };
    const cleanup = host.scene.beginInteraction(checkpoint, done);
    if (typeof cleanup === 'function') {
      if (state.interaction === current) {
        current.cleanup = cleanup;
      } else if (!current.cleaned) {
        // The interaction closed synchronously; still clean up exactly once.
        current.cleaned = true;
        try {
          cleanup();
        } catch {
          // A scene cleanup must not break the player.
        }
      }
    }
  }

  function renderPanel(focusHeading: boolean): void {
    const panel = state.panel;
    if (!panel) return;
    // The panel owns its render diff and focus restoration.
    panel.render(engine, focusHeading);
  }

  function sync(focusHeading = false): void {
    const duration = host.duration();
    const value = Number(engine.time);
    if (Number.isFinite(value)) host.setTime(clamp(value, 0, duration));
    const playing = Boolean(engine.playing);
    host.setPlaying(playing);
    if (!playing) host.clearTimestamp();
    syncInteraction();
    host.drawCurrent();
    host.updateUI();
    host.showControls();
    renderPanel(focusHeading);
  }

  function settle(focusHeading = false): void {
    sync(focusHeading);
    if (host.isDestroyed()) return;
    if (engine.playing) {
      host.clearTimestamp();
      host.scheduleFrame();
    } else {
      host.cancelFrame();
    }
  }

  function dispatch(action: string, value?: number): void {
    if (host.isDestroyed()) return;
    if (action === 'submit') {
      if (value !== undefined) engine.submit(value);
    } else if (action === 'reveal') {
      engine.reveal();
    } else if (action === 'retry') {
      engine.retry();
      settle(true);
      return;
    } else if (action === 'continue') {
      engine.continue();
    } else {
      return;
    }
    settle();
  }

  function run(action: () => void, focusHeading = false): void {
    if (host.isDestroyed()) return;
    action();
    settle(focusHeading);
  }

  function replay(): void {
    run(() => engine.replay());
  }

  function retry(): void {
    run(() => engine.retry(), true);
  }

  function setPacing(value: GuidedPacing): void {
    const focusHeading = host.panelHasFocus();
    run(() => engine.setPacing(value), focusHeading);
  }

  function submit(index: number): void {
    run(() => engine.submit(index));
  }

  function reveal(): void {
    run(() => engine.reveal());
  }

  function complete(): void {
    run(() => engine.complete());
  }

  function continuePlayback(): void {
    run(() => engine.continue());
  }

  function mountPanel(
    root: HTMLElement,
    nav: HTMLElement,
    labels: Record<string, string>,
    namespace: StudioGuidedPanelNamespace | undefined
  ): void {
    if (!namespace || typeof namespace.mount !== 'function') return;
    state.panel = namespace.mount(root, nav, labels, dispatch);
  }

  function destroy(): void {
    closeInteraction();
    const panel = state.panel;
    state.panel = null;
    if (panel) {
      try {
        panel.destroy();
      } catch {
        // The panel may already be gone.
      }
    }
  }

  return {
    engine,
    activeIndex,
    hasInteraction,
    sync,
    settle,
    dispatch,
    replay,
    retry,
    setPacing,
    submit,
    reveal,
    complete,
    continue: continuePlayback,
    releaseInteraction: closeInteraction,
    mountPanel,
    destroy
  };
}
