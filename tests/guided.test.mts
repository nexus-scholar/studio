// Unit tests for the guided experiences engine (no DOM, no browser).
// Run with: node --test tests/guided.test.mts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  isGuidedEngine,
  loadGuidedArtifact,
  type GuidedEngine,
  type GuidedKind,
  type GuidedModule,
} from './artifacts.mts';

const { create } = loadGuidedArtifact();

const DURATION = 10;

interface CheckpointInput {
  at: number;
  kind: GuidedKind;
  prompt: string;
  required?: boolean;
  options?: string[];
  expectedIndex?: number;
  explain?: string;
  metadata?: Record<string, unknown>;
}

interface GuidedTestConfig {
  pacing?: unknown;
  checkpoints?: unknown[];
}

const pause = (at: number, extra: Partial<CheckpointInput> = {}): CheckpointInput => ({
  at,
  kind: 'pause',
  prompt: `pause at ${at}`,
  ...extra,
});

const response = (at: number, extra: Partial<CheckpointInput> = {}): CheckpointInput => ({
  at,
  kind: 'response',
  prompt: `response at ${at}`,
  options: ['wrong', 'right', 'other'],
  expectedIndex: 1,
  ...extra,
});

const interaction = (at: number, extra: Partial<CheckpointInput> = {}): CheckpointInput => ({
  at,
  kind: 'interaction',
  prompt: `interaction at ${at}`,
  ...extra,
});

function make(
  checkpoints: CheckpointInput[] = [],
  config: GuidedTestConfig = {},
): GuidedEngine {
  return create({ checkpoints, ...config }, DURATION);
}

test('create rejects invalid durations and configurations', () => {
  for (const duration of [0, -1, NaN, Infinity, '10', undefined]) {
    assert.throws(() => create({}, duration), TypeError, `duration ${String(duration)}`);
  }
  assert.throws(() => create(null, DURATION), TypeError);
  assert.throws(() => create([], DURATION), TypeError);
  assert.throws(() => create({ pacing: 'fast' }, DURATION), TypeError);
  assert.throws(() => create({ checkpoints: {} }, DURATION), TypeError);

  const invalid: Array<[string, unknown]> = [
    ['negative at', { at: -1, kind: 'pause', prompt: 'p' }],
    ['at beyond duration', { at: 11, kind: 'pause', prompt: 'p' }],
    ['non-finite at', { at: NaN, kind: 'pause', prompt: 'p' }],
    ['unknown kind', { at: 1, kind: 'quiz', prompt: 'p' }],
    ['missing prompt', { at: 1, kind: 'pause' }],
    ['non-boolean required', { at: 1, kind: 'pause', prompt: 'p', required: 'yes' }],
    ['response with one option', { at: 1, kind: 'response', prompt: 'p', options: ['a'], expectedIndex: 0 }],
    ['response without options', { at: 1, kind: 'response', prompt: 'p', expectedIndex: 0 }],
    ['response with non-text option', { at: 1, kind: 'response', prompt: 'p', options: ['a', 2], expectedIndex: 0 }],
    ['response with missing expectedIndex', { at: 1, kind: 'response', prompt: 'p', options: ['a', 'b'] }],
    ['response with out-of-range expectedIndex', { at: 1, kind: 'response', prompt: 'p', options: ['a', 'b'], expectedIndex: 2 }],
  ];
  for (const [label, checkpoint] of invalid) {
    assert.throws(() => create({ checkpoints: [checkpoint] }, DURATION), TypeError, label);
  }
  assert.throws(() => create({ checkpoints: [null] }, DURATION), TypeError);
});

test('initial getters expose a paused, empty experience', () => {
  const engine = make([pause(2), response(4, { required: false })]);
  assert.equal(engine.time, 0);
  assert.equal(engine.active, null);
  assert.equal(engine.playing, false);
  assert.equal(engine.pacing, 'selfPaced');
  assert.equal(engine.canContinue, false);

  const snapshots = engine.checkpoints;
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0].required, true);
  assert.equal(snapshots[1].required, false);
  for (const snapshot of snapshots) {
    assert.equal(snapshot.status, 'pending');
    assert.equal(snapshot.response, null);
    assert.equal(snapshot.correct, null);
    assert.equal(snapshot.attempts, 0);
    assert.equal(snapshot.revealed, false);
  }
});

