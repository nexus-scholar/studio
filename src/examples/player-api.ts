/**
 * Typed view of the classic Studio player API implemented by
 * template/studio/player/{player,guided}.js.
 *
 * Integration note: once src/player/index.ts exists in the same checkout,
 * this local interface should be replaced by the real player types, for
 * example:
 *
 *   export type StudioMount = typeof import('../player/index').mount;
 *
 * The examples depend only on mount(), the scene hooks and the guided
 * getters below, so that swap should not require changes in the examples.
 */

export type Pacing = 'selfPaced' | 'presenterLed';
export type MotionMode = 'auto' | 'smooth' | 'reduced';
export type CheckpointKind = 'pause' | 'response' | 'interaction';
export type CheckpointStatus = 'pending' | 'open' | 'resolved' | 'complete' | 'skipped';

export interface SceneDrawSettings {
  readonly reducedMotion: boolean;
}

/** Author-facing checkpoint fields accepted by `guided.checkpoints`. */
export interface GuidedCheckpoint {
  readonly at: number;
  readonly kind: CheckpointKind;
  readonly prompt: string;
  readonly required?: boolean;
  readonly options?: readonly string[];
  readonly expectedIndex?: number;
  readonly explain?: string;
  readonly resetsSimulation?: boolean;
}

/** Defensive snapshot the engine hands to beginInteraction(). */
export interface GuidedCheckpointSnapshot extends GuidedCheckpoint {
  readonly status: CheckpointStatus;
  readonly response: number | null;
  readonly correct: boolean | null;
  readonly attempts: number;
  readonly revealed: boolean;
}

export interface SceneBase {
  reset?(): void;
  resize?(width: number, height: number): void;
}

export interface InteractiveScene extends SceneBase {}

export interface AnimationScene extends SceneBase {
  readonly duration: number;
  draw(seconds: number, settings: SceneDrawSettings): void;
}

export interface GuidedScene extends AnimationScene {
  beginInteraction?(
    checkpoint: GuidedCheckpointSnapshot,
    done: () => void,
  ): (() => void) | void;
}

export interface Player {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  reset(): void;
  destroy(): void;
  readonly time: number;
  readonly playing: boolean;
}

export interface GuidedPlayer extends Player {
  readonly pacing: Pacing;
  readonly active: number | null;
  readonly checkpoints: readonly GuidedCheckpointSnapshot[];
  readonly canContinue: boolean;
  replay(): void;
  retry(): void;
  setPacing(value: Pacing): void;
  submit(index: number): void;
  reveal(): void;
  complete(): void;
  continue(): void;
}

/** Every label the player understands, including its alias keys. */
export interface PlayerLabels {
  play: string;
  pause: string;
  reset: string;
  fullscreen: string;
  exitFullscreen: string;
  seek: string;
  motion: string;
  motionAuto: string;
  motionSmooth: string;
  motionReduced: string;
  controls: string;
  fullscreenExit?: string;
  auto?: string;
  smooth?: string;
  reduced?: string;
}

export type PlayerLabelOverrides = Partial<PlayerLabels>;

export interface PlayerOptions {
  labels?: PlayerLabelOverrides;
  label?: PlayerLabelOverrides;
  motion?: MotionMode;
  motionMode?: MotionMode;
  reducedMotionMode?: MotionMode;
  reducedMotion?: boolean;
}

export interface AnimationOptions extends PlayerOptions {
  mode?: 'animation';
}

export interface InteractiveOptions extends PlayerOptions {
  mode?: 'interactive';
}

export interface GuidedConfig {
  pacing?: Pacing;
  checkpoints?: readonly GuidedCheckpoint[];
}

export interface GuidedOptions extends AnimationOptions {
  mode?: 'animation';
  guided: GuidedConfig;
}

export interface StudioMount {
  (root: HTMLElement, scene: GuidedScene, options: GuidedOptions): GuidedPlayer;
  (root: HTMLElement, scene: AnimationScene, options: AnimationOptions): Player;
  (root: HTMLElement, scene: InteractiveScene, options: InteractiveOptions): Player;
}

export interface StudioApi {
  mount: StudioMount;
}

declare global {
  interface Window {
    Studio: StudioApi;
    player?: Player;
  }
}
