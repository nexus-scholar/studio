// Browser checks for the shipped player: both modes, three viewports,
// keyboard, touch, focus and destroy behaviour.
// Run with: node tests/player.mts (after installing Playwright or setting
// STUDIO_PLAYWRIGHT).
import assert from 'node:assert/strict';
import type { Locator } from 'playwright-core';
import {
  bestEffortScreenshot,
  box,
  launchChromium,
  loadPlaywright,
  openPage,
  screenshotDir,
  screenshotTo,
  tabTo,
  touchDrag,
} from './browser-harness.mts';

const playwright = await loadPlaywright();
if (!playwright) {
  throw new Error(
    'Playwright is unavailable: install it or set STUDIO_PLAYWRIGHT',
  );
}
const output = await screenshotDir('player');
console.log('Screenshots:', output);
const browser = await launchChromium(playwright.chromium);

async function check(
  mode: 'animation' | 'interactive',
  width: number,
  height: number,
  touch: boolean,
): Promise<void> {
  const { page, errors } = await openPage(browser, {
    viewport: { width, height },
    hasTouch: touch,
  });
  const action = (name: string): Locator => page.locator(`[data-action="${name}"]`);
  const screenshot = (state: string): Promise<Buffer> =>
    screenshotTo(page, output, `${mode}-${width}-${state}`);
  try {
    await page.goto(new URL(`../examples/${mode}.html`, import.meta.url).href);
    assert.deepEqual(await box(page.locator('#stage')), {
      x: 0,
      y: 0,
      width,
      height,
    });
    for (const button of ['reset', 'fullscreen']) {
      assert(await action(button).isVisible());
    }
    await screenshot('start');
    if (mode === 'animation') {
      // Keyboard path: Tab reaches the stage then Play; Enter toggles playback.
      await tabTo(page, '#stage');
      await tabTo(page, '[data-action="play"]');
      assert(await page.evaluate(() => document.activeElement?.matches(':focus-visible') ?? false));
      await page.keyboard.press('Enter');
      assert(await page.evaluate(() => player.playing));
      await page.keyboard.press('Enter');
      assert(!(await page.evaluate(() => player.playing)));
      // Stage shortcuts seek in 5s steps and clamp at both ends.
      await page.locator('#stage').focus();
      await page.keyboard.press('Home');
      assert.equal(await page.evaluate(() => player.time), 0);
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => player.time), 5);
      await page.keyboard.press('End');
      assert.equal(await page.evaluate(() => player.time), 12);
      await page.keyboard.press('Home');
      assert.equal(await page.evaluate(() => player.time), 0);
      const frame = (time: number): Promise<string> =>
        page.evaluate((seconds) => {
          player.seek(seconds);
          const canvas = document.querySelector('canvas');
          if (!(canvas instanceof HTMLCanvasElement)) {
            throw new Error('canvas is missing');
          }
          return canvas.toDataURL();
        }, time);
      const first = await frame(0);
      const middle = await frame(3);
      assert(first !== middle);
      await frame(6);
      assert.equal(middle, await frame(3));
      const reduced = await frame(3.5);
      assert.equal(reduced, middle);
      await action('motion').click();
      assert(reduced !== (await frame(3.5)));
      await action('seek').press('ArrowRight');
      assert(await page.evaluate(() => player.time > 3.5));
      await action('play').click();
      await page.waitForSelector('nav[data-hidden=true]', {
        state: 'attached',
        timeout: 4500,
      });
      await screenshot('playing');
      if (touch) await page.touchscreen.tap(width / 2, height / 2);
      else await page.mouse.move(width / 2, height / 2);
      assert.equal(await page.locator('nav').getAttribute('data-hidden'), 'false');
      assert(await page.evaluate(() => player.playing));
      // A focused control keeps the bar visible past the auto-hide delay.
      await tabTo(page, '[data-action="seek"]');
      await page.waitForTimeout(2400);
      assert.equal(await page.locator('nav').getAttribute('data-hidden'), 'false');
      await action('play').press('Space');
      assert(!(await page.evaluate(() => player.playing)));
      await action('reset').click();
      assert.equal(await page.evaluate(() => player.time), 0);
    } else {
      assert.equal(await action('seek').count(), 0);
      const point = page.locator('#point');
      const home = await box(point);
      // Keyboard path: Tab reaches the point visibly; arrows move it (Shift = large step).
      await tabTo(page, '#point');
      assert(await page.evaluate(() => document.activeElement?.matches(':focus-visible') ?? false));
      await page.keyboard.press('ArrowUp');
      assert((await box(point)).y < home.y);
      await page.keyboard.press('Shift+ArrowRight');
      assert((await box(point)).x > home.x + 20);
      await tabTo(page, '[data-action="reset"]');
      await page.keyboard.press('Enter');
      assert.deepEqual(await box(point), home);
      await point.press('ArrowRight');
      assert((await box(point)).x > home.x);
      await point.press('ArrowLeft');
      const x = width / 2;
      const y = height / 2;
      if (touch) {
        await touchDrag(page, { x, y }, { x: x + 60, y });
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 60, y);
        await page.mouse.up();
      }
      assert((await box(point)).x > home.x + 40);
      await action('reset').click();
      assert.deepEqual(await box(point), home);
    }
    await action('fullscreen').click();
    await page.waitForFunction(() => !!document.fullscreenElement, null, {
      timeout: 3000,
    });
    await page.evaluate(() => document.exitFullscreen());
    // Destroying the player while a control is focused returns focus to the stage.
    await tabTo(page, '[data-action="reset"]');
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('nav').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    assert.deepEqual(errors, []);
    console.log('Passed:', mode, width, height);
  } catch (error) {
    await bestEffortScreenshot(page, output, `${mode}-${width}-failure`);
    throw error;
  } finally {
    await page.close();
  }
}

