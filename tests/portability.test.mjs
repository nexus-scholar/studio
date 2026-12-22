// Portability tests: generated workspaces (blank, Arabic mathematics and
// French physics) created outside this repository, relocated under a
// different path, and — when Playwright is available — run through the
// copied local player offline in both modes with minimal synthetic scenes.
//
// Run with: node --test tests/portability.test.mjs
// For browser checks set STUDIO_PLAYWRIGHT to an absolute Playwright module
// path (a package directory or its entry file) and, optionally,
// STUDIO_BROWSER to a Chromium channel name. No path is hardcoded here;
// without Playwright or a browser the browser test is skipped. Set
// STUDIO_REQUIRE_BROWSER=1 (as CI does) to fail instead of skip when the
// browser test cannot run.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const studioMjs = fileURLToPath(new URL('../studio.mjs', import.meta.url));
const repoRoot = path.dirname(studioMjs);

const EXPECTED_FILES = [
  'studio/player/player.css',
  'studio/player/player.js',
  'studio/player/guided.js',
  'studio/player/guided-panel.js',
  'studio/player/guided.css',
  'AGENTS.md',
  'PROJECT.md',
  'README.md',
  'docs/STATE.md',
  '.gitignore',
  '.opencode/agents/lesson-designer.md',
  '.opencode/skills/asset-builder/SKILL.md',
  '.opencode/skills/lesson-publisher/SKILL.md',
  '.opencode/skills/project-setup/SKILL.md',
  '.opencode/skills/story-planner/SKILL.md',
  'studio/version.json',
];

const CASES = [
  {
    id: 'blank',
    name: 'Blank Project',
    args: [],
    expect: {
      title: 'Blank Project',
      language: 'Undecided',
      audience: 'Undecided',
      subject: 'Undecided',
    },
    lang: 'en',
    dir: 'ltr',
    labels: { play: 'Play', pause: 'Pause', reset: 'Reset', fullscreen: 'Fullscreen' },
  },
  {
    id: 'arabic-math',
    name: 'مشروع الرياضيات',
    args: [
      '--title', 'درس الرياضيات — المشتقات',
      '--language', 'العربية',
      '--audience', 'طلاب السنة الأولى ثانوي',
      '--subject', 'الرياضيات',
    ],
    expect: {
      title: 'درس الرياضيات — المشتقات',
      language: 'العربية',
      audience: 'طلاب السنة الأولى ثانوي',
      subject: 'الرياضيات',
    },
    lang: 'ar',
    dir: 'rtl',
    labels: { play: 'تشغيل', pause: 'إيقاف مؤقت', reset: 'إعادة الضبط', fullscreen: 'ملء الشاشة' },
  },
  {
    id: 'french-physics',
    name: 'Projet Physique',
    args: [
      '--title', 'Leçon de physique — le mouvement',
      '--language', 'Français',
      '--audience', 'Élèves débutants',
      '--subject', 'Sciences physiques',
    ],
    expect: {
      title: 'Leçon de physique — le mouvement',
      language: 'Français',
      audience: 'Élèves débutants',
      subject: 'Sciences physiques',
    },
    lang: 'fr',
    dir: 'ltr',
    labels: { play: 'Lire', pause: 'Pause', reset: 'Réinitialiser', fullscreen: 'Plein écran' },
  },
];

function run(args, cwd) {
  try {
    const stdout = execFileSync(process.execPath, [studioMjs, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout: stdout ?? '', stderr: '' };
  } catch (err) {
    return {
      status: typeof err.status === 'number' ? err.status : 1,
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? err.message ?? ''),
    };
  }
}

function combined(result) {
  return `${result.stdout}\n${result.stderr}`;
}

function isSameOrInside(root, candidate) {
  let r = path.resolve(root);
  let c = path.resolve(candidate);
  if (process.platform === 'win32') {
    r = r.toLowerCase();
    c = c.toLowerCase();
  }
  return c === r || c.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
}

function assertOutsideRepo(target) {
  assert.ok(
    !isSameOrInside(repoRoot, target),
    `generated project must be outside the Studio repository: ${target}`,
  );
}

function readRel(root, rel) {
  return fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8');
}

function assertDoctorOk(projectDir, cwd) {
  const result = run(['doctor', projectDir], cwd ?? projectDir);
  assert.equal(result.status, 0, `doctor failed for ${projectDir}:\n${combined(result)}`);
}

