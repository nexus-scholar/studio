// Independent oracle for generated workspaces, written out by hand.
// Do not import these lists from studio.mjs: the tests must be able to notice
// when the generator's manifest changes unexpectedly.
//
// 0.4.0 adds no generated files over 0.3.0. Doctor still accepts the frozen
// 0.2 and 0.3 snapshots, so every supported version keeps its own list here.
export const VERSION = '0.4.0';
export const GUIDED_VERSION = '0.3.0';
export const LEGACY_VERSION = '0.2.0';

// The frozen 0.2 snapshot, still accepted by doctor.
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

// The 0.3 manifest: the guided snapshot. 0.4 ships exactly the same files.
export const GUIDED_SNAPSHOT_FILES: readonly string[] = [
  ...LEGACY_FILES,
  ...GUIDED_FILES,
];

// The current 0.4 manifest, and everything create writes including the
// manifest itself.
export const TEMPLATE_FILES: readonly string[] = [...GUIDED_SNAPSHOT_FILES];
export const PROJECT_FILES: readonly string[] = [
  ...TEMPLATE_FILES,
  'studio/version.json',
];

// Every manifest version doctor must keep accepting, newest first.
export const SNAPSHOTS: ReadonlyMap<string, readonly string[]> = new Map([
  [VERSION, TEMPLATE_FILES],
  [GUIDED_VERSION, GUIDED_SNAPSHOT_FILES],
  [LEGACY_VERSION, LEGACY_FILES],
]);
