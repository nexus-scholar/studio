// Independent oracle for generated workspaces, written out by hand.
// Do not import these lists from studio.mjs: the tests must be able to notice
// when the generator's manifest changes unexpectedly.
export const VERSION = '0.3.0';
export const PREVIOUS_VERSION = '0.2.0';

// The frozen 0.2 snapshot, still accepted by doctor.
export const LEGACY_FILES = [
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
export const GUIDED_FILES = [
  'studio/player/guided.js',
  'studio/player/guided-panel.js',
  'studio/player/guided.css',
];

// The 0.3 manifest, and everything create writes including the manifest itself.
export const TEMPLATE_FILES = [...LEGACY_FILES, ...GUIDED_FILES];
export const PROJECT_FILES = [...TEMPLATE_FILES, 'studio/version.json'];
