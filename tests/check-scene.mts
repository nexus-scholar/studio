import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const starter = 'template/studio/examples/interactive.html';
type Check = { width: number; height: number; step: number; issues: string[] };

function run(status: number, ...args: string[]): string {
  const result = spawnSync(process.execPath, ['scripts/check-scene.mts', ...args], {
    cwd: repo, encoding: 'utf8', timeout: 60_000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, status, `${args.join(' ')}\n${result.stderr}\n${result.stdout}`);
  return result.stdout;
}

function inspect(status: 0 | 1, ...args: string[]): Check[] {
  const { ok, checks }: { ok: boolean; checks: Check[] } = JSON.parse(run(status, ...args));
  assert.equal(ok, status === 0);
  assert.equal(ok, checks.every(c => c.issues.length === 0));
  const steps = 1 + args.filter(a => a === '--click').length;
  assert.equal(checks.length, steps * 3);
  for (let step = 0; step < steps; step++) {
    const sizes = checks.filter(c => c.step === step).map(c => `${c.width}x${c.height}`);
    assert.deepEqual(sizes.sort(), ['1280x720', '390x844', '844x390']);
  }
  return checks;
}

run(2);
for (const flag of ['--bogus', '--require', '--click']) run(2, starter, flag);
inspect(0, starter, '--require', '#status-value', '--require', '#meter-fill',
  '--click', '[data-choice=Build]', '--click', '[data-action=reset]');

const build = path.join(repo, 'build');
fs.mkdirSync(build, { recursive: true });
const dir = fs.mkdtempSync(path.join(build, 'scene checks-'));
try {
  const file = path.join(dir, 'scene.html');
  fs.writeFileSync(file, `<!doctype html>
    <link rel="stylesheet" href="../../template/studio/player/player.css">
    <style>body { margin: 0 } main { position: relative; height: 100vh }</style>
    <main><div><span id="essential">Diagram</span></div><button>Change</button></main>
    <script src="../../template/studio/player/player.js"></script>
    <script>
      document.querySelector('button').onclick = () => {
        const diagram = document.querySelector('#essential');
        if (innerWidth < 500) diagram.hidden = true;
        else if (innerWidth < 1000) diagram.parentElement.style.opacity = '0';
      };
      Studio.mount(document.querySelector('main'), { reset() {} }, { mode: 'interactive' });
    </script>`);
  for (const check of inspect(1, file, '--require', '#essential', '--click', 'main > button')) {
    if (check.step === 1 && check.width < 1000) assert.match(check.issues.join(' '), /essential/);
    else assert.deepEqual(check.issues, []);
  }

  // A loaded global alone does not establish that a scene mounted.
  fs.writeFileSync(file, `<!doctype html><script src="../../template/studio/player/player.js"></script>
    <button data-action="reset">Reset</button>`);
  for (const check of inspect(1, file)) assert.match(check.issues.join(' '), /player|mount|controls/i);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('Passed: offline scene checks, responsive state changes, missing mount and usage errors');