test('checkpoint snapshots are defensive copies', () => {
  const config = { checkpoints: [response(2, { explain: 'because' })] };
  const engine = create(config, DURATION);

  const checkpoint = config.checkpoints[0];
  checkpoint.prompt = 'mutated';
  const options = checkpoint.options;
  assert.ok(options);
  options[0] = 'mutated';

  const first = engine.checkpoints;
  assert.equal(first[0].prompt, 'response at 2');
  const firstOptions = first[0].options;
  assert.ok(firstOptions);
  assert.equal(firstOptions[0], 'wrong');
  assert.equal(first[0].explain, 'because');

  first[0].status = 'complete';
  first[0].revealed = true;
  firstOptions.push('extra');
  first.push({ ...first[0], at: 99 });

  const second = engine.checkpoints;
  assert.equal(second.length, 1);
  assert.equal(second[0].status, 'pending');
  assert.equal(second[0].revealed, false);
  assert.deepEqual(second[0].options, ['wrong', 'right', 'other']);
  assert.notEqual(engine.checkpoints, engine.checkpoints);
});

test('checkpoint snapshots expose only documented fields as defensive copies', () => {
  const metadata = { source: 'lesson-1' };
  const engine = create({ checkpoints: [pause(2, { metadata, explain: 'because' })] }, DURATION);
  const snapshot = engine.checkpoints[0];
  assert.equal(snapshot.explain, 'because');
  // Unknown nested metadata is not shared by reference or exposed.
  assert.equal('metadata' in snapshot, false);
});

test('play opens a checkpoint at zero and continue resumes', () => {
  const engine = make([pause(0)]);
  engine.play();
  assert.equal(engine.time, 0);
  assert.equal(engine.active, 0);
  assert.equal(engine.playing, false);
  assert.equal(engine.canContinue, true);

  engine.continue();
  assert.equal(engine.active, null);
  assert.equal(engine.playing, true);
  engine.tick(5);
  assert.equal(engine.time, 5);
  assert.equal(engine.playing, true);
});

test('a long frame stops exactly at the first incomplete checkpoint', () => {
  const engine = make([pause(2), pause(4)]);
  engine.play();
  engine.tick(100);
  assert.equal(engine.time, 2);
  assert.equal(engine.active, 0);
  assert.equal(engine.playing, false);

  engine.continue();
  assert.equal(engine.playing, true);
  engine.tick(100);
  assert.equal(engine.time, 4);
  assert.equal(engine.active, 1);

  engine.continue();
  engine.tick(100);
  assert.equal(engine.time, DURATION);
  assert.equal(engine.active, null);
  assert.equal(engine.playing, false);
});

test('tied checkpoints open one at a time in author order', () => {
  // Author order differs from chronological order; ties keep array order.
  const engine = make([
    pause(2, { prompt: 'first tie' }),
    pause(1),
    pause(2, { prompt: 'second tie' }),
  ]);
  const seen: Array<number | null> = [];

  engine.play();
  engine.tick(5);
  seen.push(engine.active);
  engine.continue(); // checkpoint at 1 acknowledged, playback resumes
  engine.tick(5);
  seen.push(engine.active);
  engine.continue(); // first tie acknowledged, second tie opens at the same time
  seen.push(engine.active);
  assert.equal(engine.time, 2);
  assert.equal(engine.playing, false);
  engine.continue();
  assert.equal(engine.playing, true);

  assert.deepEqual(seen, [1, 0, 2]);
});

test('forward seek is gated in selfPaced and unrestricted in presenterLed', () => {
  const gated = make([response(4)]);
  gated.seek(6);
  assert.equal(gated.time, 4);
  assert.equal(gated.active, 0);
  assert.equal(gated.playing, false);

  // A second forward seek while blocked stays on the same checkpoint.
  gated.seek(8);
  assert.equal(gated.time, 4);
  assert.equal(gated.active, 0);

  gated.setPacing('presenterLed');
  gated.seek(8);
  assert.equal(gated.time, 8);
  assert.equal(gated.active, null);

  const unrestricted = make([response(4)], { pacing: 'presenterLed' });
  unrestricted.seek(6);
  assert.equal(unrestricted.time, 6);
  assert.equal(unrestricted.active, null);

  const optional = make([response(4, { required: false })]);
  optional.seek(6);
  assert.equal(optional.time, 6);
  assert.equal(optional.active, null);
});

test('seek backward closes the panel but keeps progress', () => {
  const engine = make([response(2)]);
  engine.play();
  engine.tick(5);
  engine.submit(0);
  assert.equal(engine.checkpoints[0].attempts, 1);

  engine.seek(1);
  assert.equal(engine.time, 1);
  assert.equal(engine.active, null);
  let snapshot = engine.checkpoints[0];
  assert.equal(snapshot.status, 'pending');
  assert.equal(snapshot.response, 0);
  assert.equal(snapshot.correct, false);
  assert.equal(snapshot.attempts, 1);

  engine.play();
  engine.tick(5);
  assert.equal(engine.active, 0);
  snapshot = engine.checkpoints[0];
  assert.equal(snapshot.response, 0);
  assert.equal(snapshot.attempts, 1);
  assert.equal(engine.canContinue, false);
});

