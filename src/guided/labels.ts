/*
 * Panel label defaults, overrides and placeholder formatting.
 */
import type { GuidedPanelLabels } from './types';

/** Fully resolved panel strings. */
export interface PanelStrings {
  checkpointOf: string;
  options: string;
  submit: string;
  retry: string;
  reveal: string;
  continue: string;
  correct: string;
  incorrect: string;
  answer: string;
  revealed: string;
  task: string;
  optional: string;
}

const DEFAULT_LABELS: PanelStrings = {
  checkpointOf: 'Checkpoint {current} of {total}',
  options: 'Answer options',
  submit: 'Submit',
  retry: 'Try again',
  reveal: 'Show answer',
  continue: 'Continue',
  correct: 'Correct.',
  incorrect: 'Not quite.',
  answer: 'Answer: {answer}',
  revealed: 'The answer has been revealed.',
  task: 'Complete the task in the scene.',
  optional: 'Optional',
};

/** Overlay host labels on the English defaults. */
export function mergeLabels(overrides?: GuidedPanelLabels | null): PanelStrings {
  const labels: PanelStrings = { ...DEFAULT_LABELS };
  if (overrides && typeof overrides === 'object') {
    for (const key of Object.keys(DEFAULT_LABELS) as (keyof PanelStrings)[]) {
      const value = overrides[key];
      if (value !== undefined && value !== null) labels[key] = String(value);
    }
  }
  return labels;
}

/** Replace `{name}` placeholders in a label template. */
export function formatLabel(
  template: string | null | undefined,
  values: Readonly<Record<string, string | number>>,
): string {
  let text = template == null ? '' : String(template);
  for (const [key, value] of Object.entries(values)) {
    text = text.split(`{${key}}`).join(String(value));
  }
  return text;
}
