// Versioned workspace manifest. create writes the current version; doctor
// accepts every snapshot listed here so older projects keep working.

export const VERSION = '0.5.0';
export const GUIDED_VERSION = '0.3.0';
export const LEGACY_VERSION = '0.2.0';

// The 0.2 snapshot predates the guided runtime. It is frozen: doctor keeps
// accepting workspaces generated before guided existed, so this list must not
// grow when the current template does.
export const LEGACY_FILES: readonly string[] = [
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

// The files added by the 0.3 guided runtime.
export const GUIDED_FILES: readonly string[] = [
  'studio/player/guided.js',
  'studio/player/guided-panel.js',
  'studio/player/guided.css',
];

// The frozen 0.3 guided snapshot. Doctor keeps accepting it, so this list
// must not grow when the current template does.
export const GUIDED_SNAPSHOT_FILES: readonly string[] = [...LEGACY_FILES, ...GUIDED_FILES];

// The current allowlist copied by create. It is explicit on purpose: template/
// is never walked recursively, so every generated file must be listed here.
export const TEMPLATE_FILES: readonly string[] = [
  ...GUIDED_SNAPSHOT_FILES,
  'studio/player/README.md',
  'studio/examples/interactive.html',
  'studio/examples/animation.html',
  'studio/examples/guided.html',
];

// Manifests accepted by doctor, keyed by the version recorded in
// studio/version.json. Older snapshots stay frozen when a release adds files,
// and a release that only changes the CLI keeps the previous file set.
export const SNAPSHOTS: ReadonlyMap<string, readonly string[]> = new Map([
  [VERSION, TEMPLATE_FILES],
  ['0.4.0', GUIDED_SNAPSHOT_FILES],
  [GUIDED_VERSION, GUIDED_SNAPSHOT_FILES],
  [LEGACY_VERSION, LEGACY_FILES],
]);

// Compare a recorded file list with a snapshot: same length, no duplicates
// and every expected entry present.
export function sameFileSet(files: readonly string[], expected: readonly string[]): boolean {
  return (
    files.length === expected.length &&
    new Set(files).size === files.length &&
    expected.every((rel) => files.includes(rel))
  );
}
