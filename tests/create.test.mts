// Integration tests for the studio CLI `create` / `doctor` contract.
// Run with: node --test tests/create.test.mts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  GUIDED_FILES,
  GUIDED_VERSION,
  LEGACY_FILES,
  LEGACY_VERSION,
  PROJECT_FILES,
  SNAPSHOTS,
  TEMPLATE_FILES,
  VERSION,
} from './workspace-manifest.mts';
import {
  assertDoctorOk,
  combined,
  makeTempRoot,
  readProjectFile,
  runStudio,
} from './cli-harness.mts';

// The template ships these classic scripts on purpose.
const PLAYER_SCRIPTS = new Set([
  'studio/player/player.js',
  'studio/player/guided.js',
  'studio/player/guided-panel.js',
]);

// Markers of the source workspace / a specific identity that a fresh,
// generic template must never copy in.
const PRIVATE_MARKERS = ['nexus-scholar', 'Nexus Scholar'];

const SCRIPT_FILE = /\.(mjs|cjs|js|ps1|sh|bat|cmd|py|exe)$/i;

interface WorkspaceManifest {
  version: string;
  files: string[];
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === 'string')
  );
}

function isWorkspaceManifest(value: unknown): value is WorkspaceManifest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    typeof value.version === 'string' &&
    'files' in value &&
    isStringArray(value.files)
  );
}

function readManifest(projectDir: string): WorkspaceManifest {
  const parsed: unknown = JSON.parse(
    readProjectFile(projectDir, 'studio/version.json'),
  );
  assert.ok(isWorkspaceManifest(parsed), 'studio/version.json must hold a manifest');
  return parsed;
}

