// Small filesystem helpers shared by create and doctor.
import type { Stats } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

import { errorCode } from './errors.ts';

export type StatFunction = (target: string) => Promise<Stats>;

// stat/lstat, treating a missing path (or a path through a file) as absent.
export async function statOrNull(
  target: string,
  statFn: StatFunction = stat,
): Promise<Stats | null> {
  try {
    return await statFn(target);
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw error;
  }
}

// True when candidate is root itself or lives below it. Comparison is
// case-insensitive on Windows, where the filesystem is.
export function isSameOrInside(root: string, candidate: string): boolean {
  let r = path.resolve(root);
  let c = path.resolve(candidate);
  if (process.platform === 'win32') {
    r = r.toLowerCase();
    c = c.toLowerCase();
  }
  if (c === r) return true;
  const prefix = r.endsWith(path.sep) ? r : r + path.sep;
  return c.startsWith(prefix);
}
