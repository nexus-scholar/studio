import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.STUDIO_PLAYWRIGHT || 'playwright');
const build = fileURLToPath(new URL('../build/', import.meta.url));
await mkdir(build, { recursive: true });
const output = await mkdtemp(build + 'player-');
console.log('Screenshots:', output);
const browser = await chromium.launch({ channel: process.env.STUDIO_BROWSER || 'chrome' });

async function check(mode, width, height, touch) {
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: touch, offline: true, reducedMotion: 'reduce'
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const action = name => page.locator(`[data-action="${name}"]`);
  const screenshot = state => page.screenshot({ path: `${output}/${mode}-${width}-${state}.png` });
  const tabTo = async selector => {
    for (let i = 0; i < 8; i++) {
      if (await page.evaluate(sel => document.activeElement?.matches(sel), selector)) return;
      await page.keyboard.press('Tab');
    }
    assert.fail(`Tab did not reach ${selector}`);
  };
  try {
    await page.goto(new URL(`../examples/${mode}.html`, import.meta.url).href);
    assert.deepEqual(await page.locator('#stage').boundingBox(), { x: 0, y: 0, width, height });
    for (const button of ['reset', 'fullscreen']) assert(await action(button).isVisible());
    await screenshot('start');
    if (mode === 'animation') {
      // Keyboard path: Tab reaches the stage then Play; Enter toggles playback.
      await tabTo('#stage');
      await tabTo('[data-action="play"]');
      assert(await page.evaluate(() => document.activeElement.matches(':focus-visible')));
      await page.keyboard.press('Enter');
      assert(await page.evaluate(() => player.playing));
      await page.keyboard.press('Enter');
      assert(!await page.evaluate(() => player.playing));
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
      const frame = t => page.evaluate(time => {
        player.seek(time);
        return document.querySelector('canvas').toDataURL();
      }, t);
      const first = await frame(0);
      const middle = await frame(3);
      assert(first !== middle);
      await frame(6);
      assert(middle === await frame(3));
      const reduced = await frame(3.5);
      assert(reduced === middle);
      await action('motion').click();
      assert(reduced !== await frame(3.5));
      await action('seek').press('ArrowRight');
      assert(await page.evaluate(() => player.time > 3.5));
      await action('play').click();
      await page.waitForSelector('nav[data-hidden=true]', { state: 'attached', timeout: 4500 });
      await screenshot('playing');
      if (touch) await page.touchscreen.tap(width / 2, height / 2);
      else await page.mouse.move(width / 2, height / 2);
      assert.equal(await page.locator('nav').getAttribute('data-hidden'), 'false');
      assert(await page.evaluate(() => player.playing));
      // A focused control keeps the bar visible past the auto-hide delay.
      await tabTo('[data-action="seek"]');
      await page.waitForTimeout(2400);
      assert.equal(await page.locator('nav').getAttribute('data-hidden'), 'false');
      await action('play').press('Space');
      assert(!await page.evaluate(() => player.playing));
      await action('reset').click();
      assert.equal(await page.evaluate(() => player.time), 0);
    } else {
      assert.equal(await action('seek').count(), 0);
      const point = page.locator('#point');
      const home = await point.boundingBox();
      // Keyboard path: Tab reaches the point visibly; arrows move it (Shift = large step).
      await tabTo('#point');
      assert(await page.evaluate(() => document.activeElement.matches(':focus-visible')));
      await page.keyboard.press('ArrowUp');
      assert((await point.boundingBox()).y < home.y);
      await page.keyboard.press('Shift+ArrowRight');
      assert((await point.boundingBox()).x > home.x + 20);
      await tabTo('[data-action="reset"]');
      await page.keyboard.press('Enter');
      assert.deepEqual(await point.boundingBox(), home);
      await point.press('ArrowRight');
      assert((await point.boundingBox()).x > home.x);
      await point.press('ArrowLeft');
      const x = width / 2, y = height / 2;
      if (touch) {
        const session = await page.context().newCDPSession(page);
        const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        await send('touchStart', [{ x, y }]);
        await send('touchMove', [{ x: x + 60, y }]);
        await send('touchEnd', []);
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 60, y);
        await page.mouse.up();
      }
      assert((await point.boundingBox()).x > home.x + 40);
      await action('reset').click();
      assert.deepEqual(await point.boundingBox(), home);
    }
    await action('fullscreen').click();
    await page.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 3000 });
    await page.evaluate(() => document.exitFullscreen());
    // Destroying the player while a control is focused returns focus to the stage.
    await tabTo('[data-action="reset"]');
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('nav').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    assert.deepEqual(errors, []);
    console.log('Passed:', mode, width, height);
  } catch (error) {
    await screenshot('failure').catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}