test('a resolved checkpoint stays closed after rewinding', () => {
  const engine = make([response(2)]);
  engine.play();
  engine.tick(5);
  engine.submit(1);
  engine.seek(0);
  assert.equal(engine.active, null);
  assert.equal(engine.checkpoints[0].status, 'complete');

  engine.play();
  engine.tick(100);
  assert.equal(engine.active, null);
  assert.equal(engine.time, DURATION);
});

test('backward seek to an exact checkpoint honors it on play', () => {
  const engine = make([pause(4)], { pacing: 'presenterLed' });
  engine.seek(6);
  assert.equal(engine.time, 6);
  assert.equal(engine.active, null);

  engine.seek(4);
  assert.equal(engine.time, 4);
  assert.equal(engine.active, null);

  engine.play();
  assert.equal(engine.active, 0);
  assert.equal(engine.time, 4);
  assert.equal(engine.playing, false);
});

test('seek clamps to the duration and pauses playback', () => {
  const engine = make();
  engine.play();
  engine.tick(2);
  assert.equal(engine.playing, true);

  engine.seek(100);
  assert.equal(engine.time, DURATION);
  assert.equal(engine.playing, false);
  engine.seek(-5);
  assert.equal(engine.time, 0);

  const before = engine.time;
  engine.seek(NaN);
  engine.seek(Infinity);
  assert.equal(engine.time, before);
});

test('continue after playback resumes; continue after seek or retry stays paused', () => {
  const fromPlayback = make([pause(2)]);
  fromPlayback.play();
  fromPlayback.tick(5);
  fromPlayback.continue();
  assert.equal(fromPlayback.playing, true);

  const fromSeek = make([pause(2)]);
  fromSeek.seek(5);
  assert.equal(fromSeek.active, 0);
  fromSeek.continue();
  assert.equal(fromSeek.active, null);
  assert.equal(fromSeek.playing, false);

  // Repeated play while the panel is open acts as Continue.
  const repeated = make([pause(2)]);
  repeated.seek(5);
  assert.equal(repeated.active, 0);
  repeated.play();
  assert.equal(repeated.active, null);
  assert.equal(repeated.playing, false);

  const blocked = make([response(2)]);
  blocked.seek(5);
  assert.equal(blocked.active, 0);
  blocked.play();
  assert.equal(blocked.active, 0);
  assert.equal(blocked.playing, false);
});

test('seek while a playback checkpoint is open leaves continue paused', () => {
  // A blocked forward seek keeps the checkpoint open but disarms auto-resume.
  const blocked = make([pause(2), pause(4)]);
  blocked.play();
  blocked.tick(5);
  assert.equal(blocked.active, 0);
  blocked.seek(3);
  assert.equal(blocked.time, 2);
  assert.equal(blocked.active, 0);
  blocked.continue();
  assert.equal(blocked.active, null);
  assert.equal(blocked.playing, false);

  // A same-position seek is navigation too.
  const same = make([pause(2)]);
  same.play();
  same.tick(5);
  assert.equal(same.active, 0);
  same.seek(2);
  same.continue();
  assert.equal(same.playing, false);

  // Play while the panel is open follows the same rule.
  const replayed = make([pause(2)]);
  replayed.play();
  replayed.tick(5);
  replayed.seek(2);
  replayed.play();
  assert.equal(replayed.active, null);
  assert.equal(replayed.playing, false);
});

test('responses: mismatch blocks selfPaced, retry keeps attempts, match resolves', () => {
  const engine = make([response(2)]);
  engine.play();
  engine.tick(5);
  engine.submit(0);

  let snapshot = engine.checkpoints[0];
  assert.equal(snapshot.response, 0);
  assert.equal(snapshot.correct, false);
  assert.equal(snapshot.attempts, 1);
  assert.equal(engine.canContinue, false);

  engine.retry();
  snapshot = engine.checkpoints[0];
  assert.equal(snapshot.response, null);
  assert.equal(snapshot.correct, null);
  assert.equal(snapshot.attempts, 1);
  assert.equal(engine.time, 2);
  assert.equal(engine.playing, false);

  engine.submit(1);
  snapshot = engine.checkpoints[0];
  assert.equal(snapshot.response, 1);
  assert.equal(snapshot.correct, true);
  assert.equal(snapshot.attempts, 2);
  assert.equal(snapshot.status, 'resolved');
  assert.equal(engine.canContinue, true);

  engine.continue();
  assert.equal(engine.active, null);
  assert.equal(engine.checkpoints[0].status, 'complete');
  // The panel was reached through retry, so Continue does not resume.
  assert.equal(engine.playing, false);

  engine.play();
  assert.equal(engine.playing, true);
});

