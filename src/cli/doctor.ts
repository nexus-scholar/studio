// `doctor`: idempotent, read-only checks of a workspace against its recorded
// manifest snapshot. It never writes to the project.
import type { Stats } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { statOrNull } from './fs-utils.ts';
import { SNAPSHOTS, TEMPLATE_FILES, sameFileSet } from './manifest.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Narrow an unknown JSON value to a string array without an unchecked cast.
function stringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const entries: unknown[] = value;
  const result: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') return null;
    result.push(entry);
  }
  return result;
}

// Validates studio/version.json against a known snapshot and returns the file
// list expected on disk, or null when no snapshot applies. Unknown versions
// and mismatched file lists are reported in problems.
async function checkVersionFile(
  root: string,
  problems: string[],
): Promise<readonly string[] | null> {
  const versionPath = path.join(root, 'studio', 'version.json');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(versionPath, 'utf8'));
  } catch {
    problems.push('Invalid: studio/version.json (invalid JSON)');
    return null;
  }
  if (!isRecord(parsed)) {
    problems.push('Invalid: studio/version.json (expected an object)');
    return null;
  }
  const version = parsed['version'];
  const expectedVersions = [...SNAPSHOTS.keys()].join(' or ');
  if (typeof version !== 'string') {
    problems.push(`Invalid: studio/version.json (expected version ${expectedVersions})`);
    return null;
  }
  const expected = SNAPSHOTS.get(version);
  if (expected === undefined) {
    problems.push(`Invalid: studio/version.json (expected version ${expectedVersions})`);
    return null;
  }
  const files = stringArray(parsed['files']);
  if (files === null) {
    problems.push('Invalid: studio/version.json (files must be an array of strings)');
    return expected;
  }
  if (!sameFileSet(files, expected)) {
    const missing = expected.filter((rel) => !files.includes(rel));
    const extra = files.filter((rel) => !expected.includes(rel));
    const detail = [
      missing.length > 0 ? `missing: ${missing.join(', ')}` : '',
      extra.length > 0 ? `unexpected: ${extra.join(', ')}` : '',
    ].filter(Boolean).join('; ');
    problems.push(
      `Invalid: studio/version.json (${version} files must match the snapshot${detail ? `: ${detail}` : ''})`,
    );
  }
  return expected;
}

async function checkPlaceholders(root: string, problems: string[]): Promise<void> {
  let content: string;
  try {
    content = await readFile(path.join(root, 'PROJECT.md'), 'utf8');
  } catch {
    problems.push('Invalid: PROJECT.md (cannot be read)');
    return;
  }
  const found = new Set(
    [...content.matchAll(/\{\{(title|language|audience|subject)\}\}/g)].map((match) => match[1]),
  );
  for (const key of found) {
    problems.push(`Invalid: PROJECT.md (unresolved placeholder {{${key}}})`);
  }
}

export async function doctor(targetArg?: string | null): Promise<void> {
  const root = path.resolve(targetArg ?? process.cwd());
  const problems: string[] = [];
  const rootStat = await statOrNull(root);
  if (!rootStat) {
    problems.push(`Missing: ${root}`);
  } else if (!rootStat.isDirectory()) {
    problems.push(`Invalid: ${root} (expected a folder)`);
  } else {
    for (const rel of ['assets', 'content']) {
      const dirStat = await statOrNull(path.join(root, rel));
      if (!dirStat) problems.push(`Missing: ${rel}/`);
      else if (!dirStat.isDirectory()) problems.push(`Invalid: ${rel}/ (expected a folder)`);
    }
    const versionRel = 'studio/version.json';
    const versionStat = await statOrNull(path.join(root, ...versionRel.split('/')));
    let requiredFiles: readonly string[] = TEMPLATE_FILES;
    if (!versionStat) {
      problems.push(`Missing: ${versionRel}`);
    } else if (!versionStat.isFile()) {
      problems.push(`Invalid: ${versionRel} (expected a file)`);
    } else {
      const snapshot = await checkVersionFile(root, problems);
      if (snapshot) requiredFiles = snapshot;
    }
    const fileStats = new Map<string, Stats | null>();
    for (const rel of requiredFiles) {
      const fileStat = await statOrNull(path.join(root, ...rel.split('/')));
      fileStats.set(rel, fileStat);
      if (!fileStat) problems.push(`Missing: ${rel}`);
      else if (!fileStat.isFile()) problems.push(`Invalid: ${rel} (expected a file)`);
    }
    if (fileStats.get('PROJECT.md')?.isFile()) {
      await checkPlaceholders(root, problems);
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) console.log(problem);
    console.log(`Doctor failed: ${problems.length} problem(s) found in ${root}`);
    process.exitCode = 1;
  } else {
    console.log(`OK: ${root} is a valid studio project`);
  }
}
