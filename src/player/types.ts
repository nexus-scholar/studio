import type {
  CheckpointSnapshot,
  GuidedConfig,
  GuidedNamespace,
  GuidedPanelNamespace,
  Pacing
} from '../guided/types';
import type { LabelOverrides } from './labels';

export type {
  CheckpointConfig,
  CheckpointSnapshot,
  GuidedConfig,
  GuidedEngine,
  GuidedPanel
} from '../guided/types';

export type PlayerMode = 'animation' | 'interactive';
export type MotionMode = 'auto' | 'smooth' | 'reduced';
export type GuidedPacing = Pacing;

export interface DrawState {
  reducedMotion: boolean;
}

/** Anything a stage can render. Animation scenes narrow `draw` and `duration`. */
export interface Scene {
  duration?: number;
  draw?(seconds: number, state: DrawState): void;
  reset?(): void;
  resize?(width: number, height: number): void;
  beginInteraction?(checkpoint: CheckpointSnapshot, done: () => void): (() => void) | void;
}

export interface AnimationScene extends Scene {
  duration: number;
  draw(seconds: number, state: DrawState): void;
}

export interface InteractiveScene extends Scene {}

/** An animation scene that can hand input to an open guided interaction. */
export interface GuidedScene extends AnimationScene {
  beginInteraction?(checkpoint: CheckpointSnapshot, done: () => void): (() => void) | void;
}

export interface PlayerOptions {
  mode?: PlayerMode;
  motion?: MotionMode;
  motionMode?: MotionMode;
  reducedMotionMode?: MotionMode;
  reducedMotion?: boolean;
  labels?: LabelOverrides;
  label?: LabelOverrides;
  guided?: GuidedConfig;
  [key: string]: unknown;
}

/**
 * The transport returned by {@link Mount}. Guided members exist only when the
 * player was mounted with `guided`; {@link GuidedPlayer} narrows them.
 */
export interface Player {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  reset(): void;
  destroy(): void;
  readonly time: number;
  readonly playing: boolean;
  replay?(): void;
  retry?(): void;
  setPacing?(value: GuidedPacing): void;
  submit?(index: number): void;
  reveal?(): void;
  complete?(): void;
  continue?(): void;
  readonly pacing?: GuidedPacing | null;
  readonly active?: number | null;
  readonly checkpoints?: readonly CheckpointSnapshot[];
  readonly canContinue?: boolean;
}

export interface GuidedPlayer extends Player {
  replay(): void;
  retry(): void;
  setPacing(value: GuidedPacing): void;
  submit(index: number): void;
  reveal(): void;
  complete(): void;
  continue(): void;
  readonly pacing: GuidedPacing;
  readonly active: number | null;
  readonly checkpoints: readonly CheckpointSnapshot[];
  readonly canContinue: boolean;
}

export type Mount = (root: HTMLElement, scene: Scene, options?: PlayerOptions | null) => Player;

export interface StudioNamespace {
  mount?: Mount;
  [key: string]: unknown;
}

export type StudioGuidedNamespace = GuidedNamespace;
export type StudioGuidedPanelNamespace = GuidedPanelNamespace;
