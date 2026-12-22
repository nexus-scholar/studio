import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.STUDIO_PLAYWRIGHT || 'playwright');
const build = fileURLToPath(new URL('../build/', import.meta.url));
await mkdir(build, { recursive: true });
const output = await mkdtemp(build + 'guided-');
console.log('Screenshots:', output);
const browser = await chromium.launch({ channel: process.env.STUDIO_BROWSER || 'chrome' });
const url = new URL('../examples/guided.html', import.meta.url).href;

const panelOf = page => page.locator('[data-guided-panel]');
const action = (page, name) => page.locator(`[data-guided-action="${name}"]`);
const option = (page, index) => page.locator(`[data-guided-option="${index}"]`);
const time = page => page.evaluate(() => player.time);
const progress = page => page.evaluate(() => {
  const snapshot = player.checkpoints;
  return Array.isArray(snapshot) ? snapshot : snapshot.checkpoints;
});

async function open(viewport, hasTouch = false) {
  const page = await browser.newPage({ viewport, hasTouch, offline: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  return { page, errors };
}

async function seek(page, seconds) {
  await page.evaluate(value => player.seek(value), seconds);
  assert.equal(await time(page), seconds);
}

async function setPacing(page, value) {
  await page.evaluate(pacing => {
    const host = document.querySelector('#pacing');
    if (!host) throw new Error('#pacing is missing');
    const select = host.matches('select') ? host : host.querySelector('select');
    if (select) {
      select.value = pacing;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const choice = host.querySelector(`[value="${pacing}"], [data-pacing="${pacing}"]`);
    if (!choice) throw new Error(`#pacing has no ${pacing} choice`);
    choice.click();
  }, value);
  assert.equal(await page.evaluate(() => player.pacing), value);
}

const fail = (page, name) => page.screenshot({ path: `${output}/${name}.png` }).catch(() => {});

const apart = (a, b) => !!a && !!b && (
  a.x >= b.x + b.width || b.x >= a.x + a.width ||
  a.y >= b.y + b.height || b.y >= a.y + a.height
);
const assertApart = (a, b, message) => {
  assert(a && b, `${message} (missing box)`);
  assert(apart(a, b), message);
};

async function checkGuidedPath() {
  const { page, errors } = await open({ width: 1280, height: 720 });
  try {
    assert.equal(await page.evaluate(() => player.pacing), 'selfPaced');
    const checkpoints = await progress(page);
    assert.deepEqual(checkpoints.map(({ at, kind }) => [at, kind]), [[2, 'pause'], [4, 'response'], [6, 'interaction']]);
    assert.equal(checkpoints[1].expectedIndex, 1);

    // 2s pause: Continue acknowledges without resuming a seek-opened panel.
    await seek(page, 2);
    await panelOf(page).waitFor();
    assert.equal(await panelOf(page).getAttribute('data-kind'), 'pause');
    await action(page, 'continue').click();
    assert.equal(await panelOf(page).getAttribute('data-open'), 'false');
    assert.equal(await time(page), 2);

    // A forward seek stops at the 4s response; a mismatch retries before matching.
    await page.evaluate(() => player.seek(6));
    assert.equal(await time(page), 4);
    await panelOf(page).waitFor();
    assert.equal(await panelOf(page).getAttribute('data-kind'), 'response');
    assert.equal(await page.locator('[data-guided-option]').count(), 3);
    const expected = (await page.locator('.guided-option-text').nth(1).textContent()).trim();
    await option(page, 0).check();
    await action(page, 'submit').click();
    assert.equal(await page.locator('.guided-feedback').getAttribute('data-tone'), 'incorrect');
    assert.equal(await panelOf(page).getAttribute('data-attempts'), '1');
    assert(await action(page, 'retry').isVisible());
    assert(await action(page, 'continue').isDisabled());
    await action(page, 'retry').click();
    assert.equal(await page.locator('[data-guided-option]:checked').count(), 0);
    await option(page, 1).check();
    await action(page, 'submit').click();
    assert.equal(await page.locator('.guided-feedback').getAttribute('data-tone'), 'correct');
    assert(await action(page, 'continue').isEnabled());
    await action(page, 'continue').click();
    const answered = (await progress(page))[1];
    assert.equal(answered.response, 1);
    assert.equal(answered.correct, true);
    assert.equal(answered.attempts, 2);

    // 6s interaction: arrow keys move the apex, never the timeline.
    await seek(page, 6);
    await panelOf(page).waitFor();
    assert.equal(await panelOf(page).getAttribute('data-kind'), 'interaction');
    const apex = page.locator('#apex');
    const interactionPanel = await panelOf(page).boundingBox();
    assertApart(interactionPanel, await apex.boundingBox(), 'the checkpoint panel overlaps the apex');
    assertApart(interactionPanel, await page.locator('.pacing').boundingBox(), 'the checkpoint panel overlaps the pacing control');
    await apex.focus();
    const before = await apex.boundingBox();
    await page.keyboard.press('ArrowUp');
    assert.notDeepEqual(await apex.boundingBox(), before);
    assert.equal(await time(page), 6);
    for (let i = 0; i < 40 && await action(page, 'continue').isDisabled(); i++) await page.keyboard.press('ArrowUp');
    assert(await action(page, 'continue').isEnabled(), 'apex never reached the interaction target');
    assert.equal(await time(page), 6);
    await action(page, 'continue').click();
    assert.equal(await panelOf(page).getAttribute('data-open'), 'false');

    // Completed checkpoints stay closed when seeking back across them.
    await seek(page, 0);
    await seek(page, 2);
    assert.equal(await panelOf(page).getAttribute('data-open'), 'false');

    // Presenter pacing reveals the answer without inventing a choice.
    await page.evaluate(() => player.reset());
    await seek(page, 2);
    await action(page, 'continue').click();
    await seek(page, 4);
    await panelOf(page).waitFor();
    await setPacing(page, 'presenterLed');
    assert.equal(await panelOf(page).getAttribute('data-pacing'), 'presenterLed');
    assert(await action(page, 'reveal').isVisible());
    await action(page, 'reveal').click();
    assert.equal(await page.locator('[data-guided-option]:checked').count(), 0);
    assert.equal(await page.locator('.guided-feedback').getAttribute('data-tone'), 'answer');
    assert((await page.locator('.guided-feedback').textContent()).includes(expected));
    assert(await action(page, 'reveal').isHidden());
    assert(await page.locator('[data-guided-option]').first().isDisabled());
    const revealed = (await progress(page))[1];
    assert.equal(revealed.revealed, true);
    assert.equal(revealed.response, null);
    assert.equal(revealed.correct, null);
    assert(await action(page, 'continue').isEnabled());

    // The reveal belongs to the engine: a pacing change keeps the answer and
    // never resurrects the reveal button or invents a choice.
    await setPacing(page, 'selfPaced');
    assert(await action(page, 'reveal').isHidden());
    assert.equal(await page.locator('[data-guided-option]:checked').count(), 0);
    assert((await page.locator('.guided-feedback').textContent()).includes(expected));

    assert.deepEqual(errors, []);
    console.log('Passed: guided path, retry, keyboard interaction and presenter reveal');
  } catch (error) {
    await fail(page, 'guided-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkPhone(label, viewport) {
  const { page, errors } = await open(viewport, true);
  try {
    // Reach the 6s interaction through the self-paced path.
    await seek(page, 2);
    await action(page, 'continue').click();
    await seek(page, 4);
    await option(page, 1).check();
    await action(page, 'submit').click();
    await action(page, 'continue').click();
    await seek(page, 6);
    await panelOf(page).waitFor();

    const panel = await panelOf(page).boundingBox();
    const apex = await page.locator('#apex').boundingBox();
    assert(panel && apex, 'panel and apex must be rendered');
    assertApart(panel, apex, 'the checkpoint panel overlaps the apex');
    assertApart(panel, await page.locator('.pacing').boundingBox(), 'the checkpoint panel overlaps the pacing control');
    assert(apex.y >= 0 && apex.y + apex.height <= viewport.height, 'the apex is outside the viewport');

    // Touch drag completes the interaction and never advances time.
    const target = await page.evaluate(() => {
      const svg = document.querySelector('#scene');
      const point = svg.createSVGPoint();
      point.x = 240;
      point.y = 208;
      const client = point.matrixTransform(svg.getScreenCTM());
      return { x: client.x, y: client.y };
    });
    const center = { x: apex.x + apex.width / 2, y: apex.y + apex.height / 2 };
    const session = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x: center.x, y: center.y }]);
    await send('touchMove', [{ x: target.x, y: target.y }]);
    await send('touchEnd', []);
    assert(await action(page, 'continue').isEnabled(), 'touch drag never reached the interaction target');
    assert.equal(await time(page), 6);

    // Destroying from inside the panel removes it and returns focus to the stage.
    await page.locator('.guided-heading').focus();
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('[data-guided-panel]').count(), 0);
    assert.equal(await page.locator('nav').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    assert.deepEqual(errors, []);
    console.log('Passed:', label, 'panel clearance, touch completion and destroy');
  } catch (error) {
    await fail(page, `${label}-failure`);
    throw error;
  } finally {
    await page.close();
  }
}

async function checkStaleInteraction() {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, offline: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.setContent('<!doctype html><main id="stage"></main>');
    await page.addScriptTag({ path: fileURLToPath(new URL('../template/studio/player/guided.js', import.meta.url)) });
    await page.addScriptTag({ path: fileURLToPath(new URL('../template/studio/player/player.js', import.meta.url)) });
    const result = await page.evaluate(() => {
      const done = [];
      const player = Studio.mount(document.querySelector('#stage'), {
        duration: 10,
        draw() {},
        beginInteraction(checkpoint, complete) { done.push(complete); }
      }, { mode: 'animation', guided: { checkpoints: [{ at: 2, kind: 'interaction', prompt: 'Move it' }] } });

      player.seek(2); // first opening
      player.seek(0); // closes it; cleanup runs
      player.seek(2); // second opening of the same index
      done[0]();      // stale completion from the first opening
      const stale = { status: player.checkpoints[0].status, canContinue: player.canContinue };
      done[1]();      // current completion
      const fresh = { status: player.checkpoints[0].status, canContinue: player.canContinue };
      player.destroy();
      return { openings: done.length, stale, fresh };
    });
    assert.equal(result.openings, 2);
    assert.equal(result.stale.status, 'open');
    assert.equal(result.stale.canContinue, false);
    assert.equal(result.fresh.status, 'resolved');
    assert.equal(result.fresh.canContinue, true);
    assert.deepEqual(errors, []);
    console.log('Passed: stale interaction completion is ignored');
  } catch (error) {
    await page.screenshot({ path: `${output}/stale-failure.png` }).catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}

try {
  await checkGuidedPath();
  await checkPhone('portrait', { width: 390, height: 844 });
  await checkPhone('landscape', { width: 844, height: 390 });
  await checkStaleInteraction();
} finally {
  await browser.close();
}