async function checkKeyboardFocusRegressions(): Promise<void> {
  const { page, errors } = await openPage(browser, {
    viewport: { width: 1280, height: 720 },
  });
  const time = (): Promise<number> => page.evaluate(() => player.time);
  try {
    await page.goto(new URL('../examples/animation.html', import.meta.url).href);
    await page.locator('#stage').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    assert.equal(await time(), 5);

    // A scene handler that already consumed the key keeps it (defaultPrevented).
    await page.evaluate(() => {
      window.sceneKeys = 0;
      window.sceneHandler = (event) => {
        if (!(event instanceof KeyboardEvent) || event.key !== 'ArrowRight') return;
        event.preventDefault();
        window.sceneKeys++;
      };
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      stage.addEventListener('keydown', window.sceneHandler, true);
    });
    await page.keyboard.press('ArrowRight');
    assert.equal(await time(), 5);
    assert.equal(await page.evaluate(() => window.sceneKeys), 1);
    await page.evaluate(() => {
      document
        .querySelector('#stage')
        ?.removeEventListener('keydown', window.sceneHandler, true);
    });

    // Editable and interactive scene controls own their keys.
    await page.evaluate(() => {
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      const input = document.createElement('input');
      input.id = 'scene-input';
      stage.appendChild(input);
      input.focus();
    });
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.inputValue('#scene-input'), ' ');
    assert.equal(await time(), 5);
    assert(!(await page.evaluate(() => player.playing)));

    await page.evaluate(() => {
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      const widget = document.createElement('div');
      widget.id = 'scene-widget';
      widget.tabIndex = 0;
      stage.appendChild(widget);
      widget.focus();
    });
    await page.keyboard.press('r');
    assert.equal(await time(), 5);
    await page.evaluate(() => {
      document.querySelector('#scene-input')?.remove();
      document.querySelector('#scene-widget')?.remove();
    });

    // Destroy keeps focus on the stage; a remount restores its tab position.
    await tabTo(page, '[data-action="reset"]');
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('nav').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    await page.evaluate(() => {
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      window.player = Studio.mount(stage, { duration: 1, draw() {} }, { mode: 'animation' });
    });
    assert.equal(
      await page.evaluate(() => document.querySelector('#stage')?.getAttribute('tabindex')),
      '0',
    );
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    await tabTo(page, '[data-action="reset"]');

    // Re-mounting in place keeps focus on the stage and its tab position.
    await page.evaluate(() => {
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      window.player = Studio.mount(stage, { duration: 1, draw() {} }, { mode: 'animation' });
    });
    assert.equal(
      await page.evaluate(() => document.querySelector('#stage')?.getAttribute('tabindex')),
      '0',
    );
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');

    // Author tabindex survives mount, destroy and remount.
    await page.evaluate(() => {
      player.destroy();
      const stage = document.querySelector('#stage');
      if (!stage) throw new Error('#stage is missing');
      stage.setAttribute('tabindex', '7');
      window.player = Studio.mount(stage, { duration: 1, draw() {} }, { mode: 'animation' });
    });
    await tabTo(page, '[data-action="reset"]');
    await page.evaluate(() => player.destroy());
    assert.equal(
      await page.evaluate(() => document.querySelector('#stage')?.getAttribute('tabindex')),
      '7',
    );
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');

    assert.deepEqual(errors, []);
    console.log('Passed: keyboard, focus and remount regressions');
  } catch (error) {
    await bestEffortScreenshot(page, output, 'regressions-failure');
    throw error;
  } finally {
    await page.close();
  }
}

