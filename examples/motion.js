/*
 * Studio motion helpers — trial used only by examples/animation.html.
 *
 * Dependency-free and deterministic: every helper is a pure function of its
 * arguments, so a scene renders the same frame for the same time in smooth
 * and reduced-motion modes. This file intentionally lives outside template/
 * until the helpers are validated in the examples. animation.html uses
 * clamp/lerp/progress as drop-in equivalents; smoothstep is exported and
 * tested here but not forced into the drawing, whose cosine ease already
 * matches the existing visuals.
 *
 * Browser: loads as a classic script and sets window.StudioMotion.
 * Node tests: require/import the same file (CommonJS interop).
 */
(function (global) {
  'use strict';

  // clamp(value, min, max) — value held inside [min, max].
  function clamp(value, min, max) {
    if (!(min <= max)) throw new RangeError('clamp: min must be <= max');
    return Math.min(max, Math.max(min, value));
  }

  // lerp(a, b, t) — linear interpolation; t is not clamped, so t outside
  // [0, 1] extrapolates. Use progress()/clamp() first if you need a bound.
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // progress(value, start, end) — 0 at/before start, 1 at/after end,
  // linear in between. A zero-length or reversed segment is a step:
  // 0 before end, 1 from end on, never NaN.
  function progress(value, start, end) {
    if (!(end > start)) return value >= end ? 1 : 0;
    return clamp((value - start) / (end - start), 0, 1);
  }

  // smoothstep(t) — cubic ease of t clamped to [0, 1]:
  // 0 at 0, 1 at 1, 0.5 at 0.5, flat tangents at both ends.
  function smoothstep(t) {
    var x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  var StudioMotion = {
    clamp: clamp,
    lerp: lerp,
    progress: progress,
    smoothstep: smoothstep
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = StudioMotion;
  global.StudioMotion = StudioMotion;
})(typeof globalThis !== 'undefined' ? globalThis : this);
