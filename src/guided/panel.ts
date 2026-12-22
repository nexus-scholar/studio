/*
 * The Studio guided checkpoint panel.
 *
 * Usage:
 *   const panel = window.StudioGuidedPanel.mount(root, nav, labels, dispatch);
 *   panel.render(engine);        // call on state changes, never per frame
 *   panel.render(engine, true);  // explicit seek/retry: focus the heading
 *   panel.destroy();
 *
 * The host owns checkpoint rules. This module only renders the active
 * checkpoint snapshot and forwards synchronous participant actions:
 *   dispatch('submit', optionIndex) | dispatch('reveal')
 *   dispatch('retry')               | dispatch('continue')
 *
 * The panel is inserted immediately before the transport nav, so it comes
 * first in DOM and tab order. It stays compact and scrolls internally rather
 * than covering the scene. All visible strings come from labels; the panel
 * inherits the document direction, so RTL layouts work without a flag.
 */
import { closestSafe, focusElement, setHidden } from './dom';
import { formatLabel, mergeLabels } from './labels';
import { createPanelFocus } from './panel-focus';
import { createPanelView } from './panel-view';
import type {
  CheckpointKind,
  CheckpointSnapshot,
  GuidedDispatch,
  GuidedEngine,
  GuidedPanel,
  GuidedPanelLabels,
} from './types';

const instances: WeakMap<HTMLElement, GuidedPanel> | null =
  typeof WeakMap === 'function' ? new WeakMap() : null;
let uid = 0;

function isElement(value: unknown, doc: Document): value is Element {
  if (!value || typeof value !== 'object') return false;
  const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
  const ElementCtor = view?.Element ?? (typeof Element !== 'undefined' ? Element : undefined);
  if (typeof ElementCtor === 'function') return value instanceof ElementCtor;
  return (value as Node).nodeType === 1 && typeof (value as Element).getAttribute === 'function';
}

function isHTMLButtonElement(value: unknown, doc: Document): value is HTMLButtonElement {
  if (!isElement(value, doc)) return false;
  const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
  const ButtonCtor = view?.HTMLButtonElement ?? (typeof HTMLButtonElement !== 'undefined' ? HTMLButtonElement : undefined);
  if (typeof ButtonCtor === 'function') return value instanceof ButtonCtor;
  return (value as Element).tagName?.toUpperCase() === 'BUTTON';
}

function isKeyboardEvent(event: Event, doc: Document): event is KeyboardEvent {
  const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
  const KeyboardEventCtor = view?.KeyboardEvent;
  if (typeof KeyboardEventCtor === 'function') return event instanceof KeyboardEventCtor;
  return typeof (event as KeyboardEvent).key === 'string';
}

/** The checkpoint fields the panel reads, tolerant of partial snapshots. */
interface CheckpointView {
  kind?: CheckpointKind;
  prompt?: string;
  required?: boolean;
  options?: string[];
  expectedIndex?: number;
  explain?: string;
  response?: number | null;
  correct?: boolean | null;
  attempts?: number;
  revealed?: boolean;
}

/** A radio value or engine index as a non-negative integer, or null. */
function toIndex(value: unknown): number | null {
  let candidate = value;
  if (typeof candidate === 'string' && candidate !== '') candidate = Number(candidate);
  if (typeof candidate !== 'number' || !Number.isFinite(candidate)) return null;
  const index = Math.floor(candidate);
  return index >= 0 ? index : null;
}

function optionsKey(options: readonly string[]): string {
  const parts: string[] = [];
  for (const option of options) parts.push(String(option));
  return parts.join('\u0000');
}

/**
 * Mount a panel for one player root and return its handle.
 *
 * Re-mounting the same root destroys the previous panel first.
 */