test('invalid submissions are ignored', () => {
  const engine = make([response(2)]);
  engine.play();
  engine.tick(5);
  for (const value of [-1, 3, 1.5, '1', NaN]) engine.submit(value);
  assert.equal(engine.checkpoints[0].attempts, 0);
  assert.equal(engine.checkpoints[0].response, null);
});

test('presenter reveal resolves without fabricating a response', () => {
  const engine = make([response(2)], { pacing: 'presenterLed' });
  engine.play();
  engine.tick(5);
  assert.equal(engine.canContinue, true);

  engine.reveal();
  let snapshot = engine.checkpoints[0];
  assert.equal(snapshot.status, 'resolved');
  assert.equal(snapshot.revealed, true);
  assert.equal(snapshot.response, null);
  assert.equal(snapshot.correct, null);
  assert.equal(snapshot.attempts, 0);

  engine.continue();
  assert.equal(engine.active, null);
  assert.equal(engine.checkpoints[0].status, 'complete');
  assert.equal(engine.checkpoints[0].revealed, true);
  assert.equal(engine.playing, true);

  const selfPaced = make([response(2)]);
  selfPaced.play();
  selfPaced.tick(5);
  selfPaced.reveal();
  assert.equal(selfPaced.checkpoints[0].status, 'open');
  assert.equal(selfPaced.checkpoints[0].revealed, false);
  assert.equal(selfPaced.canContinue, false);
});

test('reveal keeps a real wrong response and attempt count', () => {
  const engine = make([response(2)], { pacing: 'presenterLed' });
  engine.play();
  engine.tick(5);
  engine.submit(0);
  engine.reveal();
  const snapshot = engine.checkpoints[0];
  assert.equal(snapshot.status, 'resolved');
  assert.equal(snapshot.revealed, true);
  assert.equal(snapshot.response, 0);
  assert.equal(snapshot.correct, false);
  assert.equal(snapshot.attempts, 1);
});

test('interaction resolves through complete()', () => {
  const engine = make([interaction(2)]);
  engine.play();
  engine.tick(5);
  assert.equal(engine.active, 0);
  assert.equal(engine.canContinue, false);

  engine.complete();
  assert.equal(engine.canContinue, true);
  engine.continue();
  assert.equal(engine.playing, true);
  assert.equal(engine.checkpoints[0].status, 'complete');

  const optional = make([interaction(2, { required: false })]);
  optional.play();
  optional.tick(5);
  assert.equal(optional.canContinue, true);

  const idle = make([interaction(2)]);
  idle.complete(); // no open checkpoint
  assert.equal(idle.active, null);
});

test('pacing switches pause in place and preserve responses', () => {
  const engine = make([response(2)]);
  engine.play();
  engine.tick(5);
  engine.submit(0);

  engine.setPacing('presenterLed');
  assert.equal(engine.playing, false);
  assert.equal(engine.pacing, 'presenterLed');
  assert.equal(engine.active, 0);
  assert.equal(engine.canContinue, true);
  assert.equal(engine.checkpoints[0].response, 0);

  engine.setPacing('selfPaced');
  assert.equal(engine.pacing, 'selfPaced');
  assert.equal(engine.canContinue, false);

  engine.setPacing('bogus');
  assert.equal(engine.pacing, 'selfPaced');

  engine.setPacing('presenterLed');
  engine.reveal();
  assert.equal(engine.checkpoints[0].status, 'resolved');
  assert.equal(engine.checkpoints[0].revealed, true);
  // The reveal is engine state, not a panel-local effect: it survives pacing.
  engine.setPacing('selfPaced');
  assert.equal(engine.checkpoints[0].revealed, true);
  assert.equal(engine.checkpoints[0].response, 0);
  assert.equal(engine.canContinue, true);
});

test('pause checkpoints can always be acknowledged', () => {
  for (const pacing of ['selfPaced', 'presenterLed']) {
    const engine = make([pause(2)], { pacing });
    engine.play();
    engine.tick(5);
    assert.equal(engine.active, 0);
    assert.equal(engine.canContinue, true);
    engine.continue();
    assert.equal(engine.active, null);
    assert.equal(engine.playing, true);
  }
});