async function checkKeyboardFocusRegressions() {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 }, offline: true, reducedMotion: 'reduce'
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const tabTo = async selector => {
    for (let i = 0; i < 8; i++) {
      if (await page.evaluate(sel => document.activeElement?.matches(sel), selector)) return;
      await page.keyboard.press('Tab');
    }
    assert.fail(`Tab did not reach ${selector}`);
  };
  const time = () => page.evaluate(() => player.time);
  try {
    await page.goto(new URL('../examples/animation.html', import.meta.url).href);
    await page.locator('#stage').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    assert.equal(await time(), 5);

    // A scene handler that already consumed the key keeps it (defaultPrevented).
    await page.evaluate(() => {
      window.sceneKeys = 0;
      window.sceneHandler = event => {
        if (event.key !== 'ArrowRight') return;
        event.preventDefault();
        window.sceneKeys++;
      };
      document.querySelector('#stage').addEventListener('keydown', window.sceneHandler, true);
    });
    await page.keyboard.press('ArrowRight');
    assert.equal(await time(), 5);
    assert.equal(await page.evaluate(() => window.sceneKeys), 1);
    await page.evaluate(() => document.querySelector('#stage').removeEventListener('keydown', window.sceneHandler, true));

    // Editable and interactive scene controls own their keys.
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.id = 'scene-input';
      document.querySelector('#stage').appendChild(input);
      input.focus();
    });
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.inputValue('#scene-input'), ' ');
    assert.equal(await time(), 5);
    assert(!await page.evaluate(() => player.playing));

    await page.evaluate(() => {
      const widget = document.createElement('div');
      widget.id = 'scene-widget';
      widget.tabIndex = 0;
      document.querySelector('#stage').appendChild(widget);
      widget.focus();
    });
    await page.keyboard.press('r');
    assert.equal(await time(), 5);
    await page.evaluate(() => {
      document.querySelector('#scene-input').remove();
      document.querySelector('#scene-widget').remove();
    });

    // Destroy keeps focus on the stage; a remount restores its tab position.
    await tabTo('[data-action="reset"]');
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('nav').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    await page.evaluate(() => {
      window.player = Studio.mount(document.querySelector('#stage'), { duration: 1, draw() {} }, { mode: 'animation' });
    });
    assert.equal(await page.evaluate(() => document.querySelector('#stage').getAttribute('tabindex')), '0');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');
    await tabTo('[data-action="reset"]');

    // Re-mounting in place keeps focus on the stage and its tab position.
    await page.evaluate(() => {
      window.player = Studio.mount(document.querySelector('#stage'), { duration: 1, draw() {} }, { mode: 'animation' });
    });
    assert.equal(await page.evaluate(() => document.querySelector('#stage').getAttribute('tabindex')), '0');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');

    // Author tabindex survives mount, destroy and remount.
    await page.evaluate(() => {
      player.destroy();
      document.querySelector('#stage').setAttribute('tabindex', '7');
      window.player = Studio.mount(document.querySelector('#stage'), { duration: 1, draw() {} }, { mode: 'animation' });
    });
    await tabTo('[data-action="reset"]');
    await page.evaluate(() => player.destroy());
    assert.equal(await page.evaluate(() => document.querySelector('#stage').getAttribute('tabindex')), '7');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'stage');

    assert.deepEqual(errors, []);
    console.log('Passed: keyboard, focus and remount regressions');
  } catch (error) {
    await page.screenshot({ path: `${output}/regressions-failure.png` }).catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}

try {
  for (const mode of ['animation', 'interactive']) {
    for (const viewport of [[1280, 720, false], [390, 844, true], [844, 390, true]]) {
      await check(mode, ...viewport);
    }
  }
  await checkKeyboardFocusRegressions();
} finally {
  await browser.close();
}
