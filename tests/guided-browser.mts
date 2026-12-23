// Guided-experience browser checks: panel behaviour, retry, presenter reveal,
// phone clearance, touch completion and stale interaction completions.
// Run with: node tests/guided-browser.mts (after installing Playwright or
// setting STUDIO_PLAYWRIGHT).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import {
  bestEffortScreenshot,
  box,
  launchChromium,
  loadPlaywright,
  openPage,
  screenshotDir,
  screenshotTo,
  touchDrag,
  type Box,
} from './browser-harness.mts';

const playwright = await loadPlaywright();
if (!playwright) {
  throw new Error(
    'Playwright is unavailable: install it or set STUDIO_PLAYWRIGHT',
  );
}
const output = await screenshotDir('guided');
console.log('Screenshots:', output);
const browser = await launchChromium(playwright.chromium);
const url = new URL('../examples/guided.html', import.meta.url).href;

const panelOf = (page: Page) => page.locator('[data-guided-panel]');
const action = (page: Page, name: string) =>
  page.locator(`[data-guided-action="${name}"]`);
const option = (page: Page, index: number) =>
  page.locator(`[data-guided-option="${index}"]`);
const time = (page: Page): Promise<number> => page.evaluate(() => player.time);
const progress = (page: Page) =>
  page.evaluate(() => {
    const snapshot = player.checkpoints;
    return Array.isArray(snapshot) ? snapshot : snapshot.checkpoints;
  });

async function open(
  viewport: { width: number; height: number },
  hasTouch = false,
) {
  const opened = await openPage(browser, { viewport, hasTouch });
  await opened.page.goto(url);
  return opened;
}

async function seek(page: Page, seconds: number): Promise<void> {
  await page.evaluate((value) => player.seek(value), seconds);
  assert.equal(await time(page), seconds);
}

