/*
 * The guided experiences engine.
 *
 * The engine owns checkpoint order, pacing and progress only. It has no DOM
 * and no clock: the host draws engine.time, calls tick(target) from animation
 * frames and renders the panel described by engine.active.
 */
import {
  chronologicalOrder,
  firstBlockingBetween,
  firstPendingAt,
  firstPendingBetween,
} from './progress';
import { initialProgress, snapshotCheckpoints, type CheckpointProgress } from './snapshots';
import type { GuidedEngine, Pacing } from './types';
import { isInteger, isPacing, validateExperience } from './validation';

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Create an engine for one scene duration.
 *
 * Methods return nothing; read the getters after each synchronous call.
 */
export function createExperience(config: unknown, duration: number): GuidedEngine {
  const validated = validateExperience(config, duration);
  const specs = validated.checkpoints;
  const states: CheckpointProgress[] = specs.map(() => initialProgress());
  const order = chronologicalOrder(specs);
  let pacing: Pacing = validated.pacing;

  let time = 0;
  let active: number | null = null;
  let playing = false;
  // How the open panel was reached: playback resumes on Continue, a seek or
  // retry leaves the host paused.
  let openedByPlayback = false;

  function openCheckpoint(index: number, fromPlayback: boolean): void {
    active = index;
    states[index].status = 'open';
    time = specs[index].at;
    playing = false;
    openedByPlayback = fromPlayback;
  }

  // Closing for navigation keeps progress: an unresolved panel can open
  // again, a resolved one stays closed.
  function closeForSeek(): void {
    if (active !== null) {
      const status = states[active].status;
      if (status === 'open') states[active].status = 'pending';
      else if (status === 'resolved') states[active].status = 'complete';
      active = null;
    }
    openedByPlayback = false;
  }

  function canContinue(): boolean {
    if (active === null) return false;
    if (pacing === 'presenterLed') return true;
    const spec = specs[active];
    if (spec.kind === 'pause') return true;
    if (!spec.required) return true;
    return states[active].status === 'resolved';
  }

  function continuePlayback(): void {
    if (active === null || !canContinue()) return;

    const closed = active;
    const closedAt = specs[closed].at;
    const resume = openedByPlayback;
    const state = states[closed];

    if (state.status === 'resolved') state.status = 'complete';
    else if (specs[closed].kind === 'pause') state.status = 'complete';
    else state.status = 'skipped';

    active = null;

    // Tied checkpoints at the same timestamp open one at a time first.
    const next = firstPendingAt(specs, states, order, closedAt);
    if (next !== null) {
      openCheckpoint(next, resume);
      return;
    }

    openedByPlayback = false;
    if (resume && time < duration) playing = true;
  }

  function play(): void {
    if (active !== null) {
      if (canContinue()) continuePlayback();
      return;
    }
    if (playing) return;
    if (time >= duration) time = 0;
    playing = true;
    const atCurrent = firstPendingAt(specs, states, order, time);
    if (atCurrent !== null) openCheckpoint(atCurrent, true);
  }

  function pause(): void {
    playing = false;
  }

  function tick(targetTime: number): void {
    if (!playing) return;
    const value = Number(targetTime);
    if (!Number.isFinite(value)) return;
    const target = clamp(value, 0, duration);
    if (target <= time) return;

    // A long frame still stops exactly at the earliest crossing.
    const crossing = firstPendingBetween(specs, states, order, time, target);
    if (crossing !== null) {
      openCheckpoint(crossing, true);
      return;
    }

    time = target;
    if (time >= duration) {
      time = duration;
      playing = false;
    }
  }

  function seek(seconds: number): void {
    const value = Number(seconds);
    if (!Number.isFinite(value)) return;
    const target = clamp(value, 0, duration);

    playing = false;
    // Any seek is navigation: Continue must not resume playback afterwards,
    // even when the seek is blocked or stays at the current position.
    openedByPlayback = false;

    if (target < time) {
      closeForSeek();
      time = target;
      return;
    }

    if (target === time) {
      // The interval includes the current position: an unresolved required
      // checkpoint here is opened by a same-position forward seek too.
      if (active === null && pacing === 'selfPaced') {
        const atCurrent = firstBlockingBetween(specs, states, order, time, time);
        if (atCurrent !== null) openCheckpoint(atCurrent, false);
      }
      return;
    }

    if (pacing === 'selfPaced') {
      const blocker = firstBlockingBetween(specs, states, order, time, target);
      if (blocker !== null) {
        if (active !== null && active !== blocker) closeForSeek();
        if (active === null) {
          openCheckpoint(blocker, false);
        } else {
          time = specs[blocker].at;
          playing = false;
        }
        return;
      }
    }

    closeForSeek();
    time = target;
  }

  function reset(): void {
    playing = false;
    openedByPlayback = false;
    active = null;
    time = 0;
    for (const state of states) {
      state.status = 'pending';
      state.response = null;
      state.correct = null;
      state.attempts = 0;
      state.revealed = false;
    }
  }

  function replay(): void {
    closeForSeek();
    time = 0;
    playing = false;
    play();
  }

  function submit(choiceIndex: number): void {
    if (active === null) return;
    const spec = specs[active];
    const state = states[active];
    if (spec.kind !== 'response' || state.status !== 'open') return;
    if (!isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= spec.options.length) return;

    state.response = choiceIndex;
    state.attempts += 1;
    state.correct = choiceIndex === spec.expectedIndex;
    if (state.correct) state.status = 'resolved';
  }

  function reveal(): void {
    if (active === null || pacing !== 'presenterLed') return;
    const spec = specs[active];
    const state = states[active];
    if (spec.kind !== 'response') return;
    if (state.status !== 'open') return;
    // Resolve without inventing a participant choice. `revealed` is the single
    // engine-owned signal the panel renders; any real response and attempt
    // count stay untouched.
    state.revealed = true;
    state.status = 'resolved';
  }

  function complete(): void {
    if (active === null) return;
    if (states[active].status === 'open') states[active].status = 'resolved';
  }

  function retry(): void {
    if (active === null) return;
    const spec = specs[active];
    const state = states[active];
    if (spec.kind !== 'response' || state.status !== 'open') return;
    if (state.response === null) return;

    state.response = null;
    state.correct = null;
    time = spec.at;
    playing = false;
    openedByPlayback = false;
  }

  function setPacing(value: string): void {
    if (!isPacing(value)) return;
    // Pacing is a host setting: keep progress and the open panel in place.
    pacing = value;
    playing = false;
  }

  return {
    play,
    pause,
    tick,
    seek,
    reset,
    replay,
    retry,
    setPacing,
    submit,
    reveal,
    complete,
    continue: continuePlayback,
    get time() {
      return time;
    },
    get active() {
      return active;
    },
    get pacing() {
      return pacing;
    },
    get checkpoints() {
      return snapshotCheckpoints(specs, states);
    },
    get canContinue() {
      return canContinue();
    },
    get playing() {
      return playing;
    },
  };
}