function writeManifest(projectDir: string, manifest: WorkspaceManifest): void {
  fs.writeFileSync(
    path.join(projectDir, 'studio', 'version.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

function listFiles(dir: string, base = dir, out: string[] = []): string[] {
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listFiles(full, base, out);
    } else if (entry.isFile()) {
      out.push(path.relative(base, full).split(path.sep).join('/'));
    }
  }
  return out;
}

function assertTemplateProject(projectDir: string): void {
  for (const relativePath of PROJECT_FILES) {
    const full = path.join(projectDir, ...relativePath.split('/'));
    assert.ok(
      fs.existsSync(full) && fs.statSync(full).isFile(),
      `expected template file: ${relativePath}`,
    );
  }

  for (const emptyDir of ['assets', 'content']) {
    const full = path.join(projectDir, emptyDir);
    assert.ok(
      fs.existsSync(full) && fs.statSync(full).isDirectory(),
      `expected directory: ${emptyDir}/`,
    );
    assert.deepEqual(
      fs.readdirSync(full),
      [],
      `${emptyDir}/ must be empty in a fresh project`,
    );
  }

  const actual = listFiles(projectDir).sort();
  assert.deepEqual(
    actual,
    [...PROJECT_FILES].sort(),
    'fresh project must contain exactly the approved template files',
  );
  for (const relativePath of actual) {
    if (PLAYER_SCRIPTS.has(relativePath)) continue;
    assert.doesNotMatch(
      relativePath,
      SCRIPT_FILE,
      `fresh project must not copy scripts, found: ${relativePath}`,
    );
  }

  const version = readManifest(projectDir);
  assert.equal(version.version, VERSION);
  assert.deepEqual(
    [...version.files].sort(),
    [...TEMPLATE_FILES].sort(),
    'version.json must list every generated file',
  );
}

// No copied identity, private/absolute paths, and option substitutions
// appear in any template file other than PROJECT.md.
function assertNoCopiedIdentity(
  projectDir: string,
  { tokens = [], absolutes = [] }: {
    tokens?: readonly string[];
    absolutes?: readonly string[];
  } = {},
): void {
  for (const relativePath of PROJECT_FILES) {
    const content = readProjectFile(projectDir, relativePath);
    const lower = content.toLowerCase();

    for (const marker of PRIVATE_MARKERS) {
      assert.ok(
        !lower.includes(marker.toLowerCase()),
        `${relativePath} must not contain copied identity marker: ${marker}`,
      );
    }
    // Windows drive / UNC / POSIX-home absolute paths. The lookbehind-free
    // boundary avoids flagging URLs such as https://...
    assert.doesNotMatch(
      content,
      /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/,
      `${relativePath} must not contain an absolute Windows path`,
    );
    assert.doesNotMatch(
      content,
      /\\\\[^\s\\/]+[\\/]/,
      `${relativePath} must not contain a UNC path`,
    );
    assert.doesNotMatch(
      content,
      /\/Users\/[^\s/]+/,
      `${relativePath} must not contain a home-directory path`,
    );
    for (const absolute of absolutes) {
      assert.ok(
        !content.includes(absolute),
        `${relativePath} must not embed the creating path: ${absolute}`,
      );
    }

    if (relativePath !== 'PROJECT.md') {
      for (const token of tokens) {
        assert.ok(
          !content.includes(token),
          `substitution "${token}" must appear only in PROJECT.md, found in ${relativePath}`,
        );
      }
    }
  }
}

function assertSubstitutionsInProject(
  projectDir: string,
  values: readonly string[],
): void {
  const projectMd = readProjectFile(projectDir, 'PROJECT.md');
  assert.ok(projectMd.trim().length > 0, 'PROJECT.md must not be empty');
  for (const value of values) {
    assert.ok(
      projectMd.includes(value),
      `PROJECT.md must contain substitution: ${value}`,
    );
  }
}

function createOk({
  name,
  parent,
  cwd,
  extraArgs = [],
}: {
  name: string;
  parent: string;
  cwd: string;
  extraArgs?: string[];
}): string {
  const result = runStudio(
    ['create', name, '--parent', parent, ...extraArgs],
    { cwd },
  );
  assert.equal(result.status, 0, `create "${name}" failed:\n${combined(result)}`);
  const projectDir = path.join(parent, name);
  assert.ok(
    fs.existsSync(projectDir) && fs.statSync(projectDir).isDirectory(),
    `create must produce folder: ${projectDir}`,
  );
  return projectDir;
}

function gitAvailable(): boolean {
  try {
    execFileSync('git', ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

const hasGit = gitAvailable();

// ------------------------------------------------------------------ help

test('--help exits 0 and mentions create and doctor', (t) => {
  const root = makeTempRoot(t);
  const result = runStudio(['--help'], { cwd: root });
  assert.equal(result.status, 0, combined(result));
  assert.match(combined(result), /create/i);
  assert.match(combined(result), /doctor/i);
});

// ------------------------------------------------------------- blank create

test('create with no optional values makes a valid template project', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const otherCwd = path.join(root, 'elsewhere');
  fs.mkdirSync(otherCwd);

  const name = 'Blank Project';
  const projectDir = createOk({ name, parent, cwd: otherCwd });

  assertTemplateProject(projectDir);
  assertNoCopiedIdentity(projectDir, { absolutes: [root, parent] });
  assert.ok(
    readProjectFile(projectDir, 'PROJECT.md').trim().length > 0,
    'PROJECT.md must exist with content even when fields are blank',
  );
  assertDoctorOk(projectDir);
});

// -------------------------------------------------------- parent handling

test('create without --parent defaults to the current working directory', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);

  const name = 'Default-Parent_2026';
  const result = runStudio(['create', name], { cwd: parent });
  assert.equal(result.status, 0, combined(result));

  const projectDir = path.join(parent, name);
  assertTemplateProject(projectDir);
  assertDoctorOk(projectDir);
});

test('create --parent relocates the project away from the cwd', (t) => {
  const root = makeTempRoot(t);
  const cwd = path.join(root, 'cwd-a');
  const parent = path.join(root, 'cwd-b');
  fs.mkdirSync(cwd);
  fs.mkdirSync(parent, { recursive: true });

  const name = 'Relocated-At-Create';
  const projectDir = createOk({ name, parent, cwd });

  assert.equal(
    fs.existsSync(path.join(cwd, name)),
    false,
    'project must not be created in the cwd when --parent is given',
  );
  assertTemplateProject(projectDir);
  assertDoctorOk(projectDir);
});

test('a created project still doctors clean after being moved', (t) => {
  const root = makeTempRoot(t);
  const parentA = path.join(root, 'a');
  const parentB = path.join(root, 'b');
  fs.mkdirSync(parentA);
  fs.mkdirSync(parentB, { recursive: true });

  const projectDir = createOk({
    name: 'Movable-Project',
    parent: parentA,
    cwd: root,
  });
  assertDoctorOk(projectDir);

  const moved = path.join(parentB, 'Moved Project');
  fs.renameSync(projectDir, moved);

  assertTemplateProject(moved);
  assertDoctorOk(moved);
  assertDoctorOk(moved, { useCwd: true, cwd: moved });
});

// ------------------------------------------------------- French substitutions

test('create with French values substitutes them only in PROJECT.md', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);

  const values = {
    title: 'Atelier de lumière — séance 7421',
    language: 'Français (France)',
    audience: 'Élèves débutants 7421',
    subject: 'Sciences physiques 7421',
  };
  const name = 'Projet Français 7421';
  const projectDir = createOk({
    name,
    parent,
    cwd: root,
    extraArgs: [
      '--title', values.title,
      '--language', values.language,
      '--audience', values.audience,
      '--subject', values.subject,
    ],
  });

  assertTemplateProject(projectDir);
  assertSubstitutionsInProject(projectDir, Object.values(values));
  assertNoCopiedIdentity(projectDir, {
    tokens: Object.values(values),
    absolutes: [root, parent],
  });
  assertDoctorOk(projectDir);
});

