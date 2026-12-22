import { addListener, containsNode, closestSafe, isFullscreen, removeListener } from './dom';
import { scope } from './globals';
import type { MotionMode, PlayerMode } from './types';
import { formatTime } from './util';

const HIDE_DELAY_MS = 2000;

export interface ButtonParts {
  button: HTMLButtonElement;
  icon: HTMLSpanElement;
  text: HTMLSpanElement;
}

export interface ControlView {
  playing: boolean;
  time: number;
  duration: number;
  motionMode: MotionMode;
  reducedMotion: boolean;
}

export interface ControlActions {
  togglePlay(): void;
  reset(): void;
  toggleFullscreen(): void;
  cycleMotion(): void;
  seek(seconds: number): void;
}

export interface ControlEnvironment {
  doc: Document;
  root: HTMLElement;
  labels: Record<string, string>;
  mode: PlayerMode;
  actions: ControlActions;
  /** True while playback is running without a guided checkpoint open. */
  canAutoHide(): boolean;
}

export interface Controls {
  readonly nav: HTMLElement;
  readonly seekInput: HTMLInputElement | null;
  update(view: ControlView): void;
  show(): void;
  destroy(): void;
}

/**
 * Transport overlay: builds the nav, keeps labels in sync, owns the idle-hide
 * timer and the passive reveal listeners. Everything is undone by destroy().
 */
