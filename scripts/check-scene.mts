/**
 * Browser smoke check for a Studio scene.
 *
 * Usage:
 *   node scripts/check-scene.mts <file> [--require <selector>]... [--click <selector>]...
 *
 * Opens the trusted local file offline in fresh reduced-motion pages at
 * 1280x720, 390x844 and 844x390. Checks mounted Studio controls + reset,
 * required selectors, overflow and runtime errors at the initial state and
 * after each ordered click.
 */
import { statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { launchChromium } from '../tests/browser-harness.mts';

type Check = Viewport & { step: number; issues: string[]; scrollY?: number };
type Viewport = { width: number; height: number };

const VIEWPORTS: readonly Viewport[] = [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
];

const TIMEOUT_MS = 15000;

function failCli(message: string): never {
  console.error(message);
  process.exit(2);
}

function parseArgs(argv: string[]): { file: string; require: string[]; clicks: string[] } {
  const args = argv.slice(2);
  if (args.length === 0) failCli('Usage: node scripts/check-scene.mts <file> [--require <selector>]... [--click <selector>]...');
  const file = args[0];
  if (!file || file.startsWith('--')) failCli('Missing <file> argument.');
  const required: string[] = [];
  const clicks: string[] = [];
  for (let i = 1; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--require' || arg === '--click') {
      const value = args[i + 1];
      if (value === undefined || value === '' || value.startsWith('--')) {
        failCli(`Missing value for ${arg}.`);
      }
      i += 1;
      if (arg === '--require') required.push(value);
      else clicks.push(value);
      continue;
    }
    failCli(`Unknown argument: ${arg}`);
  }
  return { file, require: required, clicks };
}


async function collectStateIssues(
  page: import('playwright-core').Page,
  required: string[],
): Promise<Pick<Check, 'issues' | 'scrollY'>> {
  return page.evaluate(
    async (requiredSelectors) => {
      await document.fonts.ready;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const problems: string[] = [];
      const doc = document.documentElement;
      const body = document.body;
      const overflowX = Math.max(doc.scrollWidth, body ? body.scrollWidth : 0) - doc.clientWidth;
      const overflowY = Math.max(doc.scrollHeight, body ? body.scrollHeight : 0) - doc.clientHeight;
      if (overflowX > 1) problems.push(`document overflow x: ${Math.ceil(overflowX)}px`);

      function isVisible(el: Element, allowAutoHide: boolean): boolean {
        let node: Element | null = el;
        while (node) {
          const style = getComputedStyle(node);
          if (Number(style.opacity) === 0 && !(allowAutoHide && node.matches('.studio-controls[data-hidden="true"]'))) return false;
          if (style.display === 'none') return false;
          if (style.visibility === 'hidden' || style.visibility === 'collapse') return false;
          node = node.parentElement;
        }
        return true;
      }

      function visibleInViewport(selector: string, allowAutoHide = false): { found: boolean; ok: boolean } {
        const matches = Array.from(document.querySelectorAll(selector));
        if (matches.length === 0) return { found: false, ok: false };
        for (const el of matches) {
          if (!(el instanceof HTMLElement || el instanceof SVGElement)) continue;
          if (!isVisible(el, allowAutoHide)) continue;
          const rect = el.getBoundingClientRect();
          if (!(rect.width > 0 && rect.height > 0)) continue;
          const inside = rect.left < innerWidth && rect.top < innerHeight && rect.right > 0 && rect.bottom > 0;
          if (inside) return { found: true, ok: true };
        }
        return { found: true, ok: false };
      }

      const controls = document.querySelectorAll('.studio-controls[data-mode]');
      if (controls.length === 0) {
        problems.push('mounted Studio controls missing');
      }

      const reset = visibleInViewport('.studio-controls[data-mode] [data-action="reset"]', true);
      if (!reset.found) problems.push('reset control missing');
      else if (!reset.ok) problems.push('reset control not visible in viewport');

      for (const selector of requiredSelectors) {
        const result = visibleInViewport(selector);
        if (!result.found) problems.push(`required selector missing: ${selector}`);
        else if (!result.ok) problems.push(`required selector not visible in viewport: ${selector}`);
      }

      return { issues: problems, scrollY: overflowY > 1 ? overflowY : undefined };
    },
    required,
  );

}

async function main(): Promise<void> {
  const { file, require: required, clicks } = parseArgs(process.argv);
  const resolved = path.resolve(file);
  if (!statSync(resolved, { throwIfNoEntry: false })?.isFile()) failCli(`File not found: ${resolved}`);
  const url = pathToFileURL(resolved).href;

  let browser: Awaited<ReturnType<typeof launchChromium>>;
  try {
    browser = await launchChromium(chromium);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Failed to launch Chromium: ${message}`);
    process.exit(2);
  }

  const checks: Check[] = [];
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport,
        reducedMotion: 'reduce',
        offline: true,
      });
      const page = await context.newPage();
      const events: string[] = [];

      page.on('pageerror', (error) => {
        events.push(`page error: ${error.message}`);
      });
      page.on('console', (msg) => {
        if (msg.type() === 'error') events.push(`console error: ${msg.text()}`);
      });
      page.on('requestfailed', (request) => {
        const failure = request.failure();
        events.push(`failed resource: ${request.url()} :: ${failure?.errorText ?? 'unknown error'}`);
      });
      page.on('request', (request) => {
        const reqUrl = request.url();
        if (/^https?:/i.test(reqUrl)) events.push(`external HTTP attempt: ${request.method()} ${reqUrl}`);
      });

      let step = 0;
      try {
        await page.goto(url, { waitUntil: 'load', timeout: TIMEOUT_MS });
        for (; step <= clicks.length; step++) {
          if (step) await page.locator(clicks[step - 1]).click({ timeout: 3000 });
          const state = await collectStateIssues(page, required);
          state.issues.push(...events.splice(0));
          checks.push({ ...viewport, step, ...state });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        checks.push({
          width: viewport.width,
          height: viewport.height,
          step,
          issues: [...events, `${step ? clicks[step - 1] : 'initial load'}: ${message}`],
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  const ok = checks.every((check) => check.issues.length === 0);
  process.stdout.write(JSON.stringify({ ok, checks }) + '\n');
  if (!ok) process.exit(1);
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exit(2);
});
