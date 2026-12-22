// Unit tests for the examples-only motion helpers.
// Run with: node --test tests/motion.test.mts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { loadMotionArtifact } from './artifacts.mts';

const { clamp, lerp, progress, smoothstep } = loadMotionArtifact();

test('clamp holds values inside [min, max]', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
  assert.equal(clamp(0, 0, 1), 0);
  assert.equal(clamp(1, 0, 1), 1);
  assert.throws(() => clamp(0, 1, 0), RangeError);
});

test('lerp interpolates endpoints and midpoints, and extrapolates unclamped', () => {
  assert.equal(lerp(2, 4, 0), 2);
  assert.equal(lerp(2, 4, 1), 4);
  assert.equal(lerp(2, 4, 0.5), 3);
  assert.equal(lerp(0, 10, 1.5), 15);
  assert.equal(lerp(0, 10, -0.5), -5);
});

test('progress is 0 at start, 1 at end, linear and clamped outside', () => {
  assert.equal(progress(0, 0, 12), 0);
  assert.equal(progress(12, 0, 12), 1);
  assert.equal(progress(6, 0, 12), 0.5);
  assert.equal(progress(-3, 0, 12), 0);
  assert.equal(progress(99, 0, 12), 1);
  // A mid-scene segment, not just the whole duration.
  assert.equal(progress(3, 3, 6), 0);
  assert.equal(progress(4.5, 3, 6), 0.5);
  assert.equal(progress(6, 3, 6), 1);
});

test('progress on a zero-length segment is a deterministic step, never NaN', () => {
  assert.equal(progress(4.9, 5, 5), 0);
  assert.equal(progress(5, 5, 5), 1);
  assert.equal(progress(5.1, 5, 5), 1);
  assert.equal(progress(5, 6, 3), 1);
  assert.equal(progress(2, 6, 3), 0);
});

test('smoothstep eases 0 to 1 with a flat midpoint of 0.5', () => {
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
  assert.equal(smoothstep(0.5), 0.5);
  assert.equal(smoothstep(0.25), 0.15625);
  assert.equal(smoothstep(-1), 0);
  assert.equal(smoothstep(2), 1);
  // Composition with progress is the intended segment-easing use.
  assert.equal(smoothstep(progress(4.5, 3, 6)), 0.5);
});

test('helpers are deterministic: same input, same output, no state', () => {
  for (const run of [
    () => clamp(7, 0, 12),
    () => lerp(0.78, 1.12, 0.25),
    () => progress(3, 0, 12),
    () => smoothstep(0.3),
  ]) {
    assert.equal(run(), run());
  }
});

test('animation example uses the local helper; template stays untouched', () => {
  const html = fs.readFileSync(new URL('../examples/animation.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="\.\/motion\.js"><\/script>/);
  assert.match(html, /StudioMotion/);
  assert.equal(fs.existsSync(new URL('../examples/motion.js', import.meta.url)), true);
  assert.equal(fs.existsSync(new URL('../template/studio/player/motion.js', import.meta.url)), false);
});
