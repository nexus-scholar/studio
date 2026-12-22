/*
 * Studio motion helpers.
 *
 * Dependency-free and deterministic: every helper is a pure function of its
 * arguments, so a scene renders the same frame for the same time in smooth
 * and reduced-motion modes. The helpers stay in the examples until they are
 * validated; animation.ts uses clamp/lerp/progress as drop-in equivalents and
 * smoothstep is exported and tested without being forced into the drawing,
 * whose cosine ease already matches the existing visuals.
 *
 * Browser: the module installs window.StudioMotion when it runs as a classic
 * script. Node tests: the build appends a CommonJS footer so require/import
 * returns the same helper object.
 */

export interface MotionHelpers {
  clamp(value: number, min: number, max: number): number;
  lerp(a: number, b: number, t: number): number;
  progress(value: number, start: number, end: number): number;
  smoothstep(t: number): number;
}

declare global {
  interface Window {
    StudioMotion: MotionHelpers;
  }
}

/** clamp(value, min, max) - value held inside [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  if (!(min <= max)) throw new RangeError('clamp: min must be <= max');
  return Math.min(max, Math.max(min, value));
}

/**
 * lerp(a, b, t) - linear interpolation; t is not clamped, so t outside
 * [0, 1] extrapolates. Use progress()/clamp() first if you need a bound.
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * progress(value, start, end) - 0 at/before start, 1 at/after end, linear in
 * between. A zero-length or reversed segment is a step: 0 before end, 1 from
 * end on, never NaN.
 */
export function progress(value: number, start: number, end: number): number {
  if (!(end > start)) return value >= end ? 1 : 0;
  return clamp((value - start) / (end - start), 0, 1);
}

/**
 * smoothstep(t) - cubic ease of t clamped to [0, 1]: 0 at 0, 1 at 1, 0.5 at
 * 0.5, flat tangents at both ends.
 */
export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export const StudioMotion: MotionHelpers = { clamp, lerp, progress, smoothstep };

/**
 * Publish the helpers on a global object. Browsers pass window (via
 * globalThis); the CommonJS build uses the same installation so its footer can
 * export the object it finds on globalThis.
 */
export function installStudioMotion(target: object = globalThis): MotionHelpers {
  Object.assign(target, { StudioMotion });
  return StudioMotion;
}

installStudioMotion();