async function checkTemplateExample(
  mode: 'animation' | 'interactive',
  width: number,
  height: number,
  touch: boolean,
): Promise<void> {
  const source = new URL(`../template/studio/examples/${mode}.html`, import.meta.url);
  const { page, errors } = await openPage(browser, {
    viewport: { width, height },
    hasTouch: touch,
  });
  const action = (name: string): Locator => page.locator(`[data-action="${name}"]`);
  try {
    await page.goto(source.href);
    assert.equal(await page.evaluate(() => typeof player), 'object');
    const stage = await box(page.locator('#stage'));
    assert(stage.width > 0 && stage.height > 0);
    assert(stage.y + stage.height <= height, `Starter extends below ${height}px`);
    await action('reset').waitFor({ state: 'visible' });
    await action('fullscreen').waitFor({ state: 'visible' });
    await screenshotTo(page, output, `template-${mode}-${width}-start`);

    if (mode === 'animation') {
      await action('play').click();
      assert.equal(await page.evaluate(() => player.playing), true);
      await action('play').click();
      assert.equal(await page.evaluate(() => player.playing), false);
      await action('reset').click();
      assert.equal(await page.evaluate(() => player.time), 0);
    } else {
      await page.locator('[data-choice="Build"]').press('Enter');
      assert.equal(await page.locator('[data-choice="Build"]').getAttribute('aria-pressed'), 'true');
      await action('reset').click();
      assert.equal(await page.locator('[data-choice="Plan"]').getAttribute('aria-pressed'), 'true');
    }

    assert.deepEqual(errors, []);
    console.log('Passed: template', mode, width, height);
  } catch (error) {
    await bestEffortScreenshot(page, output, `template-${mode}-${width}-failure`);
    throw error;
  } finally {
    await page.close();
  }
}

try {
  const viewports: ReadonlyArray<readonly [number, number, boolean]> = [
    [1280, 720, false],
    [390, 844, true],
    [844, 390, true],
  ];
  for (const mode of ['animation', 'interactive'] as const) {
    for (const [width, height, touch] of viewports) {
      await check(mode, width, height, touch);
    }
  }
  await checkKeyboardFocusRegressions();

  for (const mode of ['animation', 'interactive'] as const) {
    for (const [width, height, touch] of viewports) {
      await checkTemplateExample(mode, width, height, touch);
    }
  }
} finally {
  await browser.close();
}
