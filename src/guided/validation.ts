/*
 * Runtime validation for guided author configs.
 *
 * Author configs usually arrive from plain JavaScript or JSON, so every value
 * is checked before the engine trusts it. Errors keep the documented TypeError
 * contract and messages.
 */
import type { Pacing } from './types';

/** A plain object (not null, not an array). */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Math.floor(value) === value;
}

export function isPacing(value: unknown): value is Pacing {
  return value === 'selfPaced' || value === 'presenterLed';
}

function isCheckpointKind(value: unknown): value is 'pause' | 'response' | 'interaction' {
  return value === 'pause' || value === 'response' || value === 'interaction';
}

interface ValidatedCheckpointBase {
  readonly at: number;
  readonly prompt: string;
  readonly required: boolean;
  readonly explain?: string;
  readonly resetsSimulation?: boolean;
}

export interface ValidatedPauseCheckpoint extends ValidatedCheckpointBase {
  readonly kind: 'pause';
}

export interface ValidatedResponseCheckpoint extends ValidatedCheckpointBase {
  readonly kind: 'response';
  readonly options: readonly string[];
  readonly expectedIndex: number;
}

export interface ValidatedInteractionCheckpoint extends ValidatedCheckpointBase {
  readonly kind: 'interaction';
}

/** A checkpoint whose documented fields are checked and copied. */
export type ValidatedCheckpoint =
  | ValidatedPauseCheckpoint
  | ValidatedResponseCheckpoint
  | ValidatedInteractionCheckpoint;

export interface ValidatedExperience {
  readonly pacing: Pacing;
  readonly checkpoints: readonly ValidatedCheckpoint[];
}

function validateCheckpoint(value: unknown, index: number, duration: number): ValidatedCheckpoint {
  if (!isObject(value)) {
    throw new TypeError(`StudioGuided.create: checkpoint ${index} must be an object`);
  }
  const at = value.at;
  if (!isFiniteNumber(at) || at < 0 || at > duration) {
    throw new TypeError(`StudioGuided.create: checkpoint ${index} needs a finite at between 0 and duration`);
  }
  const kind = value.kind;
  if (!isCheckpointKind(kind)) {
    throw new TypeError(`StudioGuided.create: checkpoint ${index} has an unsupported kind`);
  }
  const prompt = value.prompt;
  if (typeof prompt !== 'string') {
    throw new TypeError(`StudioGuided.create: checkpoint ${index} needs a plain-text prompt`);
  }
  const required = value.required;
  if (required !== undefined && typeof required !== 'boolean') {
    throw new TypeError(`StudioGuided.create: checkpoint ${index} required must be a boolean`);
  }

  const explain = typeof value.explain === 'string' ? value.explain : undefined;
  const resetsSimulation = typeof value.resetsSimulation === 'boolean' ? value.resetsSimulation : undefined;
  const shared = {
    at,
    prompt,
    required: required !== false,
    ...(explain === undefined ? {} : { explain }),
    ...(resetsSimulation === undefined ? {} : { resetsSimulation }),
  };

  if (kind === 'response') {
    const rawOptions = value.options;
    if (!Array.isArray(rawOptions) || rawOptions.length < 2) {
      throw new TypeError(`StudioGuided.create: response ${index} needs at least two options`);
    }
    const entries: readonly unknown[] = rawOptions;
    const options: string[] = [];
    for (const option of entries) {
      if (typeof option !== 'string') {
        throw new TypeError(`StudioGuided.create: response ${index} options must be text`);
      }
      options.push(option);
    }
    const expectedIndex = value.expectedIndex;
    if (!isInteger(expectedIndex) || expectedIndex < 0 || expectedIndex >= options.length) {
      throw new TypeError(`StudioGuided.create: response ${index} needs a valid expectedIndex`);
    }
    return { ...shared, kind: 'response', options, expectedIndex };
  }
  if (kind === 'interaction') return { ...shared, kind: 'interaction' };
  return { ...shared, kind: 'pause' };
}

/** Validate a guided config and copy every documented author field. */
export function validateExperience(config: unknown, duration: unknown): ValidatedExperience {
  if (!isObject(config)) {
    throw new TypeError('StudioGuided.create: config must be an object');
  }
  if (!isFiniteNumber(duration) || duration <= 0) {
    throw new TypeError('StudioGuided.create: duration must be a positive finite number');
  }

  const rawPacing = config.pacing;
  const pacing = rawPacing === undefined || rawPacing === null ? 'selfPaced' : rawPacing;
  if (!isPacing(pacing)) {
    throw new TypeError(`StudioGuided.create: unsupported pacing "${String(pacing)}"`);
  }

  const rawCheckpoints = config.checkpoints;
  const input = rawCheckpoints === undefined || rawCheckpoints === null ? [] : rawCheckpoints;
  if (!Array.isArray(input)) {
    throw new TypeError('StudioGuided.create: checkpoints must be an array');
  }
  const entries: readonly unknown[] = input;

  return {
    pacing,
    checkpoints: entries.map((checkpoint, index) => validateCheckpoint(checkpoint, index, duration)),
  };
}
