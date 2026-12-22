import { createClock } from './clock';
import { createControls } from './controls';
import type { ControlActions, Controls } from './controls';
import {
  addListener,
  closestSafe,
  focusElement,
  removeListener,
  toggleFullscreen as toggleFullscreenPreference
} from './dom';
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

function resolveDocument(root: HTMLElement): Document {
  const doc = root.ownerDocument || scope.document;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new TypeError('Studio.mount: root must belong to a document');
  }
  return doc;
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

  // Re-mounting the same root replaces its previous player cleanly.
  destroyPreviousInstance(root);

  let motionMode: MotionMode = 'auto';
  let requestedMotion: unknown = opts.motion ?? opts.motionMode ?? opts.reducedMotionMode;
  if (typeof opts.reducedMotion === 'boolean') {
    requestedMotion = opts.reducedMotion ? 'reduced' : 'smooth';
  }
  if (isMotionMode(requestedMotion)) motionMode = requestedMotion;

  let media: MediaQueryList | null = null;
  try {
    if (typeof scope.matchMedia === 'function') {
      media = scope.matchMedia('(prefers-reduced-motion: reduce)');
    }
  } catch {
    media = null;
  }

  // Guided experiences are an animation-only extension. Without the
  // `guided` option every line below behaves exactly like the 0.2 player.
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

  let destroyed = false;
  let playing = false;
  let currentTime = 0;
  let lastTimestamp: number | null = null;
  let lastWidth: number | null = null;
  let lastHeight: number | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let guidedBridge: GuidedBridge | null = null;
  let controls: Controls;
  let stopKeyboard: (() => void) | null = null;

  const rootHadTabIndex = acquireStageTabIndex(root);
  const clock = createClock(scope);

  function duration(): number {
    return sceneDuration(scene);
  }

  function effectiveReducedMotion(): boolean {
    if (motionMode === 'reduced') return true;
    if (motionMode === 'smooth') return false;
    return Boolean(media && media.matches);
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

  function cancelFrame(): void {
    clock.cancel();
  }

  function scheduleFrame(): void {
    clock.schedule(tick);
  }

  function tick(timestamp: number): void {
    if (destroyed || !playing) return;
    if (lastTimestamp === null) lastTimestamp = timestamp;
    let delta = (Number(timestamp) - lastTimestamp) / 1000;
    lastTimestamp = Number(timestamp);
    if (!(delta > 0)) delta = 0;
    // A long stall (hidden tab) must not make playback jump.
    if (delta > 1) delta = 1;

    if (guidedBridge) {
      // The guided engine owns crossings, ties and gating; it receives an
      // absolute target and may stop short of it at a checkpoint.
      const target = Math.min(currentTime + delta, duration());
      guidedBridge.engine.tick(target);
      guidedBridge.sync();
      if (playing && !destroyed) scheduleFrame();
      return;
    }

    const total = duration();
    currentTime += delta;

    if (total > 0 && currentTime >= total) {
      currentTime = total;
      playing = false;
      lastTimestamp = null;
      drawCurrent();
      updateUI();
      showControls();
      return;
    }
    drawCurrent();
    updateUI();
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
    updateUI();
    showControls();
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
    updateUI();
    showControls();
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
    updateUI();
    showControls();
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
    updateUI();
    showControls();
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
    let rect: DOMRect | null = null;
    try {
      rect = typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null;
    } catch {
      rect = null;
    }
    const width = root.clientWidth || (rect && rect.width) || 0;
    const height = root.clientHeight || (rect && rect.height) || 0;
    notifyResizeWith(width, height);
  }

  function toggleFullscreen(): void {
    if (destroyed) return;
    toggleFullscreenPreference(doc, root);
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

  function onFullscreenChange(): void {
    if (destroyed) return;
    updateUI();
    notifyResize();
    showControls();
  }

  function onMediaChange(): void {
    if (destroyed) return;
    updateUI();
    if (mode === 'animation' && motionMode === 'auto') drawCurrent();
  }

  function onWindowResize(): void {
    notifyResize();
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

  const api: Player = {
    play,
    pause,
    seek,
    reset,
    destroy,
    time: 0,
    playing: false
  };

  if (guidedBridge) {
    const bridge = guidedBridge;
    api.replay = () => bridge.replay();
    api.retry = () => bridge.retry();
    api.setPacing = (value) => bridge.setPacing(value);
    api.submit = (index) => bridge.submit(index);
    api.reveal = () => bridge.reveal();
    api.complete = () => bridge.complete();
    api.continue = () => bridge.continue();
  }

  const apiProperties: PropertyDescriptorMap = {
    time: {
      enumerable: true,
      get: () => currentTime
    },
    playing: {
      enumerable: true,
      get: () => playing
    }
  };
  if (guidedBridge) {
    apiProperties.pacing = {
      enumerable: true,
      get: () => (guidedBridge ? guidedBridge.engine.pacing : null)
    };
    apiProperties.active = {
      enumerable: true,
      get: () => (guidedBridge ? guidedBridge.activeIndex() : null)
    };
    apiProperties.checkpoints = {
      enumerable: true,
      get: () => (guidedBridge ? guidedBridge.engine.checkpoints : [])
    };
    apiProperties.canContinue = {
      enumerable: true,
      get: () => (guidedBridge ? Boolean(guidedBridge.engine.canContinue) : false)
    };
  }
  Object.defineProperties(api, apiProperties);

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

  addListener(doc, 'fullscreenchange', onFullscreenChange);
  addListener(doc, 'webkitfullscreenchange', onFullscreenChange);
  if (media) {
    try {
      if (typeof media.addEventListener === 'function') media.addEventListener('change', onMediaChange);
      else if (typeof media.addListener === 'function') media.addListener(onMediaChange);
    } catch {
      // A media query without listener support simply keeps the initial value.
    }
  }

  const Observer = scope.ResizeObserver;
  if (typeof Observer === 'function') {
    try {
      resizeObserver = new Observer((entries) => {
        if (destroyed) return;
        const entry = entries[0];
        if (entry && entry.contentRect) notifyResizeWith(entry.contentRect.width, entry.contentRect.height);
        else notifyResize();
      });
      resizeObserver.observe(root);
    } catch {
      resizeObserver = null;
    }
  }
  if (!resizeObserver && typeof scope.addEventListener === 'function') {
    scope.addEventListener('resize', onWindowResize);
  }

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

    removeListener(doc, 'fullscreenchange', onFullscreenChange);
    removeListener(doc, 'webkitfullscreenchange', onFullscreenChange);
    if (media) {
      try {
        if (typeof media.removeEventListener === 'function') media.removeEventListener('change', onMediaChange);
        else if (typeof media.removeListener === 'function') media.removeListener(onMediaChange);
      } catch {
        // The media query may already be gone.
      }
    }
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {
        // The observer may already be disconnected.
      }
      resizeObserver = null;
    }
    if (typeof scope.removeEventListener === 'function') {
      scope.removeEventListener('resize', onWindowResize);
    }

    controls.destroy();
    unregisterInstance(root, api);

    // Restore focus before removing the tabindex we added: once it is gone
    // the root is no longer focusable and focus would fall back to <body>.
    if (hadFocusInside) focusElement(root);

    releaseStageTabIndex(root, rootHadTabIndex, keepFocus);
  }

  return api;
}