// Create a workspace in a temp folder outside the repo, verify it, then
// rename it under a different parent/name and verify it again.
function generateAndRelocate(t, def) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `studio-portability-${def.id}-`));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const originParent = path.join(root, 'origin');
  fs.mkdirSync(originParent);
  assertOutsideRepo(originParent);

  const created = run(['create', def.name, '--parent', originParent, ...def.args], root);
  assert.equal(created.status, 0, `create ${def.id} failed:\n${combined(created)}`);

  const original = path.join(originParent, def.name);
  assert.ok(fs.statSync(original).isDirectory(), `expected generated folder: ${original}`);
  assertDoctorOk(original, root);

  const relocatedParent = path.join(root, 'relocated elsewhere', def.id);
  fs.mkdirSync(relocatedParent, { recursive: true });
  const relocated = path.join(relocatedParent, `${def.name} — moved`);
  fs.renameSync(original, relocated);
  assert.equal(fs.existsSync(original), false, 'original location must be gone after relocation');
  assertOutsideRepo(relocated);

  for (const rel of EXPECTED_FILES) {
    assert.ok(
      fs.statSync(path.join(relocated, ...rel.split('/'))).isFile(),
      `${def.id}: missing relocated file ${rel}`,
    );
  }

  const projectMd = readRel(relocated, 'PROJECT.md');
  for (const value of Object.values(def.expect)) {
    assert.ok(projectMd.includes(value), `${def.id}: PROJECT.md must contain ${JSON.stringify(value)}`);
  }
  assert.doesNotMatch(projectMd, /\{\{(title|language|audience|subject)\}\}/, `${def.id}: unresolved placeholder`);

  // Nothing copied may embed the creating (origin) location or this repo,
  // and the copied player must be byte-identical to the template player.
  for (const rel of EXPECTED_FILES) {
    const content = readRel(relocated, rel);
    for (const forbidden of [originParent, original, repoRoot]) {
      assert.ok(!content.includes(forbidden), `${def.id}: ${rel} must not embed ${forbidden}`);
    }
    assert.doesNotMatch(content, /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/, `${def.id}: ${rel} has an absolute Windows path`);
    assert.doesNotMatch(content, /https?:\/\//i, `${def.id}: ${rel} references a remote URL`);
  }
  for (const rel of EXPECTED_FILES.filter((file) => file.startsWith('studio/player/'))) {
    const template = fs.readFileSync(path.join(repoRoot, 'template', ...rel.split('/')));
    const copied = fs.readFileSync(path.join(relocated, ...rel.split('/')));
    assert.ok(template.equals(copied), `${def.id}: relocated ${rel} must match the template copy`);
  }

  assertDoctorOk(relocated, root);
  assertDoctorOk(relocated, relocated);
  return { root, relocated };
}

for (const def of CASES) {
  test(`${def.id}: generated project relocates and stays valid`, (t) => {
    generateAndRelocate(t, def);
  });
}

// ------------------------------------------------------------------ player

async function loadPlaywright() {
  const spec = process.env.STUDIO_PLAYWRIGHT?.trim();
  const requireFn = createRequire(import.meta.url);
  const attempts = [];
  if (spec) {
    attempts.push(() => requireFn(spec));
    attempts.push(async () => {
      const mod = await import(path.isAbsolute(spec) ? pathToFileURL(spec).href : spec);
      return mod.default ?? mod;
    });
    if (path.isAbsolute(spec)) {
      attempts.push(async () => {
        const mod = await import(pathToFileURL(path.join(spec, 'index.mjs')).href);
        return mod.default ?? mod;
      });
    }
  } else {
    attempts.push(() => requireFn('playwright'));
    attempts.push(async () => {
      const mod = await import('playwright');
      return mod.default ?? mod;
    });
  }
  for (const attempt of attempts) {
    try {
      const mod = await attempt();
      if (mod?.chromium) return mod;
    } catch {
      // Try the next resolution strategy.
    }
  }
  return null;
}

async function launchChromium(chromium) {
  if (process.env.STUDIO_BROWSER) return chromium.launch({ channel: process.env.STUDIO_BROWSER });
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch (first) {
    try {
      return await chromium.launch();
    } catch {
      throw first;
    }
  }
}

