// Documentation link checks: every relative Markdown link resolves to a file
// or directory that exists in the checkout.
// Run with: node --test tests/docs.test.mts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.dirname(
  fileURLToPath(new URL('../studio.mjs', import.meta.url)),
);
const SKIP_DIRS = new Set(['.git', 'build', 'node_modules']);

function markdownFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...markdownFiles(full));
    } else if (entry.name.endsWith('.md')) {
      files.push(full);
    }
  }
  return files;
}

// Inline Markdown links and images: [text](target) or ![alt](target "title").
const LINK = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

for (const file of markdownFiles(repoRoot)) {
  test(`${path.relative(repoRoot, file).replaceAll('\\', '/')} links resolve`, () => {
    const text = fs.readFileSync(file, 'utf8');
    const missing: string[] = [];
    for (const match of text.matchAll(LINK)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/i.test(target)) continue;
      const clean = decodeURIComponent(target.split('#')[0].split('?')[0]);
      if (!clean) continue;
      const resolved = path.resolve(path.dirname(file), clean);
      if (!fs.existsSync(resolved)) missing.push(target);
    }
    assert.deepEqual(
      missing,
      [],
      `missing relative link targets in ${path.relative(repoRoot, file)}`,
    );
  });
}
