/*
 * Typed checkpoint snapshot construction.
 *
 * Snapshots are defensive copies: the engine never hands out its internal
 * state or the author's config arrays, so hosts may mutate what they receive.
 */
import type {
  CheckpointSnapshot,
  CheckpointSnapshotBase,
  CheckpointStatus,
} from './types';
import type { ValidatedCheckpoint } from './validation';

/** Mutable progress recorded for one checkpoint. */
export interface CheckpointProgress {
  status: CheckpointStatus;
  response: number | null;
  correct: boolean | null;
  attempts: number;
  revealed: boolean;
}

/** A fresh, unresolved checkpoint state. */
export function initialProgress(): CheckpointProgress {
  return { status: 'pending', response: null, correct: null, attempts: 0, revealed: false };
}

function assertNever(value: never): never {
  throw new Error(`Unhandled checkpoint kind: ${String(value)}`);
}

/** Build one defensive snapshot from an author spec and current progress. */
export function snapshotCheckpoint(
  spec: ValidatedCheckpoint,
  progress: CheckpointProgress,
): CheckpointSnapshot {
  const base: CheckpointSnapshotBase = {
    at: spec.at,
    prompt: spec.prompt,
    required: spec.required,
    status: progress.status,
    response: progress.response,
    correct: progress.correct,
    attempts: progress.attempts,
    revealed: progress.revealed,
  };
  if (spec.explain !== undefined) base.explain = spec.explain;
  if (spec.resetsSimulation !== undefined) base.resetsSimulation = spec.resetsSimulation;

  switch (spec.kind) {
    case 'pause':
      return { ...base, kind: 'pause' };
    case 'response':
      return {
        ...base,
        kind: 'response',
        options: spec.options.slice(),
        expectedIndex: spec.expectedIndex,
      };
    case 'interaction':
      return { ...base, kind: 'interaction' };
    default:
      return assertNever(spec);
  }
}

/** Snapshot every checkpoint in author order. */
export function snapshotCheckpoints(
  specs: readonly ValidatedCheckpoint[],
  states: readonly CheckpointProgress[],
): CheckpointSnapshot[] {
  return specs.map((spec, index) => snapshotCheckpoint(spec, states[index]));
}
