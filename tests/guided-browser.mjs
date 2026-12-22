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
    assert((await page.locator('.guided-feedback').textContent()).includes(expected));
    const revealed = (await progress(page))[1];
    assert.equal(revealed.response, null);
    assert.equal(revealed.correct, null);
    assert(await action(page, 'continue').isEnabled());

    assert.deepEqual(errors, []);
    console.log('Passed: guided path, retry, keyboard interaction and presenter reveal');
  } catch (error) {
    await fail(page, 'guided-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkNarrowPanel() {
  const { page, errors } = await open({ width: 390, height: 844 }, true);
  try {
    await seek(page, 6);
    await panelOf(page).waitFor();
    const panel = await panelOf(page).boundingBox();
    const apex = await page.locator('#apex').boundingBox();
    assert(panel && apex, 'panel and apex must be rendered');
    const apart = panel.x >= apex.x + apex.width || apex.x >= panel.x + panel.width ||
      panel.y >= apex.y + apex.height || apex.y >= panel.y + panel.height;
    assert(apart, 'the checkpoint panel overlaps the apex');
    assert(apex.y >= 0 && apex.y + apex.height <= 844, 'the apex is outside the viewport');

    // Destroying from inside the panel removes it and returns focus to the stage.
    await page.locator('.guided-heading').focus();
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('[data-guided-panel]').count(), 0);
    assert.equal(await page.locator('nav').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    assert.deepEqual(errors, []);
    console.log('Passed: narrow viewport clearance and destroy');
  } catch (error) {
    await fail(page, 'guided-narrow-failure');
    throw error;
  } finally {
    await page.close();
  }
}

try {
  await checkGuidedPath();
  await checkNarrowPanel();
} finally {
  await browser.close();
}
