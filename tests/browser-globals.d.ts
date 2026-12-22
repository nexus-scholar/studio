// Ambient browser-side contracts for the classic player scripts the browser
// checks drive. This file is never executed: it only types page.evaluate()
// callbacks, which run inside the page next to those scripts.
import type {
  GuidedCheckpointSnapshot,
  GuidedEngine,
} from './artifacts.mts';
import type { GuidedNamespace, GuidedPanelNamespace } from '../src/guided/types';

declare global {
  interface StudioSceneState {
    reducedMotion: boolean;
  }

  interface StudioScene {
    duration?: number;
    draw?(seconds: number, state: StudioSceneState): void;
    resize?(width: number, height: number): void;
    reset?(): void;
    beginInteraction?(
      checkpoint: unknown,
      complete: () => void,
    ): (() => void) | void;
  }

  interface StudioGuidedOptions {
    pacing?: string;
    checkpoints?: unknown[];
  }

  interface StudioMountOptions {
    mode?: 'animation' | 'interactive';
    motion?: 'auto' | 'smooth' | 'reduced';
    labels?: Record<string, string>;
    guided?: StudioGuidedOptions;
  }

  interface StudioPlayer {
    readonly time: number;
    readonly playing: boolean;
    readonly pacing: string | null;
    readonly active: number | null;
    readonly checkpoints:
      | GuidedCheckpointSnapshot[]
      | { checkpoints: GuidedCheckpointSnapshot[] };
    readonly canContinue: boolean;
    play(): void;
    pause(): void;
    seek(seconds: number): void;
    reset(): void;
    retry?(): void;
    setPacing?(value: string): void;
    destroy(): void;
  }

  interface StudioStatic {
    mount(
      root: Element,
      scene: StudioScene,
      options?: StudioMountOptions,
    ): StudioPlayer;
  }

  interface StudioGuidedStatic {
    create(config: unknown, duration: unknown): GuidedEngine;
  }

  interface StudioGuidedPanelStatic {
    mount(...args: unknown[]): unknown;
  }

  interface Window {
    player: StudioPlayer;
    iframePlayer: StudioPlayer;
    Studio: StudioStatic;
    // The guided sources own these two globals; keep the declarations here
    // identical to src/guided/types.ts so one program can merge both.
    StudioGuided?: GuidedNamespace;
    StudioGuidedPanel?: GuidedPanelNamespace;
    __draws: Array<[seconds: number, reducedMotion: boolean]>;
    __scene: { pos: number; resets: number };
    sceneKeys: number;
    sceneHandler: EventListener;
  }

  // The player scripts publish these on the global object, so bare
  // references inside the page resolve to the same values as window.*.
  var player: StudioPlayer;
  var Studio: StudioStatic;
  var StudioGuided: StudioGuidedStatic;
}

export {};
