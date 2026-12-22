import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const STUDIO_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = path.join(STUDIO_DIR, 'template');
const VERSION = '0.3.0';
const PREVIOUS_VERSION = '0.2.0';
// The 0.2 snapshot predates the guided runtime. It is frozen: doctor keeps
// accepting workspaces generated before guided existed, so this list must not
// grow when the current template does.
const LEGACY_FILES = [
  'studio/player/player.css',
  'studio/player/player.js',
  'AGENTS.md',
  'PROJECT.md',
  'README.md',
  'docs/STATE.md',
  '.gitignore',
  '.opencode/agents/lesson-designer.md',
  '.opencode/skills/asset-builder/SKILL.md',
  '.opencode/skills/lesson-publisher/SKILL.md',
  '.opencode/skills/project-setup/SKILL.md',
  '.opencode/skills/story-planner/SKILL.md',
];
const GUIDED_FILES = [
  'studio/player/guided.js',
  'studio/player/guided-panel.js',
  'studio/player/guided.css',
];
// The current allowlist copied by create. It is explicit on purpose: template/
// is never walked recursively, so every generated file must be listed here.
const TEMPLATE_FILES = [...LEGACY_FILES, ...GUIDED_FILES];
// Manifests accepted by doctor, keyed by the version recorded in
// studio/version.json. Older snapshots stay frozen when a release adds files.
const SNAPSHOTS = new Map([
  [VERSION, TEMPLATE_FILES],
  [PREVIOUS_VERSION, LEGACY_FILES],
]);
const VALUE_OPTIONS = new Map([
  ['--parent', 'parent'],
  ['--title', 'title'],
  ['--language', 'language'],
  ['--audience', 'audience'],
  ['--subject', 'subject'],
]);
const WINDOWS_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`),
]);
const HELP = `Usage:
  node studio.mjs create <name> [--parent <path>] [--git] [--title <text>] [--language <text>] [--audience <text>] [--subject <text>]
  node studio.mjs doctor [path]
  node studio.mjs --help

Commands:
  create <name>   Create a project folder from template/
  doctor [path]   Check a project folder (default: current folder)