async function setPacing(
  page: Page,
  value: 'selfPaced' | 'presenterLed',
): Promise<void> {
  await page.evaluate((pacing) => {
    const host = document.querySelector('#pacing');
    if (!host) throw new Error('#pacing is missing');
    const field = host.matches('select') ? host : host.querySelector('select');
    if (field instanceof HTMLSelectElement) {
      field.value = pacing;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const choice = host.querySelector(`[value="${pacing}"], [data-pacing="${pacing}"]`);
    if (!(choice instanceof HTMLElement)) throw new Error(`#pacing has no ${pacing} choice`);
    choice.click();
  }, value);
  assert.equal(await page.evaluate(() => player.pacing), value);
}

function apart(a: Box | null, b: Box | null): boolean {
  return (
    !!a &&
    !!b &&
    (a.x >= b.x + b.width ||
      b.x >= a.x + a.width ||
      a.y >= b.y + b.height ||
      b.y >= a.y + a.height)
  );
}

function assertApart(a: Box | null, b: Box | null, message: string): void {
  assert(a && b, `${message} (missing box)`);
  assert(apart(a, b), message);
}

async function feedbackText(page: Page): Promise<string> {
  return (await page.locator('.guided-feedback').textContent()) ?? '';
}

async function checkGuidedPath(): Promise<void> {
  const { page, errors } = await open({ width: 1280, height: 720 });
  try {
    assert.equal(await page.evaluate(() => player.pacing), 'selfPaced');
    const checkpoints = await progress(page);
    assert.deepEqual(
      checkpoints.map(({ at, kind }) => [at, kind]),
      [[2, 'pause'], [4, 'response'], [6, 'interaction']],
    );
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
    const expectedText = await page.locator('.guided-option-text').nth(1).textContent();
    assert.ok(expectedText);
    const expected = expectedText.trim();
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
    const interactionPanel = await box(panelOf(page));
    assertApart(interactionPanel, await box(apex), 'the checkpoint panel overlaps the apex');
    assertApart(
      interactionPanel,
      await box(page.locator('.pacing')),
      'the checkpoint panel overlaps the pacing control',
    );
    await apex.focus();
    const before = await box(apex);
    await page.keyboard.press('ArrowUp');
    assert.notDeepEqual(await box(apex), before);
    assert.equal(await time(page), 6);
    for (
      let index = 0;
      index < 40 && (await action(page, 'continue').isDisabled());
      index += 1
    ) {
      await page.keyboard.press('ArrowUp');
    }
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
    assert((await feedbackText(page)).includes(expected));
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
    assert((await feedbackText(page)).includes(expected));

    assert.deepEqual(errors, []);
    console.log('Passed: guided path, retry, keyboard interaction and presenter reveal');
  } catch (error) {
    await bestEffortScreenshot(page, output, 'guided-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkPhone(
  label: string,
  viewport: { width: number; height: number },
): Promise<void> {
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

    const panel = await box(panelOf(page));
    const apex = await box(page.locator('#apex'));
    assertApart(panel, apex, 'the checkpoint panel overlaps the apex');
    assertApart(
      panel,
      await box(page.locator('.pacing')),
      'the checkpoint panel overlaps the pacing control',
    );
    assert(
      apex.y >= 0 && apex.y + apex.height <= viewport.height,
      'the apex is outside the viewport',
    );

    // Touch drag completes the interaction and never advances time.
    const target = await page.evaluate(() => {
      const svg = document.querySelector('#scene');
      if (!(svg instanceof SVGSVGElement)) throw new Error('#scene must be an SVG');
      const point = svg.createSVGPoint();
      point.x = 240;
      point.y = 208;
      const matrix = svg.getScreenCTM();
      if (!matrix) throw new Error('#scene has no screen CTM');
      const client = point.matrixTransform(matrix);
      return { x: client.x, y: client.y };
    });
    const center = { x: apex.x + apex.width / 2, y: apex.y + apex.height / 2 };
    await touchDrag(page, center, target);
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
    await bestEffortScreenshot(page, output, `${label}-failure`);
    throw error;
  } finally {
    await page.close();
  }
}

async function checkStaleInteraction(): Promise<void> {
  const { page, errors } = await openPage(browser, {
    viewport: { width: 800, height: 600 },
  });
  try {
    await page.setContent('<!doctype html><main id="stage"></main>');
    await page.addScriptTag({
      path: fileURLToPath(
        new URL('../template/studio/player/guided.js', import.meta.url),
      ),
    });
    await page.addScriptTag({
      path: fileURLToPath(
        new URL('../template/studio/player/player.js', import.meta.url),
      ),
    });
    const result = await page.evaluate(() => {
      const done: Array<() => void> = [];
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      const player = Studio.mount(
        stage,
        {
          duration: 10,
          draw() {},
          beginInteraction(_checkpoint, complete) {
            done.push(complete);
          },
        },
        {
          mode: 'animation',
          guided: {
            checkpoints: [{ at: 2, kind: 'interaction', prompt: 'Move it' }],
          },
        },
      );

      const snapshots = () => {
        const value = player.checkpoints;
        return Array.isArray(value) ? value : value.checkpoints;
      };

      player.seek(2); // first opening
      player.seek(0); // closes it; cleanup runs
      player.seek(2); // second opening of the same index
      done[0](); // stale completion from the first opening
      const stale = {
        status: snapshots()[0].status,
        canContinue: player.canContinue,
      };
      done[1](); // current completion
      const fresh = {
        status: snapshots()[0].status,
        canContinue: player.canContinue,
      };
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
    await bestEffortScreenshot(page, output, 'stale-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkInvalidGuidedRemount(): Promise<void> {
  const { page, errors } = await open({ width: 1280, height: 720 });
  try {
    await seek(page, 2);
    await panelOf(page).waitFor();
    const message = await page.evaluate(() => {
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      try {
        Studio.mount(
          stage,
          { duration: 10, draw() {} },
          { mode: 'animation', guided: { checkpoints: 'bad' as unknown as unknown[] } },
        );
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    });
    assert.match(message ?? '', /checkpoints/i);
    // Previous player is still operational.
    assert.equal(await page.locator('nav').count(), 1);
    assert.equal(await panelOf(page).getAttribute('data-open'), 'true');
    assert.equal(await time(page), 2);
    await action(page, 'continue').click();
    assert.equal(await panelOf(page).getAttribute('data-open'), 'false');

    assert.deepEqual(errors, []);
    console.log('Passed: invalid guided remount leaves previous player operational');
  } catch (error) {
    await bestEffortScreenshot(page, output, 'invalid-remount-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkIframePanel(): Promise<void> {
  const { page, errors } = await open({ width: 1280, height: 720 });
  try {
    await page.evaluate(() => {
      const iframe = document.createElement('iframe');
      iframe.id = 'child';
      iframe.style.cssText =
        'position:fixed;left:0;top:0;width:800px;height:600px;border:0;z-index:1000;background:#fff;';
      document.body.appendChild(iframe);
      const child = iframe.contentDocument;
      if (!child) throw new Error('no iframe document');
      child.body.innerHTML = '<main id="iframe-stage" style="width:800px;height:600px"></main>';
      const stage = child.getElementById('iframe-stage');
      if (!stage) throw new Error('missing iframe stage');
      const player = Studio.mount(
        stage,
        {
          duration: 10,
          draw() {},
          beginInteraction() {},
        },
        {
          mode: 'animation',
          guided: {
            checkpoints: [
              { at: 2, kind: 'pause', prompt: 'Pause here' },
              {
                at: 4,
                kind: 'response',
                prompt: 'Pick one',
                options: ['A', 'B'],
                expectedIndex: 1,
              },
            ],
          },
        },
      );
      window.iframePlayer = player;
    });

    // Panel action (click) works across iframe realms.
    await page.evaluate(() => window.iframePlayer.seek(2));
    const frame = page.frameLocator('#child');
    const panel = frame.locator('[data-guided-panel]');
    await panel.waitFor();
    await frame.locator('[data-guided-action="continue"]').click();
    assert.equal(await page.evaluate(() => window.iframePlayer.time), 2);
    assert.equal(await panel.getAttribute('data-open'), 'false');

    // Seek to response checkpoint, select and submit (panel action).
    await page.evaluate(() => window.iframePlayer.seek(4));
    await panel.waitFor();
    await frame.locator('[data-guided-option="1"]').check();
    await frame.locator('[data-guided-action="submit"]').click();
    assert.equal(await panel.getAttribute('data-open'), 'true');
    assert.equal(await frame.locator('.guided-feedback').getAttribute('data-tone'), 'correct');

    // Focus: after continue, focus should return to the iframe stage.
    await frame.locator('[data-guided-action="continue"]').click();
    const focusedId = await page.evaluate(() => {
      const iframe = document.getElementById('child');
      if (!(iframe instanceof HTMLIFrameElement)) return null;
      return iframe.contentDocument?.activeElement?.id ?? null;
    });
    assert.equal(focusedId, 'iframe-stage');

    // Keyboard works across iframe realms (focus is on iframe stage).
    await page.keyboard.press('Home');
    assert.equal(await page.evaluate(() => window.iframePlayer.time), 0);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => window.iframePlayer.time), 5);

    assert.deepEqual(errors, []);
    console.log('Passed: iframe keyboard, panel action and focus');
  } catch (error) {
    await bestEffortScreenshot(page, output, 'iframe-panel-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkTemplateGuided(
  width: number,
  height: number,
  touch: boolean,
): Promise<void> {
  const source = new URL('../template/studio/examples/guided.html', import.meta.url);
  const { page, errors } = await openPage(browser, {
    viewport: { width, height },
    hasTouch: touch,
  });
  const transport = (name: string) => page.locator(`[data-action="${name}"]`);
  try {
    await page.goto(source.href);
    assert.equal(await page.evaluate(() => typeof player), 'object');
    const stage = await box(page.locator('#stage'));
    assert(stage.width > 0 && stage.height > 0);
    assert(stage.y + stage.height <= height, `Starter extends below ${height}px`);
    await transport('reset').waitFor({ state: 'visible' });
    await screenshotTo(page, output, `template-guided-${width}-start`);

    const play = transport('play');
    await play.click();
    assert.equal(await page.evaluate(() => player.playing), true);
    await play.click();
    assert.equal(await page.evaluate(() => player.playing), false);
    await page.evaluate(() => player.seek(7));
    assert.equal(await time(page), 4);
    await option(page, 0).check();
    await action(page, 'submit').click();
    assert(await action(page, 'continue').isDisabled());
    await action(page, 'retry').click();
    await option(page, 1).check();
    await action(page, 'submit').click();
    await action(page, 'continue').click();
    await transport('reset').click();
    assert.equal(await page.evaluate(() => player.time), 0);
    assert.deepEqual(errors, []);
    console.log('Passed: template guided', width, height);
  } catch (error) {
    await bestEffortScreenshot(page, output, `template-guided-${width}-failure`);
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
  await checkInvalidGuidedRemount();
  await checkIframePanel();

  for (const [width, height, touch] of [
    [1280, 720, false],
    [390, 844, true],
    [844, 390, true],
  ] as const) {
    await checkTemplateGuided(width, height, touch);
  }
} finally {
  await browser.close();
}