// ------------------------------------------------------- Arabic substitutions

test('create with Arabic values substitutes them only in PROJECT.md', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);

  const values = {
    title: 'ورشة الضوء — جلسة 8421',
    language: 'العربية',
    audience: 'طلاب مبتدئون 8421',
    subject: 'العلوم الفيزيائية 8421',
  };
  const name = 'مشروع عربي 8421';
  const projectDir = createOk({
    name,
    parent,
    cwd: root,
    extraArgs: [
      '--title', values.title,
      '--language', values.language,
      '--audience', values.audience,
      '--subject', values.subject,
    ],
  });

  assertTemplateProject(projectDir);
  assertSubstitutionsInProject(projectDir, Object.values(values));
  assertNoCopiedIdentity(projectDir, {
    tokens: Object.values(values),
    absolutes: [root, parent],
  });
  assertDoctorOk(projectDir);
});

// ------------------------------------------------------------------ doctor

test('doctor passes on a fresh project, by path and by default cwd', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'Doctor-Project', parent, cwd: root });

  assertDoctorOk(projectDir);
  assertDoctorOk(projectDir, { useCwd: true, cwd: projectDir });
});

test('doctor fails when a required template file is missing', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'Broken-Project', parent, cwd: root });

  fs.rmSync(path.join(projectDir, 'docs', 'STATE.md'));

  const result = runStudio(['doctor', projectDir], { cwd: root });
  assert.notEqual(result.status, 0, 'doctor must fail when a file is missing');
  assert.match(
    combined(result),
    /STATE\.md|missing/i,
    'doctor failure should report the missing file',
  );
});

test('doctor fails for a nonexistent path and for an empty folder', (t) => {
  const root = makeTempRoot(t);
  const empty = path.join(root, 'empty');
  fs.mkdirSync(empty);

  for (const target of [path.join(root, 'does-not-exist'), empty]) {
    const result = runStudio(['doctor', target], { cwd: root });
    assert.notEqual(
      result.status,
      0,
      `doctor must fail for: ${target}\n${combined(result)}`,
    );
  }
});

test('doctor validates 0.2.0 workspaces against the original file list', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'Legacy-Project', parent, cwd: root });

  for (const rel of GUIDED_FILES) {
    fs.rmSync(path.join(projectDir, ...rel.split('/')));
  }
  writeManifest(projectDir, {
    version: LEGACY_VERSION,
    files: [...LEGACY_FILES],
  });

  assertDoctorOk(projectDir);

  // The 0.2 snapshot still requires its own files on disk.
  fs.rmSync(path.join(projectDir, 'AGENTS.md'));
  const broken = runStudio(['doctor', projectDir], { cwd: root });
  assert.notEqual(broken.status, 0, 'doctor must check the 0.2 file list on disk');
  assert.match(combined(broken), /AGENTS\.md/);
});

