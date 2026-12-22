/*
 * Pure checkpoint ordering and navigation queries.
 *
 * The engine keeps specs, progress states and a chronological index list in
 * parallel arrays. These helpers answer "which checkpoint comes next?" without
 * owning any mutable state.
 */
import type { CheckpointStatus } from './types';

/** The fields of a checkpoint the progress queries need. */
export interface ProgressSpec {
  readonly at: number;
  readonly required: boolean;
}

/** The fields of a checkpoint state the progress queries need. */
export interface ProgressState {
  readonly status: CheckpointStatus;
}

/** Chronological order, preserving author order for tied timestamps. */
export function chronologicalOrder(specs: readonly { readonly at: number }[]): number[] {
  const order = specs.map((_, index) => index);
  order.sort((a, b) => (specs[a].at !== specs[b].at ? specs[a].at - specs[b].at : a - b));
  return order;
}

/** Whether a checkpoint no longer needs attention. */
export function isDone(status: CheckpointStatus): boolean {
  return status === 'resolved' || status === 'complete' || status === 'skipped';
}

/** First pending checkpoint exactly at a timestamp, in chronological order. */
export function firstPendingAt(
  specs: readonly ProgressSpec[],
  states: readonly ProgressState[],
  order: readonly number[],
  at: number,
): number | null {
  for (const candidate of order) {
    if (states[candidate].status === 'pending' && specs[candidate].at === at) return candidate;
  }
  return null;
}

/** First pending checkpoint in the half-open interval (from, to]. */
export function firstPendingBetween(
  specs: readonly ProgressSpec[],
  states: readonly ProgressState[],
  order: readonly number[],
  from: number,
  to: number,
): number | null {
  for (const candidate of order) {
    const at = specs[candidate].at;
    if (states[candidate].status === 'pending' && at > from && at <= to) return candidate;
  }
  return null;
}

/** First required, unfinished checkpoint in the closed interval [from, to]. */
export function firstBlockingBetween(
  specs: readonly ProgressSpec[],
  states: readonly ProgressState[],
  order: readonly number[],
  from: number,
  to: number,
): number | null {
  for (const candidate of order) {
    const at = specs[candidate].at;
    if (specs[candidate].required && !isDone(states[candidate].status) && at >= from && at <= to) {
      return candidate;
    }
  }
  return null;
}