Options for create:
  --parent <path>     Folder in which to create the project (default: current folder)
  --git               Initialise a Git repository on branch main (no commit)
  --title <text>      Project title (default: <name>)
  --language <text>   Project language (default: Undecided)
  --audience <text>   Project audience (default: Undecided)
  --subject <text>    Project subject (default: Undecided)`;

class CliError extends Error {}

function fail(message) {
  throw new CliError(message);
}

function validateName(name) {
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

function validateField(label, value) {
  if (/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/.test(value)) {
    fail(`${label} must not contain newline or control characters`);
  }
  const trimmed = value.trim();
  if (!trimmed) fail(`${label} must not be empty`);
  return trimmed;
}

function parseCreateArgs(args) {
  let name = null;
  const options = { git: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--git') {
      if (seen.has(arg)) fail('--git specified more than once');
      seen.add(arg);
      options.git = true;
      continue;
    }
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    if (VALUE_OPTIONS.has(flag)) {
      if (seen.has(flag)) fail(`${flag} specified more than once`);
      seen.add(flag);
      let value;
      if (eq > 0) {
        value = arg.slice(eq + 1);
      } else {
        value = args[i + 1];
        if (value === undefined || value.startsWith('--')) {
          fail(`${flag} requires a value`);
        }
        i++;
      }
      const key = VALUE_OPTIONS.get(flag);
      options[key] = flag === '--parent' ? value : validateField(flag, value);
      continue;
    }
    if (arg.startsWith('--')) fail(`Unknown option: ${arg}`);
    if (name !== null) fail('create takes exactly one project name');
    name = arg;
  }
  if (name === null) fail('create requires a project name');
  validateName(name);
  return { help: false, name, ...options };
}

function parseDoctorArgs(args) {
  let target = null;
  for (const arg of args) {
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg.startsWith('--')) fail(`Unknown option: ${arg}`);
    if (target !== null) fail('doctor takes at most one path');
    target = arg;
  }
  return { help: false, target };
}

async function statOrNull(target, statFn = stat) {
  try {
    return await statFn(target);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function isSameOrInside(root, candidate) {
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

async function assertOutsideStudio(parentDir, targetDir) {
  const refuse = () => fail('Refusing to create a project inside the studio repository');
  if (isSameOrInside(STUDIO_DIR, parentDir) || isSameOrInside(STUDIO_DIR, targetDir)) {
    refuse();
  }
  try {
    const [studioReal, parentReal] = await Promise.all([
      realpath(STUDIO_DIR),
      realpath(parentDir),
    ]);
    const targetReal = path.join(parentReal, path.basename(targetDir));
    if (isSameOrInside(studioReal, parentReal) || isSameOrInside(studioReal, targetReal)) {
      refuse();
    }
  } catch (error) {
    if (error instanceof CliError) throw error;
    // Lexical check above already ran; ignore realpath failures here.
  }
}

async function copyTemplateFile(rel, stagingDir, fields) {
  const source = path.join(TEMPLATE_DIR, ...rel.split('/'));
  const dest = path.join(stagingDir, ...rel.split('/'));
  await mkdir(path.dirname(dest), { recursive: true });
  if (rel === 'PROJECT.md') {
    const content = await readFile(source, 'utf8');
    const replaced = content.replace(
      /\{\{(title|language|audience|subject)\}\}/g,
      (_match, key) => fields[key],
    );
    await writeFile(dest, replaced, 'utf8');
    return;
  }
  await copyFile(source, dest, constants.COPYFILE_EXCL);
}

async function initGit(cwd) {
  try {
    await execFileAsync('git', ['init', '-b', 'main'], { cwd, shell: false, windowsHide: true });
  } catch (error) {
    const detail = String(error.stderr ?? '').trim().split(/\r?\n/).filter(Boolean).pop();
    if (error.code === 'ENOENT') {
      fail('Failed to initialise Git repository: git executable not found');
    }
    fail(`Failed to initialise Git repository${detail ? `: ${detail}` : ''}`);
  }
}

async function createProject({ name, parent, git, title, language, audience, subject }) {
  validateName(name);
  const fields = {
    title: title === undefined ? name : validateField('--title', title),
    language: language === undefined ? 'Undecided' : validateField('--language', language),
    audience: audience === undefined ? 'Undecided' : validateField('--audience', audience),
    subject: subject === undefined ? 'Undecided' : validateField('--subject', subject),
  };
  if (parent !== undefined && parent === '') fail('--parent requires a path');

  const parentDir = path.resolve(parent ?? process.cwd());
  const parentStat = await statOrNull(parentDir);
  if (!parentStat) fail(`Parent folder does not exist: ${parentDir}`);
  if (!parentStat.isDirectory()) fail(`Parent is not a folder: ${parentDir}`);

  const targetDir = path.join(parentDir, name);
  await assertOutsideStudio(parentDir, targetDir);

  if (await statOrNull(targetDir, lstat)) {
    fail(`Destination already exists: ${targetDir}`);
  }

  const missingTemplates = [];
  for (const rel of TEMPLATE_FILES) {
    const sourceStat = await statOrNull(path.join(TEMPLATE_DIR, ...rel.split('/')));
    if (!sourceStat?.isFile()) missingTemplates.push(rel);
  }
  if (missingTemplates.length > 0) {
    fail(`Missing template file(s): ${missingTemplates.map((rel) => `template/${rel}`).join(', ')}`);
  }

  let stagingDir = null;
  let claimed = false;
  try {
    stagingDir = await mkdtemp(path.join(parentDir, '.studio-staging-'));
    for (const rel of TEMPLATE_FILES) {
      await copyTemplateFile(rel, stagingDir, fields);
    }
    await mkdir(path.join(stagingDir, 'studio'), { recursive: true });
    await mkdir(path.join(stagingDir, 'assets'), { recursive: true });
    await mkdir(path.join(stagingDir, 'content'), { recursive: true });
    await writeFile(
      path.join(stagingDir, 'studio', 'version.json'),
      `${JSON.stringify({ version: VERSION, files: [...TEMPLATE_FILES] }, null, 2)}\n`,
      'utf8',
    );
    if (git) await initGit(stagingDir);

    // Claim the destination exclusively, then publish the staged entries.
    // A competitor that loses the claim cleans up only its own staging.
    try {
      await mkdir(targetDir);
    } catch (error) {
      if (error.code === 'EEXIST' || error.code === 'ENOTEMPTY') {
        fail(`Destination already exists: ${targetDir}`);
      }
      throw error;
    }
    claimed = true;
    for (const entry of await readdir(stagingDir)) {
      await rename(path.join(stagingDir, entry), path.join(targetDir, entry));
    }
    await rmdir(stagingDir);
    stagingDir = null;
  } catch (error) {
    if (claimed) await rm(targetDir, { recursive: true, force: true }).catch(() => {});
    if (stagingDir) await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  console.log(`Created ${targetDir}`);
}

function sameFileSet(files, expected) {
  return (
    files.length === expected.length &&
    new Set(files).size === files.length &&
    expected.every((rel) => files.includes(rel))
  );
}

// Validates studio/version.json against a known snapshot and returns the file
// list expected on disk, or null when no snapshot applies. Unknown versions
// and mismatched file lists are reported in problems.
async function checkVersionFile(root, problems) {
  const versionPath = path.join(root, 'studio', 'version.json');
  let parsed;
  try {
    parsed = JSON.parse(await readFile(versionPath, 'utf8'));
  } catch {
    problems.push('Invalid: studio/version.json (invalid JSON)');
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    problems.push('Invalid: studio/version.json (expected an object)');
    return null;
  }
  const expected = SNAPSHOTS.get(parsed.version);
  if (!expected) {
    problems.push(
      `Invalid: studio/version.json (expected version ${[...SNAPSHOTS.keys()].join(' or ')})`,
    );
    return null;
  }
  if (!Array.isArray(parsed.files) || parsed.files.some((f) => typeof f !== 'string')) {
    problems.push('Invalid: studio/version.json (files must be an array of strings)');
    return expected;
  }
  if (!sameFileSet(parsed.files, expected)) {
    const missing = expected.filter((rel) => !parsed.files.includes(rel));
    const extra = parsed.files.filter((rel) => !expected.includes(rel));
    const detail = [
      missing.length > 0 ? `missing: ${missing.join(', ')}` : '',
      extra.length > 0 ? `unexpected: ${extra.join(', ')}` : '',
    ].filter(Boolean).join('; ');
    problems.push(
      `Invalid: studio/version.json (${parsed.version} files must match the snapshot${detail ? `: ${detail}` : ''})`,
    );
  }
  return expected;
}

async function checkPlaceholders(root, problems) {
  let content;
  try {
    content = await readFile(path.join(root, 'PROJECT.md'), 'utf8');
  } catch {
    problems.push('Invalid: PROJECT.md (cannot be read)');
    return;
  }
  const found = new Set(
    [...content.matchAll(/\{\{(title|language|audience|subject)\}\}/g)].map((m) => m[1]),
  );
  for (const key of found) {
    problems.push(`Invalid: PROJECT.md (unresolved placeholder {{${key}}})`);
  }
}

async function doctor(targetArg) {
  const root = path.resolve(targetArg ?? process.cwd());
  const problems = [];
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
    let requiredFiles = TEMPLATE_FILES;
    if (!versionStat) {
      problems.push(`Missing: ${versionRel}`);
    } else if (!versionStat.isFile()) {
      problems.push(`Invalid: ${versionRel} (expected a file)`);
    } else {
      const snapshot = await checkVersionFile(root, problems);
      if (snapshot) requiredFiles = snapshot;
    }
    const fileStats = new Map();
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

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error(HELP);
    process.exitCode = 1;
    return;
  }
  const [command, ...rest] = args;
  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return;
  }
  if (command === 'create') {
    const parsed = parseCreateArgs(rest);
    if (parsed.help) {
      console.log(HELP);
      return;
    }
    await createProject(parsed);
    return;
  }
  if (command === 'doctor') {
    const parsed = parseDoctorArgs(rest);
    if (parsed.help) {
      console.log(HELP);
      return;
    }
    await doctor(parsed.target);
    return;
  }
  fail(`Unknown command: ${command}`);
}

try {
  await main();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