test('doctor validates 0.3.0 workspaces against the guided file list', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'Guided-Project', parent, cwd: root });

  // 0.4 ships exactly the 0.3 file set, so relabelling is a real 0.3 workspace.
  writeManifest(projectDir, {
    version: GUIDED_VERSION,
    files: [...TEMPLATE_FILES],
  });
  assertDoctorOk(projectDir);

  fs.rmSync(path.join(projectDir, 'studio', 'player', 'guided.css'));
  const broken = runStudio(['doctor', projectDir], { cwd: root });
  assert.notEqual(broken.status, 0, 'doctor must check the 0.3 file list on disk');
  assert.match(combined(broken), /guided\.css/);
});

test('doctor accepts every supported manifest snapshot', (t) => {
  for (const [version, files] of SNAPSHOTS) {
    const root = makeTempRoot(t);
    const parent = path.join(root, 'parent');
    fs.mkdirSync(parent);
    const projectDir = createOk({
      name: `Snapshot-${version.replaceAll('.', '-')}`,
      parent,
      cwd: root,
    });

    // Rebuild the exact snapshot: drop generated files the version did not
    // know about yet, then record its own manifest.
    for (const rel of listFiles(projectDir)) {
      if (rel === 'studio/version.json') continue;
      if (!files.includes(rel)) {
        fs.rmSync(path.join(projectDir, ...rel.split('/')));
      }
    }
    writeManifest(projectDir, { version, files: [...files] });
    assertDoctorOk(projectDir);
  }
});

test('doctor rejects a broken 0.4.0 manifest merely relabelled as 0.2.0', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'Relabelled-Project', parent, cwd: root });
  const manifest = readManifest(projectDir);

  manifest.files = manifest.files.filter((rel) => rel !== 'studio/player/guided.css');
  writeManifest(projectDir, manifest);
  const broken = runStudio(['doctor', projectDir], { cwd: root });
  assert.notEqual(broken.status, 0, 'a 0.4.0 manifest missing guided.css must fail');

  manifest.version = LEGACY_VERSION;
  writeManifest(projectDir, manifest);
  const relabelled = runStudio(['doctor', projectDir], { cwd: root });
  assert.notEqual(relabelled.status, 0, 'changing only the version must not make it pass');
});

test('doctor rejects a manifest with an unexpected file entry', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'Extra-Entry', parent, cwd: root });
  const manifest = readManifest(projectDir);

  manifest.files.push('studio/player/extra.js');
  writeManifest(projectDir, manifest);
  const result = runStudio(['doctor', projectDir], { cwd: root });
  assert.notEqual(result.status, 0, 'an unexpected manifest entry must fail');
  assert.match(combined(result), /unexpected/i);
});

// ---------------------------------------------------------------- conflicts

test('create refuses to overwrite an existing empty folder', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const target = path.join(parent, 'Taken-Name');
  fs.mkdirSync(target);

  const result = runStudio(['create', 'Taken-Name', '--parent', parent], { cwd: root });
  assert.notEqual(result.status, 0, combined(result));
  assert.deepEqual(
    fs.readdirSync(target),
    [],
    'existing empty folder must be left untouched',
  );
});

test('create refuses to overwrite an existing file', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const target = path.join(parent, 'Taken-Name');
  fs.writeFileSync(target, 'keep me\n', 'utf8');

  const result = runStudio(['create', 'Taken-Name', '--parent', parent], { cwd: root });
  assert.notEqual(result.status, 0, combined(result));
  assert.equal(fs.readFileSync(target, 'utf8'), 'keep me\n');
});

test('second create with the same name fails and leaves the first project intact', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);

  const projectDir = createOk({ name: 'Once-Only', parent, cwd: root });
  const before = readProjectFile(projectDir, 'PROJECT.md');

  const result = runStudio(['create', 'Once-Only', '--parent', parent], { cwd: root });
  assert.notEqual(result.status, 0, combined(result));
  assert.equal(readProjectFile(projectDir, 'PROJECT.md'), before);
  assertTemplateProject(projectDir);
});

// --------------------------------------------------------------------- git