function animationHtml(def) {
  return `<!doctype html>
<html lang="${def.lang}" dir="${def.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Synthetic animation</title>
<link rel="stylesheet" href="studio/player/player.css">
<link rel="stylesheet" href="studio/player/guided.css">
<style>html,body{margin:0;height:100%}#stage{position:fixed;inset:0}canvas{display:block;width:100%;height:100%}#t{position:absolute;inset-block-start:8px;inset-inline-start:8px;font:14px system-ui}</style>
</head>
<body>
<main id="stage"><canvas></canvas><output id="t">0</output></main>
<script src="studio/player/guided.js"></script>
<script src="studio/player/guided-panel.js"></script>
<script src="studio/player/player.js"></script>
<script>
window.__draws = [];
window.player = Studio.mount(document.querySelector('#stage'), {
  duration: 4,
  resize(w, h) { const c = document.querySelector('canvas'); c.width = w; c.height = h; },
  draw(seconds, state) {
    window.__draws.push([seconds, !!state.reducedMotion]);
    const c = document.querySelector('canvas'), ctx = c.getContext('2d');
    document.querySelector('#t').textContent = String(seconds);
    ctx.fillStyle = 'hsl(' + (seconds * 60) + ',70%,55%)';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000'; ctx.fillRect(seconds * 20, 10, 30, 30);
  }
}, { mode: 'animation', labels: ${JSON.stringify(def.labels)} });
</script>
</body>
</html>
`;
}

function interactiveHtml(def) {
  return `<!doctype html>
<html lang="${def.lang}" dir="${def.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Synthetic interactive</title>
<link rel="stylesheet" href="studio/player/player.css">
<link rel="stylesheet" href="studio/player/guided.css">
<style>html,body{margin:0;height:100%}#stage{position:relative;width:100vw;height:100dvh}#point{position:absolute;inset-inline-start:16px;top:16px;width:52px;height:52px;border-radius:50%}</style>
</head>
<body>
<main id="stage"><button id="point" type="button">+</button></main>
<script src="studio/player/guided.js"></script>
<script src="studio/player/guided-panel.js"></script>
<script src="studio/player/player.js"></script>
<script>
window.__scene = { pos: 0, resets: 0 };
const point = document.querySelector('#point');
function render() { point.style.transform = 'translateX(' + window.__scene.pos + 'px)'; }
point.addEventListener('click', () => { window.__scene.pos += 24; render(); });
window.player = Studio.mount(document.querySelector('#stage'), {
  reset() { window.__scene.resets += 1; window.__scene.pos = 0; render(); }
}, { mode: 'interactive', labels: ${JSON.stringify(def.labels)} });
</script>
</body>
</html>
`;
}

const PLAYER_SCRIPTS = [
  'studio/player/guided.js',
  'studio/player/guided-panel.js',
  'studio/player/player.js',
];
const PLAYER_STYLES = ['studio/player/player.css', 'studio/player/guided.css'];

function assertSyntheticLocal(relocated, file) {
  const html = fs.readFileSync(path.join(relocated, file), 'utf8');
  assert.doesNotMatch(html, /https?:\/\//i, `${file} must not reference a remote URL`);
  for (const rel of PLAYER_SCRIPTS) {
    assert.ok(html.includes(rel), `${file} must load the local script ${rel}`);
  }
  for (const rel of PLAYER_STYLES) {
    assert.ok(html.includes(rel), `${file} must load the local stylesheet ${rel}`);
  }
}

async function checkAnimation(browser, relocated, def) {
  const file = 'scene-animation.html';
  assertSyntheticLocal(relocated, file);
  const context = await browser.newContext({ offline: true, viewport: { width: 800, height: 450 } });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => requests.push(request.url()));
  try {
    await page.goto(pathToFileURL(path.join(relocated, file)).href);
    await page.waitForFunction(() => window.player && window.Studio && window.StudioGuided && window.StudioGuidedPanel);
    const nav = page.locator('nav[data-mode="animation"]');
    assert.ok(await nav.isVisible(), `${def.id} animation: controls must be visible`);
    for (const action of ['play', 'seek', 'motion', 'reset', 'fullscreen']) {
      assert.equal(await page.locator(`[data-action="${action}"]`).count(), 1, `${def.id} animation: ${action} control`);
    }
    assert.equal(
      await page.locator('[data-action="play"]').getAttribute('aria-label'),
      def.labels.play,
      `${def.id} animation: localised play label`,
    );
    const sought = await page.evaluate(() => {
      const before = document.querySelector('canvas').toDataURL();
      player.seek(2);
      return {
        time: player.time,
        draws: window.__draws.map((d) => d[0]),
        changed: before !== document.querySelector('canvas').toDataURL(),
        text: document.querySelector('#t').textContent,
      };
    });
    assert.equal(sought.time, 2);
    assert.ok(sought.draws.includes(2), `${def.id} animation: seek must draw at t=2`);
    assert.ok(sought.changed, `${def.id} animation: frame must change on seek`);
    assert.equal(sought.text, '2');

    await page.locator('[data-action="reset"]').click();
    assert.equal(await page.evaluate(() => player.time), 0, `${def.id} animation: reset button`);
    await page.locator('[data-action="play"]').click();
    await page.waitForFunction(() => window.player.playing);
    assert.equal(await page.evaluate(() => player.playing), true, `${def.id} animation: play button`);
    await page.evaluate(() => player.pause());
    assert.equal(await page.evaluate(() => player.playing), false, `${def.id} animation: pause`);

    assert.deepEqual(errors, [], `${def.id} animation: page errors`);
    assert.ok(requests.length > 0, `${def.id} animation: local requests expected`);
    assert.ok(requests.every((url) => url.startsWith('file:')), `${def.id} animation: only file requests in offline context: ${requests.join(', ')}`);
  } finally {
    await context.close();
  }
}

