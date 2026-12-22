/*
 * DOM construction and small view operations for the guided checkpoint panel.
 *
 * The view owns the element tree and the state that is purely visual: open
 * attributes, option radios, feedback tone and the polite live region. It has
 * no engine or event knowledge; the renderer decides what to show and the
 * mount lifecycle wires behaviour.
 */
import { setHidden } from './dom';
import type { PanelStrings } from './labels';
import type { Pacing } from './types';

export interface PanelView {
  readonly panel: HTMLElement;
  readonly heading: HTMLHeadingElement;
  readonly prompt: HTMLParagraphElement;
  readonly optionalBadge: HTMLSpanElement;
  readonly optionsFieldset: HTMLFieldSetElement;
  readonly optionsList: HTMLDivElement;
  readonly feedback: HTMLParagraphElement;
  readonly task: HTMLParagraphElement;
  readonly actions: HTMLDivElement;
  readonly submitButton: HTMLButtonElement;
  readonly retryButton: HTMLButtonElement;
  readonly revealButton: HTMLButtonElement;
  readonly continueButton: HTMLButtonElement;
  readonly live: HTMLParagraphElement;

  /** Show the panel and publish its active checkpoint attributes. */
  open(active: number, pacing: Pacing, attempts: number): void;
  /** Hide the panel, clear transient content and forget option state. */
  close(): void;
  /** Replace the option radios and select one, if any. */
  renderOptions(options: readonly string[], selected: number | null): void;
  /** Select one option without rebuilding the radios. */
  syncChecked(index: number | null): void;
  /** The checked radio value, or null. */
  selectedOption(): number | null;
  setOptionsDisabled(disabled: boolean): void;
  /** Keep Submit disabled until an option is selected. */
  refreshSubmitState(): void;
  clearOptions(): void;
  /** Announce a message once through the polite live region. */
  announce(message: string | null | undefined): void;
}

export function createPanelView(doc: Document, strings: PanelStrings, idPrefix: string): PanelView {
  const headingId = `${idPrefix}-heading`;
  const promptId = `${idPrefix}-prompt`;
  const groupName = `${idPrefix}-options`;

  const panel = doc.createElement('section');
  panel.className = 'guided-panel';
  panel.setAttribute('data-guided-panel', 'true');
  panel.setAttribute('data-open', 'false');
  panel.setAttribute('aria-labelledby', headingId);
  panel.setAttribute('aria-describedby', promptId);
  setHidden(panel, true);

  const header = doc.createElement('div');
  header.className = 'guided-header';

  const heading = doc.createElement('h2');
  heading.className = 'guided-heading';
  heading.id = headingId;
  heading.setAttribute('tabindex', '-1');

  const optionalBadge = doc.createElement('span');
  optionalBadge.className = 'guided-optional';
  optionalBadge.textContent = strings.optional;
  setHidden(optionalBadge, true);

  header.appendChild(heading);
  header.appendChild(optionalBadge);

  const prompt = doc.createElement('p');
  prompt.className = 'guided-prompt';
  prompt.id = promptId;

  const optionsFieldset = doc.createElement('fieldset');
  optionsFieldset.className = 'guided-options';
  setHidden(optionsFieldset, true);

  const legend = doc.createElement('legend');
  legend.className = 'guided-legend guided-sr-only';
  legend.textContent = strings.options;

  const optionsList = doc.createElement('div');
  optionsList.className = 'guided-option-list';

  optionsFieldset.appendChild(legend);
  optionsFieldset.appendChild(optionsList);

  const feedback = doc.createElement('p');
  feedback.className = 'guided-feedback';
  setHidden(feedback, true);

  const task = doc.createElement('p');
  task.className = 'guided-task';
  setHidden(task, true);

  const actions = doc.createElement('div');
  actions.className = 'guided-actions';

  function createAction(action: string, label: string): HTMLButtonElement {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'guided-action';
    button.setAttribute('data-guided-action', action);
    button.textContent = label;
    return button;
  }

  const submitButton = createAction('submit', strings.submit);
  const retryButton = createAction('retry', strings.retry);
  const revealButton = createAction('reveal', strings.reveal);
  const continueButton = createAction('continue', strings.continue);

  actions.appendChild(submitButton);
  actions.appendChild(retryButton);
  actions.appendChild(revealButton);
  actions.appendChild(continueButton);

  const live = doc.createElement('p');
  live.className = 'guided-live guided-sr-only';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');

  panel.appendChild(header);
  panel.appendChild(prompt);
  panel.appendChild(optionsFieldset);
  panel.appendChild(feedback);
  panel.appendChild(task);
  panel.appendChild(actions);
  panel.appendChild(live);

  let lastAnnouncement = '';

  function optionInputs(): ArrayLike<HTMLInputElement> {
    try {
      return optionsList.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    } catch {
      return [];
    }
  }

  function clearOptions(): void {
    while (optionsList.firstChild) optionsList.removeChild(optionsList.firstChild);
  }

  function renderOptions(options: readonly string[], selected: number | null): void {
    clearOptions();
    for (let index = 0; index < options.length; index++) {
      const optionLabel = doc.createElement('label');
      optionLabel.className = 'guided-option';

      const input = doc.createElement('input');
      input.type = 'radio';
      input.name = groupName;
      input.value = String(index);
      input.setAttribute('data-guided-option', String(index));
      if (selected === index) input.checked = true;

      const optionText = doc.createElement('span');
      optionText.className = 'guided-option-text';
      optionText.textContent = String(options[index]);

      optionLabel.appendChild(input);
      optionLabel.appendChild(optionText);
      optionsList.appendChild(optionLabel);
    }
  }

  function syncChecked(index: number | null): void {
    const inputs = optionInputs();
    for (let position = 0; position < inputs.length; position++) {
      inputs[position].checked = index !== null && Number(inputs[position].value) === index;
    }
  }

  function selectedOption(): number | null {
    const inputs = optionInputs();
    for (let position = 0; position < inputs.length; position++) {
      if (inputs[position].checked) return Number(inputs[position].value);
    }
    return null;
  }

  function setOptionsDisabled(disabled: boolean): void {
    const inputs = optionInputs();
    for (let position = 0; position < inputs.length; position++) {
      inputs[position].disabled = disabled;
    }
  }

  function refreshSubmitState(): void {
    submitButton.disabled = selectedOption() === null;
  }

  function announce(message: string | null | undefined): void {
    const value = message == null ? '' : String(message);
    if (!value || value === lastAnnouncement) return;
    lastAnnouncement = value;
    live.textContent = value;
  }

  return {
    panel,
    heading,
    prompt,
    optionalBadge,
    optionsFieldset,
    optionsList,
    feedback,
    task,
    actions,
    submitButton,
    retryButton,
    revealButton,
    continueButton,
    live,

    open(active, pacing, attempts) {
      setHidden(panel, false);
      panel.setAttribute('data-open', 'true');
      panel.setAttribute('data-active', String(active));
      panel.setAttribute('data-pacing', pacing);
      panel.setAttribute('data-attempts', String(attempts));
    },

    close() {
      setHidden(panel, true);
      panel.setAttribute('data-open', 'false');
      panel.removeAttribute('data-active');
      panel.removeAttribute('data-kind');
      panel.removeAttribute('data-pacing');
      panel.removeAttribute('data-attempts');
      lastAnnouncement = '';
      live.textContent = '';
      clearOptions();
    },

    renderOptions,
    syncChecked,
    selectedOption,
    setOptionsDisabled,
    refreshSubmitState,
    clearOptions,
    announce,
  };
}
