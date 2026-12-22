// Typed views of the classic-script artifacts under test.
//
// The player artifacts are plain JavaScript with no declaration files, so
// tests load them through createRequire and validate their public shape at
// runtime. This keeps the suite honest: a drifted artifact fails loudly
// instead of being silently cast or suppressed.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// ------------------------------------------------------------ guided engine

export type GuidedKind = 'pause' | 'response' | 'interaction';
export type GuidedStatus = 'pending' | 'open' | 'resolved' | 'complete' | 'skipped';
export type GuidedPacing = 'selfPaced' | 'presenterLed';

export interface GuidedCheckpointSnapshot {
  at: number;
  kind: GuidedKind;
  prompt: string;
  required: boolean;
  options?: string[];
  expectedIndex?: number;
  explain?: string;
  resetsSimulation?: boolean;
  status: GuidedStatus;
  response: number | null;
  correct: boolean | null;
  attempts: number;
  revealed: boolean;
}

// The engine validates every argument itself, so the facade keeps the
// artifact's own contract: callers may pass anything and invalid input is
// ignored or rejected by the implementation under test.
export interface GuidedEngine {
  readonly time: number;
  readonly active: number | null;
  readonly pacing: GuidedPacing;
  readonly checkpoints: GuidedCheckpointSnapshot[];
  readonly canContinue: boolean;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  tick(target: unknown): void;
  seek(seconds: unknown): void;
  reset(): void;
  replay(): void;
  retry(): void;
  setPacing(value: unknown): void;
  submit(choiceIndex: unknown): void;
  reveal(): void;
  complete(): void;
  continue(): void;
}

export interface GuidedModule {
  create(config: unknown, duration: unknown): GuidedEngine;
}

const ENGINE_METHODS = [
  'play',
  'pause',
  'tick',
  'seek',
  'reset',
  'replay',
  'retry',
  'setPacing',
  'submit',
  'reveal',
  'complete',
  'continue',
] as const;

export function isGuidedEngine(value: unknown): value is GuidedEngine {
  if (!isRecord(value)) return false;
  if (!ENGINE_METHODS.every((method) => typeof value[method] === 'function')) {
    return false;
  }
  const { time, active, pacing, checkpoints, canContinue, playing } = value;
  return (
    typeof time === 'number' &&
    (active === null || typeof active === 'number') &&
    typeof pacing === 'string' &&
    Array.isArray(checkpoints) &&
    typeof canContinue === 'boolean' &&
    typeof playing === 'boolean'
  );
}

export function loadGuidedArtifact(): GuidedModule {
  const artifact: unknown = require('../template/studio/player/guided.js');
  if (!isRecord(artifact) || typeof artifact.create !== 'function') {
    throw new Error('template/studio/player/guided.js must export create()');
  }
  const create = artifact.create;
  return {
    create(config, duration) {
      const engine: unknown = create(config, duration);
      if (!isGuidedEngine(engine)) {
        throw new Error('guided.js create() must return a guided engine');
      }
      return engine;
    },
  };
}

// ----------------------------------------------------------- motion helpers

export interface MotionHelpers {
  clamp(value: number, min: number, max: number): number;
  lerp(a: number, b: number, t: number): number;
  progress(value: number, start: number, end: number): number;
  smoothstep(t: number): number;
}

function isMotionHelpers(value: unknown): value is MotionHelpers {
  return (
    isRecord(value) &&
    typeof value.clamp === 'function' &&
    typeof value.lerp === 'function' &&
    typeof value.progress === 'function' &&
    typeof value.smoothstep === 'function'
  );
}

export function loadMotionArtifact(): MotionHelpers {
  const artifact: unknown = require('../examples/motion.js');
  if (!isMotionHelpers(artifact)) {
    throw new Error('examples/motion.js must export the motion helpers');
  }
  return artifact;
}