async function checkInteractive(browser, relocated, def) {
  const file = 'scene-interactive.html';
  assertSyntheticLocal(relocated, file);
  const context = await browser.newContext({ offline: true, viewport: { width: 800, height: 450 } });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => requests.push(request.url()));
  try {
    await page.goto(pathToFileURL(path.join(relocated, file)).href);
    await page.waitForFunction(() => window.player && window.Studio && window.StudioGuided && window.StudioGuidedPanel);
    const nav = page.locator('nav[data-mode="interactive"]');
    assert.ok(await nav.isVisible(), `${def.id} interactive: controls must be visible`);
    for (const action of ['reset', 'fullscreen']) {
      assert.equal(await page.locator(`[data-action="${action}"]`).count(), 1, `${def.id} interactive: ${action} control`);
    }
    for (const action of ['play', 'seek', 'motion']) {
      assert.equal(await page.locator(`[data-action="${action}"]`).count(), 0, `${def.id} interactive: no ${action} control`);
    }
    assert.equal(
      await page.locator('[data-action="reset"]').getAttribute('aria-label'),
      def.labels.reset,
      `${def.id} interactive: localised reset label`,
    );

    const point = page.locator('#point');
    const home = await point.boundingBox();
    await point.click();
    const moved = await point.boundingBox();
    assert.ok(moved.x > home.x + 10, `${def.id} interactive: scene element must move on click`);
    assert.ok(await page.evaluate(() => window.__scene.pos > 0), `${def.id} interactive: scene state moved`);

    await page.locator('[data-action="reset"]').click();
    const restored = await point.boundingBox();
    assert.equal(restored.x, home.x, `${def.id} interactive: reset restores scene position`);
    assert.equal(restored.y, home.y, `${def.id} interactive: reset restores scene vertical position`);
    const scene = await page.evaluate(() => window.__scene);
    assert.ok(scene.resets >= 1 && scene.pos === 0, `${def.id} interactive: reset hook ran`);

    assert.deepEqual(errors, [], `${def.id} interactive: page errors`);
    assert.ok(requests.length > 0, `${def.id} interactive: local requests expected`);
    assert.ok(requests.every((url) => url.startsWith('file:')), `${def.id} interactive: only file requests in offline context: ${requests.join(', ')}`);
  } finally {
    await context.close();
  }
}

test('relocated player works offline in animation and interactive modes', async (t) => {
  const requireBrowser = /^(1|true)$/i.test(process.env.STUDIO_REQUIRE_BROWSER ?? '');
  const unavailable = (reason) => {
    if (requireBrowser) assert.fail(reason);
    t.skip(reason);
  };
  const playwright = await loadPlaywright();
  if (!playwright?.chromium) {
    unavailable('Playwright unavailable: set STUDIO_PLAYWRIGHT to an absolute Playwright module path');
    return;
  }
  let browser;
  try {
    browser = await launchChromium(playwright.chromium);
  } catch (error) {
    unavailable(`No Chromium/Chrome available for Playwright: ${String(error?.message ?? error).split('\n')[0]}`);
    return;
  }
  try {
    for (const def of CASES) {
      const { relocated } = generateAndRelocate(t, def);
      fs.writeFileSync(path.join(relocated, 'scene-animation.html'), animationHtml(def), 'utf8');
      fs.writeFileSync(path.join(relocated, 'scene-interactive.html'), interactiveHtml(def), 'utf8');
      await checkAnimation(browser, relocated, def);
      await checkInteractive(browser, relocated, def);
    }
  } finally {
    await browser.close().catch(() => {});
  }
});
