// Shared Playwright harness for the browser-driven checks.
//
// Playwright is a dev-only dependency: CI installs it for the browser job and
// docs/CLI jobs never import this file at runtime. STUDIO_PLAYWRIGHT may point
// at an absolute Playwright module path; STUDIO_BROWSER selects a Chromium
// channel.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type {
  Browser,
  BrowserContextOptions,
  Locator,
  Page,
} from 'playwright-core';

export type PlaywrightModule = typeof import('playwright-core');

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TouchPoint {
  x: number;
  y: number;
}

export interface OpenPage {
  page: Page;
  errors: string[];
}

const require = createRequire(import.meta.url);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function unwrapModule(module: unknown): unknown {
  return isRecord(module) && 'default' in module ? module.default : module;
}

function isPlaywrightModule(value: unknown): value is PlaywrightModule {
  if (!isRecord(value)) return false;
  const chromium: unknown = value.chromium;
  return typeof chromium === 'object' && chromium !== null;
}

// Resolves Playwright from STUDIO_PLAYWRIGHT (package directory, entry file or
// bare specifier) with the same fallbacks the portability suite has always
// used. Returns null when no candidate looks like Playwright.
export async function loadPlaywright(): Promise<PlaywrightModule | null> {
  const spec = process.env.STUDIO_PLAYWRIGHT?.trim();
  const attempts: Array<() => Promise<unknown>> = [];
  if (spec) {
    attempts.push(async () => require(spec));
    attempts.push(async () =>
      unwrapModule(
        await import(path.isAbsolute(spec) ? pathToFileURL(spec).href : spec),
      ),
    );
    if (path.isAbsolute(spec)) {
      attempts.push(async () =>
        unwrapModule(
          await import(pathToFileURL(path.join(spec, 'index.mjs')).href),
        ),
      );
    }
  } else {
    const defaultSpec = 'playwright';
    attempts.push(async () => require(defaultSpec));
    attempts.push(async () => unwrapModule(await import(defaultSpec)));
  }
  for (const attempt of attempts) {
    try {
      const module = await attempt();
      if (isPlaywrightModule(module)) return module;
    } catch {
      // Try the next resolution strategy.
    }
  }
  return null;
}

// Prefers STUDIO_BROWSER, then the installed Chrome channel, then Playwright's
// bundled Chromium.
export async function launchChromium(
  chromium: PlaywrightModule['chromium'],
): Promise<Browser> {
  const channel = process.env.STUDIO_BROWSER;
  if (channel) return chromium.launch({ channel });
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch (firstError) {
    try {
      return await chromium.launch();
    } catch {
      throw firstError;
    }
  }
}

// A fresh ignored folder under build/ for screenshots.
export async function screenshotDir(prefix: string): Promise<string> {
  const build = fileURLToPath(new URL('../build/', import.meta.url));
  await mkdir(build, { recursive: true });
  return mkdtemp(build + prefix + '-');
}

export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

export async function openPage(
  browser: Browser,
  options: BrowserContextOptions = {},
): Promise<OpenPage> {
  const page = await browser.newPage({
    offline: true,
    reducedMotion: 'reduce',
    ...options,
  });
  return { page, errors: trackPageErrors(page) };
}

export function screenshotTo(
  page: Page,
  output: string,
  name: string,
): Promise<Buffer> {
  return page.screenshot({ path: path.join(output, `${name}.png`) });
}

// Failure screenshots are best effort: they must never mask the real error.
export async function bestEffortScreenshot(
  page: Page,
  output: string,
  name: string,
): Promise<void> {
  try {
    await screenshotTo(page, output, name);
  } catch {
    // Ignore screenshot failures.
  }
}

export async function tabTo(
  page: Page,
  selector: string,
  maxTabs = 8,
): Promise<void> {
  for (let index = 0; index < maxTabs; index += 1) {
    const focused = await page.evaluate(
      (sel) => document.activeElement?.matches(sel) ?? false,
      selector,
    );
    if (focused) return;
    await page.keyboard.press('Tab');
  }
  assert.fail(`Tab did not reach ${selector}`);
}

export async function box(locator: Locator): Promise<Box> {
  const bounds = await locator.boundingBox();
  assert.ok(bounds, 'expected the locator to have a bounding box');
  return bounds;
}

// Drives a touch gesture through the DevTools protocol; used when the page was
// opened with hasTouch.
export async function touchDrag(
  page: Page,
  from: TouchPoint,
  to: TouchPoint,
): Promise<void> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [from],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [to],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } finally {
    await session.detach();
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
