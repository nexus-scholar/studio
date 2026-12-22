// Pure validation helpers for project names and free-text fields.
import { fail } from './errors.ts';

const WINDOWS_RESERVED: ReadonlySet<string> = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`),
]);

export function validateName(name: string): void {
  if (!name) fail('Project name is required');
  if (name.startsWith(' ') || name.endsWith(' ')) {
    fail('Project name must not have leading or trailing space');
  }
  if (!/^[\p{L}\p{N} _-]+$/u.test(name)) {
    fail('Project name may contain only letters, digits, spaces, hyphens and underscores');
  }
  if (!/[\p{L}\p{N}]/u.test(name)) {
    fail('Project name must contain a letter or digit');
  }
  if (Buffer.byteLength(name, 'utf8') > 255) {
    fail('Project name is too long');
  }
  if (WINDOWS_RESERVED.has(name.split('.')[0].toUpperCase())) {
    fail(`Project name is a reserved Windows name: ${name}`);
  }
}

export function validateField(label: string, value: string): string {
  if (/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/.test(value)) {
    fail(`${label} must not contain newline or control characters`);
  }
  const trimmed = value.trim();
  if (!trimmed) fail(`${label} must not be empty`);
  return trimmed;
}