test('optional checkpoints can be skipped and stay skipped', () => {
  const engine = make([response(2, { required: false })]);
  engine.play();
  engine.tick(5);
  assert.equal(engine.active, 0);
  assert.equal(engine.canContinue, true);
  engine.submit(0); // a mismatch does not block an optional checkpoint
  assert.equal(engine.canContinue, true);
  engine.continue();
  assert.equal(engine.checkpoints[0].status, 'skipped');
  assert.equal(engine.playing, true);

  engine.replay();
  engine.tick(100);
  assert.equal(engine.active, null);
  assert.equal(engine.time, DURATION);

  // Acknowledging an optional pause is a completion, not a skip.
  const pauseEngine = make([pause(2, { required: false })]);
  pauseEngine.play();
  pauseEngine.tick(5);
  pauseEngine.continue();
  assert.equal(pauseEngine.checkpoints[0].status, 'complete');
});

test('the checkpoint at the end opens before playback finishes', () => {
  const engine = make([pause(DURATION)]);
  engine.play();
  engine.tick(100);
  assert.equal(engine.time, DURATION);
  assert.equal(engine.active, 0);
  assert.equal(engine.playing, false);

  engine.continue();
  assert.equal(engine.active, null);
  assert.equal(engine.playing, false);

  engine.play();
  assert.equal(engine.time, 0);
  assert.equal(engine.playing, true);
});

test('replay preserves completed checkpoints and play at the end restarts', () => {
  const engine = make([pause(2), pause(4)]);
  engine.play();
  engine.tick(5);
  engine.continue();
  engine.tick(5);
  engine.continue();
  engine.tick(100);
  assert.equal(engine.time, DURATION);
  assert.equal(engine.playing, false);

  engine.replay();
  assert.equal(engine.time, 0);
  assert.equal(engine.playing, true);
  assert.deepEqual(
    engine.checkpoints.map((checkpoint) => checkpoint.status),
    ['complete', 'complete'],
  );
  engine.tick(100);
  assert.equal(engine.active, null);
  assert.equal(engine.time, DURATION);

  engine.play();
  assert.equal(engine.time, 0);
  assert.equal(engine.playing, true);
  engine.tick(5);
  assert.equal(engine.time, 5);
});

test('reset closes the panel, clears progress and pauses at zero', () => {
  const engine = make([response(2)]);
  engine.setPacing('presenterLed');
  engine.play();
  engine.tick(5);
  engine.submit(0);
  engine.reveal();
  assert.equal(engine.checkpoints[0].revealed, true);

  engine.reset();
  assert.equal(engine.time, 0);
  assert.equal(engine.active, null);
  assert.equal(engine.playing, false);
  assert.equal(engine.checkpoints[0].status, 'pending');
  assert.equal(engine.checkpoints[0].response, null);
  assert.equal(engine.checkpoints[0].correct, null);
  assert.equal(engine.checkpoints[0].attempts, 0);
  assert.equal(engine.checkpoints[0].revealed, false);
  // Pacing is a host setting, not progress.
  assert.equal(engine.pacing, 'presenterLed');

  engine.setPacing('selfPaced');
  engine.play();
  engine.tick(5);
  assert.equal(engine.active, 0);
});

test('the classic script publishes window.StudioGuided', () => {
  const source = readFileSync(
    new URL('../template/studio/player/guided.js', import.meta.url),
    'utf8',
  );
  const classicWindow: { document: Record<string, never>; StudioGuided?: GuidedModule } = {
    document: {},
  };
  vm.runInContext(source, vm.createContext({ window: classicWindow }));
  const published = classicWindow.StudioGuided;
  assert.ok(published);
  assert.equal(typeof published.create, 'function');
  const engine: unknown = published.create({ checkpoints: [pause(1)] }, DURATION);
  assert.ok(isGuidedEngine(engine));
  engine.play();
  engine.tick(5);
  assert.equal(engine.active, 0);
});

test('tick only advances while playing, forward, and within the duration', () => {
  const engine = make();
  engine.tick(5);
  assert.equal(engine.time, 0);

  engine.play();
  engine.tick(5);
  assert.equal(engine.time, 5);
  engine.tick(2);
  assert.equal(engine.time, 5);
  engine.pause();
  engine.tick(8);
  assert.equal(engine.time, 5);

  engine.play();
  engine.tick(100);
  assert.equal(engine.time, DURATION);
  assert.equal(engine.playing, false);
});