function mount(
  root: HTMLElement,
  nav: HTMLElement,
  labels: GuidedPanelLabels | null | undefined,
  dispatch: GuidedDispatch,
): GuidedPanel {
  if (!root || typeof root.appendChild !== 'function') {
    throw new TypeError('StudioGuidedPanel.mount: root must be a DOM element');
  }
  if (!nav || typeof nav.appendChild !== 'function') {
    throw new TypeError('StudioGuidedPanel.mount: nav must be a DOM element');
  }
  if (typeof dispatch !== 'function') {
    throw new TypeError('StudioGuidedPanel.mount: dispatch must be a function');
  }

  const doc = root.ownerDocument || globalThis.document;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new TypeError('StudioGuidedPanel.mount: root must belong to a document');
  }

  const strings = mergeLabels(labels);
  if (instances) {
    const previous = instances.get(root);
    if (previous && typeof previous.destroy === 'function') previous.destroy();
  }

  const view = createPanelView(doc, strings, `studio-guided-${++uid}`);
  const focus = createPanelFocus(root, view.panel, doc);

  let destroyed = false;
  let isOpen = false;
  let lastActive: number | null = null;
  let lastOptionsKey: string | null = null;
  let lastResponse: number | null = null;
  let lastFeedbackText = '';

  function expectedAnswerText(checkpoint: CheckpointView): string {
    const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
    const expected = toIndex(checkpoint.expectedIndex);
    if (expected !== null && expected < options.length && options[expected] != null) {
      return formatLabel(strings.answer, { answer: String(options[expected]) });
    }
    return strings.revealed;
  }

  function closePanel(focusedInsideBefore: boolean): void {
    isOpen = false;
    view.close();
    lastActive = null;
    lastOptionsKey = null;
    lastResponse = null;
    lastFeedbackText = '';
    if (focusedInsideBefore) focus.focusStage();
  }

  function render(engine: GuidedEngine, focusHeading?: boolean): void {
    if (destroyed) return;
    const source: Partial<GuidedEngine> = engine && typeof engine === 'object' ? engine : {};

    let active = toIndex(source.active);
    // Read the checkpoint snapshot only when a checkpoint is open: during
    // ordinary playback the panel stays closed and this render is cheap.
    let checkpoints: readonly CheckpointSnapshot[] = [];
    if (active !== null) {
      checkpoints = Array.isArray(source.checkpoints) ? source.checkpoints : [];
      if (active >= checkpoints.length) active = null;
    }

    let previouslyFocused: Element | null = null;
    try {
      previouslyFocused = doc.activeElement;
    } catch {
      previouslyFocused = null;
    }
    const focusedInsideBefore = !!(previouslyFocused && view.panel.contains(previouslyFocused));

    if (active === null) {
      if (isOpen) closePanel(focusedInsideBefore);
      return;
    }

    const checkpoint: CheckpointView = checkpoints[active] ?? {};
    const pacing = source.pacing === 'presenterLed' ? 'presenterLed' : 'selfPaced';
    const changed = active !== lastActive;

    isOpen = true;
    view.open(
      active,
      pacing,
      typeof checkpoint.attempts === 'number' ? checkpoint.attempts : 0,
    );

    view.heading.textContent = formatLabel(strings.checkpointOf, {
      current: active + 1,
      total: checkpoints.length,
    });
    view.prompt.textContent = checkpoint.prompt == null ? '' : String(checkpoint.prompt);
    setHidden(view.optionalBadge, checkpoint.required !== false);

    const kind: CheckpointKind =
      checkpoint.kind === 'response' || checkpoint.kind === 'interaction'
        ? checkpoint.kind
        : 'pause';
    view.panel.setAttribute('data-kind', kind);

    const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
    const isResponse = kind === 'response' && options.length > 0;
    const response = toIndex(checkpoint.response);
    const correct =
      checkpoint.correct === true ? true : checkpoint.correct === false ? false : null;
    // One engine-owned reveal signal; the panel never infers it from status.
    const revealed = checkpoint.revealed === true;

    setHidden(view.optionsFieldset, !isResponse);
    if (isResponse) {
      const key = optionsKey(options);
      if (changed || key !== lastOptionsKey) {
        view.renderOptions(options, response);
        lastOptionsKey = key;
      } else if (response !== lastResponse) {
        view.syncChecked(response);
      }
      view.setOptionsDisabled(correct === true || revealed);
      view.refreshSubmitState();
    } else {
      lastOptionsKey = null;
      view.clearOptions();
    }

    let feedbackText = '';
    let tone = '';
    if (isResponse) {
      if (revealed) {
        feedbackText = expectedAnswerText(checkpoint);
        tone = 'answer';
      } else if (correct === true) {
        feedbackText = strings.correct;
        tone = 'correct';
      } else if (correct === false) {
        feedbackText = strings.incorrect;
        tone = 'incorrect';
      }
      if (checkpoint.explain && (correct !== null || revealed)) {
        feedbackText += `${feedbackText ? ' ' : ''}${String(checkpoint.explain)}`;
      }
    }
    view.feedback.textContent = feedbackText;
    if (tone) view.feedback.setAttribute('data-tone', tone);
    else view.feedback.removeAttribute('data-tone');
    setHidden(view.feedback, !feedbackText);

    if (kind === 'interaction') {
      view.task.textContent = strings.task;
      setHidden(view.task, false);
    } else {
      view.task.textContent = '';
      setHidden(view.task, true);
    }

    const selfPaced = pacing === 'selfPaced';
    setHidden(view.submitButton, !(isResponse && selfPaced && correct === null && !revealed));
    view.submitButton.disabled = view.selectedOption() === null;
    setHidden(view.retryButton, !(isResponse && selfPaced && correct === false && !revealed));
    setHidden(view.revealButton, !(isResponse && !selfPaced && correct !== true && !revealed));
    setHidden(view.continueButton, false);
    view.continueButton.disabled = source.canContinue !== true;

    let announcement = '';
    if (changed) {
      const headingText = view.heading.textContent ?? '';
      const promptText = view.prompt.textContent ?? '';
      announcement = promptText ? `${headingText}. ${promptText}` : headingText;
      lastFeedbackText = feedbackText;
    } else if (feedbackText !== lastFeedbackText) {
      lastFeedbackText = feedbackText;
      if (feedbackText) announcement = feedbackText;
    }
    if (announcement) view.announce(announcement);

    if (focusHeading) {
      focusElement(view.heading);
    } else if (focusedInsideBefore && !focus.isUsable(previouslyFocused)) {
      focusElement(view.heading);
    }

    lastActive = active;
    lastResponse = response;
  }

  function onOptionsChange(): void {
    if (destroyed) return;
    view.refreshSubmitState();
  }

  function onActionsClick(event: MouseEvent): void {
    if (destroyed) return;
    const target = event.target;
    if (!isElement(target, doc)) return;
    const button = closestSafe(target, '[data-guided-action]');
    if (!isHTMLButtonElement(button, doc) || !view.actions.contains(button) || button.disabled) {
      return;
    }
    const action = button.getAttribute('data-guided-action');

    if (action === 'submit') {
      const index = view.selectedOption();
      if (index === null) return;
      dispatch('submit', index);
    } else if (action === 'retry') {
      dispatch('retry');
      if (isOpen) focusElement(view.heading);
      else focus.focusStage();
    } else if (action === 'reveal') {
      // The engine owns the reveal; the panel renders the returned snapshot.
      dispatch('reveal');
    } else if (action === 'continue') {
      dispatch('continue');
    }
  }

  const timelineKeys = [
    ' ',
    'Spacebar',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
  ];

  function onPanelKeyDown(event: KeyboardEvent): void {
    if (destroyed || !event || event.defaultPrevented || event.isComposing) return;
    if (!isKeyboardEvent(event, doc)) return;
    const key = event.key || '';
    if (!timelineKeys.includes(key)) return;
    // Keep timeline shortcuts on the root out of the panel, but leave the
    // native behavior of radios and buttons untouched.
    event.stopPropagation();
    const target = event.target;
    const tag =
      isElement(target, doc) && target.tagName ? String(target.tagName).toUpperCase() : '';
    const isControl =
      tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (!isControl) event.preventDefault();
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;

    let hadFocusInside = false;
    try {
      hadFocusInside = !!(doc.activeElement && view.panel.contains(doc.activeElement));
    } catch {
      hadFocusInside = false;
    }

    try {
      view.optionsList.removeEventListener('change', onOptionsChange);
    } catch {
      // Already detached.
    }
    try {
      view.actions.removeEventListener('click', onActionsClick);
    } catch {
      // Already detached.
    }
    try {
      view.panel.removeEventListener('keydown', onPanelKeyDown);
    } catch {
      // Already detached.
    }

    if (view.panel.parentNode) {
      try {
        view.panel.parentNode.removeChild(view.panel);
      } catch {
        // Already detached.
      }
    }

    if (instances && instances.get(root) === api) instances.delete(root);

    if (hadFocusInside) focus.focusStage();
    focus.release();
  }

  const api: GuidedPanel = { render, destroy };

  // Insert before the transport controls so the panel leads tab order.
  if (nav.parentNode && typeof nav.parentNode.insertBefore === 'function') {
    nav.parentNode.insertBefore(view.panel, nav);
  } else {
    root.appendChild(view.panel);
  }
  if (instances) instances.set(root, api);

  view.optionsList.addEventListener('change', onOptionsChange);
  view.actions.addEventListener('click', onActionsClick);
  view.panel.addEventListener('keydown', onPanelKeyDown);

  return api;
}

type GlobalScope = Window | typeof globalThis;

function globalScope(): GlobalScope | null {
  if (typeof window !== 'undefined') return window;
  if (typeof globalThis !== 'undefined') return globalThis;
  return null;
}

const scope = globalScope();
if (scope) {
  const previous = scope.StudioGuidedPanel;
  scope.StudioGuidedPanel = {
    ...(previous && typeof previous === 'object' ? previous : {}),
    mount,
  };
}
