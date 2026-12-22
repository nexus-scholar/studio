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
  try {
    await page.goto(new URL(`../examples/${mode}.html`, import.meta.url).href);
    assert.deepEqual(await page.locator('#stage').boundingBox(), { x: 0, y: 0, width, height });
    for (const button of ['reset', 'fullscreen']) assert(await action(button).isVisible());
    await screenshot('start');
    if (mode === 'animation') {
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
      await action('play').press('Space');
      assert(!await page.evaluate(() => player.playing));
      await action('reset').click();
      assert.equal(await page.evaluate(() => player.time), 0);
    } else {
      assert.equal(await action('seek').count(), 0);
      const point = page.locator('#point');
      const home = await point.boundingBox();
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
    await page.evaluate(() => player.destroy());
    assert.equal(await page.locator('nav').count(), 0);
    assert.deepEqual(errors, []);
    console.log('Passed:', mode, width, height);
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
} finally {
  await browser.close();
}
