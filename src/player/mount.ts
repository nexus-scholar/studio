import { createPlayerApi } from './api';
import { createClock } from './clock';
import { createControls } from './controls';
import type { ControlActions, Controls } from './controls';
import { closestSafe, focusElement } from './dom';
import { createStageEnvironment, resolveDocument } from './environment';
import { scope } from './globals';
import { createGuidedBridge } from './guided';
import type { GuidedBridge } from './guided';
import { bindKeyboard } from './keyboard';
import {
  acquireStageTabIndex,
  destroyPreviousInstance,
  registerInstance,
  releaseStageTabIndex,
  unregisterInstance
} from './lifecycle';
import { resolveLabels } from './labels';
import type { GuidedEngine, MotionMode, Player, PlayerMode, PlayerOptions, Scene } from './types';
import { clamp, sceneDuration } from './util';

function isMotionMode(value: unknown): value is MotionMode {
  return value === 'auto' || value === 'smooth' || value === 'reduced';
}

/**
 * Mount a player over a stage. Re-mounting the same stage replaces the
 * previous player; destroy() is idempotent and safe to call mid-playback.
 */
export function mount(root: HTMLElement, scene: Scene, options?: PlayerOptions | null): Player {
  if (!root || typeof root !== 'object' || typeof root.appendChild !== 'function') {
    throw new TypeError('Studio.mount: root must be a DOM element');
  }
  if (!scene || (typeof scene !== 'object' && typeof scene !== 'function')) {
    throw new TypeError('Studio.mount: scene is required');
  }

  let opts: PlayerOptions;
  if (options === undefined || options === null) opts = {};
  else if (typeof options !== 'object') throw new TypeError('Studio.mount: options must be an object');
  else opts = options;

  const requestedMode = opts.mode;
  let mode: PlayerMode;
  if (requestedMode === undefined || requestedMode === null) {
    mode = typeof scene.draw === 'function' && sceneDuration(scene) > 0 ? 'animation' : 'interactive';
  } else {
    mode = requestedMode;
  }
  if (mode !== 'interactive' && mode !== 'animation') {
    throw new RangeError('Studio.mount: unsupported mode "' + String(mode) + '"');
  }
  if (mode === 'animation') {
    if (typeof scene.draw !== 'function') {
      throw new TypeError('Studio.mount: animation scenes must provide draw(seconds, state)');
    }
    if (!(sceneDuration(scene) > 0)) {
      throw new TypeError('Studio.mount: animation scenes must provide a positive finite duration (seconds)');
    }
  }

  const doc: Document = resolveDocument(root);

  const labels = resolveLabels(opts.labels ?? opts.label);

  // Guided experiences are an animation-only extension. Without the
  // `guided` option every line below behaves exactly like the 0.2 player.
  // Validate/create before tearing down a working previous player or mutating
  // the stage so an invalid config leaves the existing mount operational.
  let guidedEngine: GuidedEngine | null = null;
  if (opts.guided !== undefined && opts.guided !== null) {
    if (mode !== 'animation') {
      throw new TypeError('Studio.mount: guided experiences require animation mode');
    }
    const guidedNamespace = scope.StudioGuided;
    if (!guidedNamespace || typeof guidedNamespace.create !== 'function') {
      throw new TypeError('Studio.mount: guided experiences require StudioGuided (load guided.js first)');
    }
    guidedEngine = guidedNamespace.create(opts.guided, sceneDuration(scene));
  }

  // Re-mounting the same root replaces its previous player cleanly.
  destroyPreviousInstance(root);

  let motionMode: MotionMode = 'auto';
  let requestedMotion: unknown = opts.motion ?? opts.motionMode ?? opts.reducedMotionMode;
  if (typeof opts.reducedMotion === 'boolean') {
    requestedMotion = opts.reducedMotion ? 'reduced' : 'smooth';
  }
  if (isMotionMode(requestedMotion)) motionMode = requestedMotion;

  let destroyed = false;
  let playing = false;
  let currentTime = 0;
  let lastTimestamp: number | null = null;
  let lastWidth: number | null = null;
  let lastHeight: number | null = null;
  let guidedBridge: GuidedBridge | null = null;
  let controls: Controls;
  let stopKeyboard: (() => void) | null = null;

  const environment = createStageEnvironment(root, doc, {
    fullscreenChange: () => {
      if (destroyed) return;
      updateUI();
      notifyResize();
      showControls();
    },
    motionPreferenceChange: () => {
      if (destroyed) return;
      updateUI();
      if (mode === 'animation' && motionMode === 'auto') drawCurrent();
    },
    resize: (width, height) => {
      if (destroyed) return;
      notifyResizeWith(width, height);
    }
  });

  const rootHadTabIndex = acquireStageTabIndex(root);
  const clock = createClock(scope);

  function duration(): number {
    return sceneDuration(scene);
  }

  function effectiveReducedMotion(): boolean {
    if (motionMode === 'reduced') return true;
    if (motionMode === 'smooth') return false;
    return environment.reducedMotion;
  }

  function drawCurrent(): void {
    if (destroyed || mode !== 'animation') return;
    // An open interaction owns the picture; the authored frame returns
    // once it closes (sync draws after cleanup).
    if (guidedBridge && guidedBridge.hasInteraction()) return;
    if (typeof scene.draw !== 'function') {
      throw new TypeError('Studio.mount: animation scenes must provide draw(seconds, state)');
    }
    scene.draw(currentTime, { reducedMotion: effectiveReducedMotion() });
  }

  function updateUI(): void {
    controls.update({
      playing,
      time: currentTime,
      duration: duration(),
      motionMode,
      reducedMotion: effectiveReducedMotion()
    });
  }

  function showControls(): void {
    controls.show();
  }

  function refreshChrome(): void {
    updateUI();
    showControls();
  }

  function cancelFrame(): void {
    clock.cancel();
  }

  function scheduleFrame(): void {
    clock.schedule(tick);
  }

  /** Frame delta in seconds, clamped so a hidden tab never jumps playback. */
  function consumeDelta(timestamp: number): number {
    if (lastTimestamp === null) lastTimestamp = timestamp;
    let delta = (Number(timestamp) - lastTimestamp) / 1000;
    lastTimestamp = Number(timestamp);
    if (!(delta > 0)) delta = 0;
    return Math.min(delta, 1);
  }

  /** Advance the plain timeline; false when playback stopped at the end. */
  function advanceTimeline(delta: number): boolean {
    const total = duration();
    currentTime += delta;
    if (total > 0 && currentTime >= total) {
      currentTime = total;
      playing = false;
      lastTimestamp = null;
      drawCurrent();
      refreshChrome();
      return false;
    }
    drawCurrent();
    updateUI();
    return true;
  }

  function tick(timestamp: number): void {
    if (destroyed || !playing) return;
    const delta = consumeDelta(timestamp);

    if (guidedBridge) {
      // The guided engine owns crossings, ties and gating; it receives an
      // absolute target and may stop short of it at a checkpoint.
      guidedBridge.engine.tick(Math.min(currentTime + delta, duration()));
      guidedBridge.sync();
    } else if (!advanceTimeline(delta)) {
      return;
    }

    if (playing && !destroyed) scheduleFrame();
  }

  function play(): void {
    if (destroyed || mode !== 'animation' || playing) return;
    if (guidedBridge) {
      guidedBridge.engine.play();
      guidedBridge.settle();
      return;
    }
    const total = duration();
    if (total > 0 && currentTime >= total) currentTime = 0;
    playing = true;
    lastTimestamp = null;
    refreshChrome();
    scheduleFrame();
  }

  function pause(): void {
    if (destroyed) return;
    if (guidedBridge) {
      guidedBridge.engine.pause();
      guidedBridge.settle();
      return;
    }
    playing = false;
    lastTimestamp = null;
    cancelFrame();
    refreshChrome();
  }

  function seek(seconds: number): void {
    if (destroyed || mode !== 'animation') return;
    const value = Number(seconds);
    if (!Number.isFinite(value)) return;
    if (guidedBridge) {
      const before = guidedBridge.activeIndex();
      guidedBridge.engine.seek(clamp(value, 0, duration()));
      const after = guidedBridge.activeIndex();
      // An explicit seek that opens a checkpoint moves focus to its heading.
      guidedBridge.settle(after !== null && after !== before);
      return;
    }
    const total = duration();
    currentTime = clamp(value, 0, total);
    lastTimestamp = null;
    if (playing && total > 0 && currentTime >= total) {
      playing = false;
      cancelFrame();
    }
    drawCurrent();
    refreshChrome();
  }

  function reset(): void {
    if (destroyed) return;
    if (guidedBridge) {
      cancelFrame();
      lastTimestamp = null;
      guidedBridge.engine.reset();
      // Release the scene's interaction before resetting its simulation.
      guidedBridge.releaseInteraction();
      if (typeof scene.reset === 'function') scene.reset();
      guidedBridge.settle();
      return;
    }
    playing = false;
    lastTimestamp = null;
    cancelFrame();
    currentTime = 0;
    if (typeof scene.reset === 'function') scene.reset();
    if (mode === 'animation') {
      drawCurrent();
    } else if (typeof scene.reset !== 'function' && typeof scene.draw === 'function') {
      scene.draw(0, { reducedMotion: effectiveReducedMotion() });
    }
    refreshChrome();
  }

  function notifyResizeWith(width: number, height: number): void {
    if (destroyed || typeof scene.resize !== 'function') return;
    const w = Math.round(Number(width) || 0);
    const h = Math.round(Number(height) || 0);
    if (w === lastWidth && h === lastHeight) return;
    lastWidth = w;
    lastHeight = h;
    scene.resize(w, h);
  }

  function notifyResize(): void {
    environment.measure();
  }

  function toggleFullscreen(): void {
    if (destroyed) return;
    environment.toggleFullscreen();
    showControls();
  }

  function cycleMotion(): void {
    if (destroyed || mode !== 'animation') return;
    if (motionMode === 'auto') motionMode = 'smooth';
    else if (motionMode === 'smooth') motionMode = 'reduced';
    else motionMode = 'auto';
    updateUI();
    drawCurrent();
    showControls();
  }

  function togglePlay(): void {
    if (playing) pause();
    else play();
  }

  const actions: ControlActions = {
    togglePlay: () => togglePlay(),
    reset: () => reset(),
    toggleFullscreen: () => toggleFullscreen(),
    cycleMotion: () => cycleMotion(),
    seek: (seconds) => seek(seconds)
  };

  controls = createControls({
    doc,
    root,
    labels,
    mode,
    actions,
    canAutoHide: () => playing && mode === 'animation' &&
      (!guidedBridge || guidedBridge.activeIndex() === null)
  });

  if (guidedEngine) {
    guidedBridge = createGuidedBridge(guidedEngine, {
      scene,
      duration,
      setTime: (value) => {
        currentTime = value;
      },
      setPlaying: (value) => {
        playing = value;
      },
      clearTimestamp: () => {
        lastTimestamp = null;
      },
      drawCurrent,
      updateUI,
      showControls,
      scheduleFrame,
      cancelFrame,
      panelHasFocus: () => Boolean(closestSafe(doc.activeElement, '[data-guided-panel]')),
      isDestroyed: () => destroyed
    });
  }

  const api = createPlayerApi({
    play,
    pause,
    seek,
    reset,
    destroy,
    time: () => currentTime,
    playing: () => playing,
    guided: () => guidedBridge
  });

  root.appendChild(controls.nav);
  // The panel mounts after the transport exists so it can place itself
  // before it in DOM order. It is optional: the engine still works without
  // the UI, and 0.2 projects never load either script.
  if (guidedBridge) {
    guidedBridge.mountPanel(root, controls.nav, labels, scope.StudioGuidedPanel);
  }

  registerInstance(root, api);

  stopKeyboard = bindKeyboard(root, controls.nav, controls.seekInput, mode, {
    togglePlay,
    seek,
    seekRelative: (deltaSeconds) => seek(currentTime + deltaSeconds),
    duration,
    reset,
    toggleFullscreen,
    cycleMotion,
    showControls,
    isInteractionActive: () => Boolean(guidedBridge && guidedBridge.hasInteraction())
  });

  updateUI();
  notifyResize();
  if (guidedBridge) guidedBridge.sync();
  else if (mode === 'animation') drawCurrent();

  function destroy(): void {
    if (destroyed) return;

    let hadFocusInside = false;
    let hadRootFocus = false;
    let guidedPanelElement: Element | null = null;
    try {
      guidedPanelElement = root.querySelector('[data-guided-panel]');
      hadFocusInside = Boolean(doc.activeElement && (
        controls.nav.contains(doc.activeElement) ||
        (guidedPanelElement && guidedPanelElement.contains(doc.activeElement))
      ));
      hadRootFocus = doc.activeElement === root;
    } catch {
      hadFocusInside = false;
      hadRootFocus = false;
    }
    const keepFocus = hadFocusInside || hadRootFocus;

    destroyed = true;
    playing = false;
    lastTimestamp = null;
    cancelFrame();

    if (guidedBridge) {
      // A live interaction gets its single cleanup before the panel goes.
      guidedBridge.destroy();
      guidedBridge = null;
    }

    if (stopKeyboard) {
      stopKeyboard();
      stopKeyboard = null;
    }

    environment.destroy();

    controls.destroy();
    unregisterInstance(root, api);

    // Restore focus before removing the tabindex we added: once it is gone
    // the root is no longer focusable and focus would fall back to <body>.
    if (hadFocusInside) focusElement(root);

    releaseStageTabIndex(root, rootHadTabIndex, keepFocus);
  }

  return api;
}
