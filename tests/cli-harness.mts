// Shared harness for the Node-side studio CLI tests: run the public
// studio.mjs artifact, read generated files and manage temp workspaces.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

export interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

export const studioMjs = fileURLToPath(new URL('../studio.mjs', import.meta.url));
export const repoRoot = path.dirname(studioMjs);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorValue(error: unknown, key: string): unknown {
  return isRecord(error) ? error[key] : undefined;
}

// Runs the CLI as a child process and normalises both success and failure into
// a RunResult, so tests can assert on the exit status and combined output.
export function runStudio(
  args: readonly string[],
  options: { cwd?: string } = {},
): RunResult {
  try {
    const stdout = execFileSync(process.execPath, [studioMjs, ...args], {
      cwd: options.cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    const status = errorValue(error, 'status');
    const stderr = errorValue(error, 'stderr');
    return {
      status: typeof status === 'number' ? status : 1,
      stdout: String(errorValue(error, 'stdout') ?? ''),
      stderr: String(stderr ?? (error instanceof Error ? error.message : '')),
    };
  }
}

export function combined(result: RunResult): string {
  return `${result.stdout}\n${result.stderr}`;
}

// Creates a temp folder that the test removes afterwards.
export function makeTempRoot(t: TestContext, prefix = 'studio-test-'): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

export function readProjectFile(root: string, relativePath: string): string {
  return fs.readFileSync(path.join(root, ...relativePath.split('/')), 'utf8');
}

export function assertDoctorOk(
  projectDir: string,
  options: { useCwd?: boolean; cwd?: string } = {},
): void {
  const args = options.useCwd ? ['doctor'] : ['doctor', projectDir];
  const result = runStudio(args, { cwd: options.cwd });
  assert.equal(
    result.status,
    0,
    `doctor ${options.useCwd ? '(cwd)' : projectDir} failed:\n${combined(result)}`,
  );
}
