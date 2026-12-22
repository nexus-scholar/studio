import { addListener, closestSafe, containsNode, removeListener } from './dom';
import type { PlayerMode } from './types';

const SEEK_STEP_SECONDS = 5;

function isKeyboardEvent(event: Event, root: HTMLElement): event is KeyboardEvent {
  const view = root.ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined;
  const KeyboardEventCtor = view?.KeyboardEvent;
  if (typeof KeyboardEventCtor === 'function') return event instanceof KeyboardEventCtor;
  return typeof (event as KeyboardEvent).key === 'string';
}

export interface KeyboardHandlers {
  togglePlay(): void;
  seek(seconds: number): void;
  seekRelative(deltaSeconds: number): void;
  duration(): number;
  reset(): void;
  toggleFullscreen(): void;
  cycleMotion(): void;
  showControls(): void;
  isInteractionActive(): boolean;
}

function isInteractiveSceneTarget(target: EventTarget | null, root: HTMLElement): boolean {
  if (!target || target === root) return false;
  const element = target as Partial<HTMLElement> | null;
  const tag = element && element.tagName ? String(element.tagName).toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (element && element.isContentEditable) return true;
  return Boolean(closestSafe(
    target,
    'button, a, [role="slider"], [role="button"], [role="textbox"], [tabindex]'
  ));
}

/** Stage shortcuts. Returns the unbind function; safe to call more than once. */
export function bindKeyboard(
  root: HTMLElement,
  nav: HTMLElement,
  seekInput: HTMLInputElement | null,
  mode: PlayerMode,
  handlers: KeyboardHandlers
): () => void {
  function onKeyDown(event: Event): void {
    if (!isKeyboardEvent(event, root)) return;
    // The scene handled this key already (or an IME is composing): keep out.
    if (event.defaultPrevented || event.isComposing) return;
    const target = event.target;
    const insideControls = containsNode(nav, target);

    // The guided panel owns every key inside it (options, buttons, fields).
    if (closestSafe(target, '[data-guided-panel]')) return;

    // The seek slider keeps its native keyboard behaviour.
    if (target === seekInput) {
      handlers.showControls();
      return;
    }
    // Never hijack keys from scene form controls or interactive scene elements.
    if (!insideControls && isInteractiveSceneTarget(target, root)) return;
    // While a scene interaction owns stage input, timeline shortcuts wait.
    if (handlers.isInteractionActive() && !insideControls) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const keyValue = event.key || '';
    const lower = keyValue.length === 1 ? keyValue.toLowerCase() : keyValue;

    if (mode === 'animation') {
      if (keyValue === ' ' || keyValue === 'Spacebar' || event.code === 'Space') {
        // A focused button activates natively on Space — do not double-toggle.
        if (insideControls) return;
        event.preventDefault();
        handlers.togglePlay();
        return;
      }
      if (keyValue === 'ArrowRight') {
        event.preventDefault();
        handlers.seekRelative(SEEK_STEP_SECONDS);
        return;
      }
      if (keyValue === 'ArrowLeft') {
        event.preventDefault();
        handlers.seekRelative(-SEEK_STEP_SECONDS);
        return;
      }
      if (keyValue === 'Home') {
        event.preventDefault();
        handlers.seek(0);
        return;
      }
      if (keyValue === 'End') {
        event.preventDefault();
        handlers.seek(handlers.duration());
        return;
      }
      if (lower === 'r') {
        handlers.reset();
        return;
      }
      if (lower === 'f') {
        handlers.toggleFullscreen();
        return;
      }
      if (lower === 'm') {
        handlers.cycleMotion();
        return;
      }
    } else {
      if (lower === 'r') {
        handlers.reset();
        return;
      }
      if (lower === 'f') {
        handlers.toggleFullscreen();
        return;
      }
    }
    if (mode === 'animation') handlers.showControls();
  }

  addListener(root, 'keydown', onKeyDown);
  return () => removeListener(root, 'keydown', onKeyDown);
}