export function createControls(env: ControlEnvironment): Controls {
  const { doc, root, labels, mode, actions } = env;

  let destroyed = false;
  let hideTimer: number | null = null;

  function createButton(action: string, label: string, icon: string): ButtonParts {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'studio-button';
    button.setAttribute('data-action', action);
    button.setAttribute('aria-label', label);
    button.title = label;

    const iconEl = doc.createElement('span');
    iconEl.className = 'studio-icon';
    iconEl.setAttribute('aria-hidden', 'true');
    iconEl.textContent = icon;

    const textEl = doc.createElement('span');
    textEl.className = 'studio-sr-only';
    textEl.textContent = label;

    button.appendChild(iconEl);
    button.appendChild(textEl);
    return { button, icon: iconEl, text: textEl };
  }

  function setButtonLabel(parts: ButtonParts, label: string): void {
    parts.button.setAttribute('aria-label', label);
    parts.button.title = label;
    parts.text.textContent = label;
  }

  function motionModeLabel(motionMode: MotionMode): string {
    if (motionMode === 'smooth') return labels.motionSmooth;
    if (motionMode === 'reduced') return labels.motionReduced;
    return labels.motionAuto;
  }

  const nav = doc.createElement('nav');
  nav.className = 'studio-controls';
  nav.setAttribute('data-hidden', 'false');
  nav.setAttribute('aria-label', labels.controls);
  nav.setAttribute('data-mode', mode);
  nav.setAttribute('data-motion', 'auto');

  let playParts: ButtonParts | null = null;
  let seekInput: HTMLInputElement | null = null;
  let timeEl: HTMLSpanElement | null = null;
  let motionParts: ButtonParts | null = null;
  const resetParts = createButton('reset', labels.reset, '↺');
  const fullscreenParts = createButton('fullscreen', labels.fullscreen, '⤢');

  if (mode === 'animation') {
    playParts = createButton('play', labels.play, '▶');
    playParts.button.setAttribute('aria-pressed', 'false');

    seekInput = doc.createElement('input');
    seekInput.type = 'range';
    seekInput.className = 'studio-seek';
    seekInput.setAttribute('data-action', 'seek');
    seekInput.min = '0';
    seekInput.max = '0';
    seekInput.step = '0.01';
    seekInput.value = '0';
    seekInput.setAttribute('aria-label', labels.seek);

    timeEl = doc.createElement('span');
    timeEl.className = 'studio-time';
    timeEl.textContent = formatTime(0) + ' / ' + formatTime(0);

    motionParts = createButton('motion', labels.motion + ': ' + motionModeLabel('auto'), '◐');
    motionParts.button.setAttribute('data-motion', 'auto');
  }

  if (playParts) nav.appendChild(playParts.button);
  if (seekInput) nav.appendChild(seekInput);
  if (timeEl) nav.appendChild(timeEl);
  if (motionParts) nav.appendChild(motionParts.button);
  nav.appendChild(resetParts.button);
  nav.appendChild(fullscreenParts.button);

  function update(view: ControlView): void {
    if (destroyed) return;
    if (playParts) {
      const playLabel = view.playing ? labels.pause : labels.play;
      setButtonLabel(playParts, playLabel);
      playParts.icon.textContent = view.playing ? '❚❚' : '▶';
      playParts.button.setAttribute('aria-pressed', view.playing ? 'true' : 'false');
    }
    if (seekInput) {
      seekInput.max = String(view.duration);
      seekInput.value = String(view.time);
      seekInput.setAttribute(
        'aria-valuetext',
        formatTime(view.time) + ' / ' + formatTime(view.duration)
      );
    }
    if (timeEl) timeEl.textContent = formatTime(view.time) + ' / ' + formatTime(view.duration);
    if (motionParts) {
      setButtonLabel(motionParts, labels.motion + ': ' + motionModeLabel(view.motionMode));
      motionParts.button.setAttribute('aria-pressed', view.reducedMotion ? 'true' : 'false');
      motionParts.button.setAttribute('data-motion', view.motionMode);
    }
    nav.setAttribute('data-motion', view.motionMode);
    const fullscreen = isFullscreen(doc);
    setButtonLabel(fullscreenParts, fullscreen ? labels.exitFullscreen : labels.fullscreen);
    fullscreenParts.button.setAttribute('aria-pressed', fullscreen ? 'true' : 'false');
  }

  function clearHideTimer(): void {
    if (hideTimer !== null) {
      scope.clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function controlsHaveFocus(): boolean {
    return Boolean(nav.querySelector(':focus-visible'));
  }

  function restartHideTimer(): void {
    clearHideTimer();
    if (destroyed || !env.canAutoHide()) return;
    if (controlsHaveFocus()) return;
    hideTimer = scope.setTimeout(() => {
      hideTimer = null;
      if (!destroyed && env.canAutoHide() && !controlsHaveFocus()) {
        // Pointer activation can leave focus on Play. Keep keyboard focus visible.
        if (nav.contains(doc.activeElement)) root.focus({ preventScroll: true });
        nav.setAttribute('data-hidden', 'true');
        nav.setAttribute('aria-hidden', 'true');
      }
    }, HIDE_DELAY_MS);
  }

  function show(): void {
    if (destroyed) return;
    nav.setAttribute('data-hidden', 'false');
    nav.setAttribute('aria-hidden', 'false');
    restartHideTimer();
  }

  function onNavClick(event: Event): void {
    if (destroyed) return;
    const button = closestSafe(event.target, '[data-action]');
    if (!button || !containsNode(nav, button)) return;
    const action = button.getAttribute('data-action');
    if (action === 'play') actions.togglePlay();
    else if (action === 'reset') actions.reset();
    else if (action === 'fullscreen') actions.toggleFullscreen();
    else if (action === 'motion') actions.cycleMotion();
    // 'seek' is handled by the range input's own input/change events.
  }

  function onSeek(): void {
    if (destroyed || !seekInput) return;
    actions.seek(parseFloat(seekInput.value));
  }

  function onFocusIn(): void {
    show();
  }

  function onFocusOut(event: Event): void {
    if (destroyed) return;
    const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
    const FocusEventCtor = view?.FocusEvent;
    const next =
      typeof FocusEventCtor === 'function'
        ? (event instanceof FocusEventCtor ? event.relatedTarget : null)
        : ('relatedTarget' in event ? (event as FocusEvent).relatedTarget : null);
    if (!next || !containsNode(nav, next)) restartHideTimer();
  }

  function revealOnPointer(): void {
    // Reveal only — never pause, never preventDefault.
    show();
  }

  addListener(nav, 'click', onNavClick);
  if (seekInput) {
    addListener(seekInput, 'input', onSeek);
    addListener(seekInput, 'change', onSeek);
  }
  addListener(root, 'focusin', onFocusIn);
  addListener(root, 'focusout', onFocusOut);
  if (mode === 'animation') {
    // Passive reveal listeners only: scene gestures are never blocked.
    addListener(root, 'pointermove', revealOnPointer, { passive: true });
    addListener(root, 'pointerdown', revealOnPointer, { passive: true });
    addListener(root, 'touchstart', revealOnPointer, { passive: true });
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    clearHideTimer();
    removeListener(nav, 'click', onNavClick);
    if (seekInput) {
      removeListener(seekInput, 'input', onSeek);
      removeListener(seekInput, 'change', onSeek);
    }
    removeListener(root, 'focusin', onFocusIn);
    removeListener(root, 'focusout', onFocusOut);
    if (mode === 'animation') {
      removeListener(root, 'pointermove', revealOnPointer);
      removeListener(root, 'pointerdown', revealOnPointer);
      removeListener(root, 'touchstart', revealOnPointer);
    }
    if (nav.parentNode === root) {
      try {
        root.removeChild(nav);
      } catch {
        // The nav may already be detached.
      }
    } else if (typeof nav.remove === 'function') {
      try {
        nav.remove();
      } catch {
        // The nav may already be detached.
      }
    }
  }

  return { nav, seekInput, update, show, destroy };
}
