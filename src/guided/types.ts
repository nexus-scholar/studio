/*
 * Shared types for the Studio guided experience engine and checkpoint panel.
 *
 * The engine owns checkpoint order, pacing and progress. The panel renders the
 * active checkpoint and forwards participant actions. Both are dependency-free
 * and work offline.
 */

/** How the host paces a guided experience. */
export type Pacing = 'selfPaced' | 'presenterLed';

/** Checkpoint kinds understood by the engine. */
export type CheckpointKind = 'pause' | 'response' | 'interaction';

/** Lifecycle of one checkpoint. */
export type CheckpointStatus = 'pending' | 'open' | 'resolved' | 'complete' | 'skipped';

/** Author fields shared by every checkpoint kind. */
interface CheckpointAuthorFields {
  /** Position on the scene timeline in seconds, from 0 to the duration. */
  at: number;
  /** Plain-text prompt. */
  prompt: string;
  /** Whether the checkpoint gates progress. Defaults to true. */
  required?: boolean;
  /** Optional feedback shown once a response is resolved. */
  explain?: string;
  /** Reset the host simulation before an interaction opens. */
  resetsSimulation?: boolean;
}

export interface PauseCheckpointConfig extends CheckpointAuthorFields {
  kind: 'pause';
}

export interface InteractionCheckpointConfig extends CheckpointAuthorFields {
  kind: 'interaction';
}

export interface ResponseCheckpointConfig extends CheckpointAuthorFields {
  kind: 'response';
  /** At least two plain-text choices. */
  options: readonly string[];
  /** Zero-based index of the expected choice. */
  expectedIndex: number;
}

/** A checkpoint as authored in a guided config. */
export type CheckpointConfig =
  | PauseCheckpointConfig
  | InteractionCheckpointConfig
  | ResponseCheckpointConfig;

/** The guided option accepted by Studio.mount and StudioGuided.create. */
export interface GuidedConfig {
  /** Defaults to 'selfPaced'. */
  pacing?: Pacing | null;
  /** Defaults to an empty list. */
  checkpoints?: readonly CheckpointConfig[] | null;
}

/** Progress fields shared by every checkpoint snapshot. */
export interface CheckpointSnapshotBase {
  /** Authored checkpoint position in seconds. */
  at: number;
  prompt: string;
  required: boolean;
  explain?: string;
  resetsSimulation?: boolean;
  status: CheckpointStatus;
  /** Submitted option index, or null. */
  response: number | null;
  /** Whether the submitted response matched, or null. */
  correct: boolean | null;
  attempts: number;
  /** Engine-owned reveal signal; true after a presenter reveal. */
  revealed: boolean;
}

export interface PauseCheckpointSnapshot extends CheckpointSnapshotBase {
  kind: 'pause';
}

export interface InteractionCheckpointSnapshot extends CheckpointSnapshotBase {
  kind: 'interaction';
}

export interface ResponseCheckpointSnapshot extends CheckpointSnapshotBase {
  kind: 'response';
  options: string[];
  expectedIndex: number;
}

/** A defensive copy of one checkpoint's author fields and progress. */
export type CheckpointSnapshot =
  | PauseCheckpointSnapshot
  | InteractionCheckpointSnapshot
  | ResponseCheckpointSnapshot;

/** The guided engine returned by StudioGuided.create. */
export interface GuidedEngine {
  play(): void;
  pause(): void;
  /** Advance towards an absolute time while playing, stopping at crossings. */
  tick(targetTime: number): void;
  seek(seconds: number): void;
  reset(): void;
  replay(): void;
  retry(): void;
  /** Host setting; invalid values are ignored. */
  setPacing(pacing: Pacing): void;
  submit(choiceIndex: number): void;
  reveal(): void;
  complete(): void;
  /** Acknowledge the open checkpoint and resume when playback opened it. */
  continue(): void;

  readonly time: number;
  readonly active: number | null;
  readonly pacing: Pacing;
  readonly checkpoints: CheckpointSnapshot[];
  readonly canContinue: boolean;
  readonly playing: boolean;
}

/** Localized panel strings. Every key is optional. */
export interface GuidedPanelLabels {
  checkpointOf?: string;
  options?: string;
  submit?: string;
  retry?: string;
  reveal?: string;
  continue?: string;
  correct?: string;
  incorrect?: string;
  answer?: string;
  revealed?: string;
  task?: string;
  optional?: string;
}

/** Synchronous participant actions forwarded by the panel. */
export interface GuidedDispatch {
  (action: 'submit', optionIndex: number): void;
  (action: 'retry' | 'reveal' | 'continue'): void;
}

/** A mounted checkpoint panel. */
export interface GuidedPanel {
  /** Re-render from an engine snapshot. Call on state changes, not per frame. */
  render(engine: GuidedEngine, focusHeading?: boolean): void;
  /** Idempotent cleanup: removes listeners, DOM and focus bookkeeping. */
  destroy(): void;
}

/** Classic-script namespace installed as window.StudioGuided. */
export interface GuidedNamespace {
  create(config: GuidedConfig, duration: number): GuidedEngine;
}

/** Classic-script namespace installed as window.StudioGuidedPanel. */
export interface GuidedPanelNamespace {
  mount(
    root: HTMLElement,
    nav: HTMLElement,
    labels: GuidedPanelLabels | null | undefined,
    dispatch: GuidedDispatch,
  ): GuidedPanel;
}

declare global {
  interface Window {
    StudioGuided?: GuidedNamespace;
    StudioGuidedPanel?: GuidedPanelNamespace;
  }
  /** Node/globalThis fallback used by the classic panel script. */
  var StudioGuidedPanel: GuidedPanelNamespace | undefined;
}
