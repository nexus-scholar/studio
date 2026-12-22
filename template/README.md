# Creative workspace

A small, offline-first workspace for planning and producing lessons, explainers and short videos with OpenCode. A browser player is available when you need it.

## First steps

1. Open this folder in OpenCode.
2. Describe what you want someone to understand, in your own words.
3. Say “Help me set up this project.” The assistant asks only for missing details about your audience, language, subject and takeaway.
4. Review `PROJECT.md`, then ask for a first scene or a short script.

You do not need to know skill names. "Show me the first scene" is enough.

## Layout

```
AGENTS.md              how the assistant should work here
PROJECT.md             audience, language, subject, style, assets, approvals
docs/STATE.md          restart point and production status
.opencode/agents/      optional read-only reviewer
.opencode/skills/      planning, asset and review instructions
assets/                your supplied material and finished art (created empty)
content/               briefs, scripts, scenes and drafts (created empty)
studio/version.json    scaffold metadata (created by the setup CLI)
studio/player/         optional player, guided checkpoint panel and animation controls
```

Put original files in `assets/` and working documents in `content/`. Keep originals unchanged.
Keep confidential media in `private/` and machine-specific paths in `.local/`. Both are Git-ignored. Git omits empty directories; recreate `assets/` and `content/` after cloning if needed.

## Workflow

- `story-planner` turns an idea into a takeaway, ordered beats and a first visual.
- `asset-builder` makes or adapts illustrations and scenes from your material, one small step at a time.
- `lesson-publisher` checks what was built and prepares a hand-off.
- `lesson-designer` reviews accuracy, audience fit and visual proof without editing anything.

## Ground rules

- Only supplied or approved material is used. Nothing is imported from another project.
- Nothing is generated, recorded, uploaded or published without explicit permission.
- Everything works from local files. No accounts, dependencies or internet connection are needed to start.
- For a browser preview, load the styles `studio/player/player.css` then `studio/player/guided.css`, and the scripts in this order: `studio/player/guided.js`, `studio/player/guided-panel.js`, `studio/player/player.js` (all relative to your HTML). The guided scripts are only needed for guided checkpoints. Call `Studio.mount(root, scene, {mode: 'interactive'})` for direct exploration or use `mode: 'animation'` with `scene.duration` in seconds and `scene.draw(seconds, {reducedMotion})`. Give the root a size and `position: relative`. Keep the artwork full size beneath the controls.
- Update `docs/STATE.md` before stopping so the next session knows where to continue.

## When something is missing

A missing asset gets a clearly labeled placeholder, not a lookalike. A missing renderer or format is reported as a dependency. Publishing is left to the owner.
