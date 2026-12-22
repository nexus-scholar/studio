"use strict";
(() => {
  // src/examples/motion.ts
  function clamp(value, min, max) {
    if (!(min <= max)) throw new RangeError("clamp: min must be <= max");
    return Math.min(max, Math.max(min, value));
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function progress(value, start, end) {
    if (!(end > start)) return value >= end ? 1 : 0;
    return clamp((value - start) / (end - start), 0, 1);
  }
  function smoothstep(t) {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }
  var StudioMotion = { clamp, lerp, progress, smoothstep };
  function installStudioMotion(target = globalThis) {
    Object.assign(target, { StudioMotion });
    return StudioMotion;
  }
  installStudioMotion();
})();
(function (global) {
  if (typeof module === "object" && module && module.exports) {
    if (!global.StudioMotion) throw new Error("StudioMotion was not installed");
    module.exports = global.StudioMotion;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