test('create without --git produces no .git folder', (t) => {
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);
  const projectDir = createOk({ name: 'No-Git-Project', parent, cwd: root });
  assert.equal(fs.existsSync(path.join(projectDir, '.git')), false);
});

test('create --git initialises a repository when git is available', (t) => {
  if (!hasGit) {
    t.skip('git is not available on this machine');
    return;
  }
  const root = makeTempRoot(t);
  const parent = path.join(root, 'parent');
  fs.mkdirSync(parent);

  const projectDir = createOk({
    name: 'Git-Project',
    parent,
    cwd: root,
    extraArgs: ['--git'],
  });

  assert.ok(
    fs.existsSync(path.join(projectDir, '.git')),
    'create --git must produce a .git folder',
  );
  const inside = execFileSync(
    'git',
    ['-C', projectDir, 'rev-parse', '--is-inside-work-tree'],
    { encoding: 'utf8' },
  );
  assert.equal(inside.trim(), 'true');

  // The template itself is unchanged by --git, and doctor still passes.
  assertTemplateProject(projectDir);
  assertNoCopiedIdentity(projectDir, { absolutes: [root, parent] });
  assertDoctorOk(projectDir);
});

// ------------------------------------------------------------ invalid input

const INVALID_NAME_CASES: ReadonlyArray<readonly [string, string]> = [
  ['empty name', ''],
  ['whitespace-only name', '   '],
  ['dot-dot traversal', '..'],
  ['parent traversal', '../evil'],
  ['slash in name', 'a/b'],
  ['backslash in name', 'a\\b'],
  ['colon in name', 'bad:name'],
  ['question mark in name', 'bad?name'],
  ['asterisk in name', 'bad*name'],
  ['leading dot', '.hidden'],
  ['trailing dot', 'name.'],
  ['newline in name', 'bad\nname'],
  ['reserved name CON', 'CON'],
  ['reserved name con (lowercase)', 'con'],
  ['reserved name AUX', 'AUX'],
  ['reserved name NUL', 'NUL'],
  ['reserved name COM1', 'COM1'],
  ['reserved name LPT9', 'lpt9'],
];

for (const [label, name] of INVALID_NAME_CASES) {
  test(`create rejects ${label}`, (t) => {
    const root = makeTempRoot(t);
    const parent = path.join(root, 'parent');
    fs.mkdirSync(parent);

    const result = runStudio(['create', name, '--parent', parent], { cwd: parent });
    assert.notEqual(
      result.status,
      0,
      `create must reject ${label}: ${JSON.stringify(name)}`,
    );
    assert.deepEqual(
      fs.readdirSync(parent),
      [],
      'a rejected create must not leave anything in the parent folder',
    );
    if (label.includes('traversal')) {
      assert.deepEqual(
        fs.readdirSync(root),
        ['parent'],
        'traversal must not create anything outside the parent folder',
      );
    }
  });
}

const INVALID_OPTION_CASES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['unknown command', ['frobnicate']],
  ['create without a name', ['create']],
  ['create with an extra positional argument', ['create', 'Good-Name', 'Extra']],
  ['unknown option', ['create', 'Good-Name', '--bogus', 'value']],
  ['--title without a value', ['create', 'Good-Name', '--title']],
  ['--parent without a value', ['create', 'Good-Name', '--parent']],
  ['--language without a value', ['create', 'Good-Name', '--language']],
  [
    'newline in --title',
    ['create', 'Good-Name', '--title', 'Bad\nTitle'],
  ],
  [
    'carriage return in --title',
    ['create', 'Good-Name', '--title', 'Bad\rTitle'],
  ],
  [
    'CRLF in --title',
    ['create', 'Good-Name', '--title', 'Bad\r\nTitle'],
  ],
];

for (const [label, args] of INVALID_OPTION_CASES) {
  test(`CLI rejects ${label}`, (t) => {
    const root = makeTempRoot(t);
    const parent = path.join(root, 'parent');
    fs.mkdirSync(parent);

    const result = runStudio(args, { cwd: parent });
    assert.notEqual(result.status, 0, `CLI must reject: ${label}`);
    assert.deepEqual(
      fs.readdirSync(parent),
      [],
      'a rejected invocation must not create a project folder',
    );
  });
}
