// Argument parsing for both commands. Pure: it validates syntax and shapes
// the result, but never touches the filesystem.
import type { CreateOptions } from './create.ts';
import { fail } from './errors.ts';
import { validateField, validateName } from './validate.ts';

type ValueOptionKey = 'parent' | 'title' | 'language' | 'audience' | 'subject';

const VALUE_OPTIONS: ReadonlyMap<string, ValueOptionKey> = new Map([
  ['--parent', 'parent'],
  ['--title', 'title'],
  ['--language', 'language'],
  ['--audience', 'audience'],
  ['--subject', 'subject'],
]);

export type ParsedCreateArgs = { help: true } | ({ help: false } & CreateOptions);
export type ParsedDoctorArgs = { help: true } | { help: false; target: string | null };

export function parseCreateArgs(args: readonly string[]): ParsedCreateArgs {
  let name: string | null = null;
  const values: Partial<Record<ValueOptionKey, string>> = {};
  let git = false;
  const seen = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--git') {
      if (seen.has(arg)) fail('--git specified more than once');
      seen.add(arg);
      git = true;
      continue;
    }
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    const key = VALUE_OPTIONS.get(flag);
    if (key !== undefined) {
      if (seen.has(flag)) fail(`${flag} specified more than once`);
      seen.add(flag);
      let value: string;
      if (eq > 0) {
        value = arg.slice(eq + 1);
      } else {
        const next = args[i + 1];
        if (next === undefined || next.startsWith('--')) {
          fail(`${flag} requires a value`);
        }
        value = next;
        i++;
      }
      values[key] = flag === '--parent' ? value : validateField(flag, value);
      continue;
    }
    if (arg.startsWith('--')) fail(`Unknown option: ${arg}`);
    if (name !== null) fail('create takes exactly one project name');
    name = arg;
  }
  if (name === null) fail('create requires a project name');
  validateName(name);
  return { help: false, name, git, ...values };
}

export function parseDoctorArgs(args: readonly string[]): ParsedDoctorArgs {
  let target: string | null = null;
  for (const arg of args) {
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg.startsWith('--')) fail(`Unknown option: ${arg}`);
    if (target !== null) fail('doctor takes at most one path');
    target = arg;
  }
  return { help: false, target };
}
