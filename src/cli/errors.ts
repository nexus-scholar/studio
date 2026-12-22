// Errors shared by the CLI commands. A CliError is an expected failure with a
// user-facing message; anything else is a bug or an environment failure that
// the entry point still reports without a stack trace.
export class CliError extends Error {}

export function fail(message: string): never {
  throw new CliError(message);
}

// Node errors carry an errno code, but a caught value is unknown under strict
// TypeScript. Read it without casting the whole error to any.
export function errorCode(error: unknown): string | undefined {
  if (error instanceof Error && 'code' in error) {
    const code: unknown = error.code;
    if (typeof code === 'string') return code;
    if (typeof code === 'number') return String(code);
  }
  return undefined;
}

// execFile attaches the child's stderr to its error. Keep that text for the
// Git failure message, accepting both encodings Node may produce.
export function errorStderr(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'stderr' in error) {
    const stderr: unknown = error.stderr;
    if (typeof stderr === 'string') return stderr;
    if (Buffer.isBuffer(stderr)) return stderr.toString('utf8');
  }
  return '';
}
