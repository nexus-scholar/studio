# Creative workspace

A small, offline-first workspace for planning and producing interactive experiences, demonstrations, lessons, explainers and short videos with OpenCode. A browser player is available when you need it.

## First steps

1. Open this folder in OpenCode.
2. Describe what you want someone to see, understand or do, in your own words.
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
studio/examples/       interactive, animation and guided starters you can open offline
```

Put original files in `assets/` and working documents in `content/`. Keep originals unchanged.
Keep confidential media in `private/` and machine-specific paths in `.local/`. Both are Git-ignored. Git omits empty directories; recreate `assets/` and `content/` after cloning if needed.

## Workflow

- `story-planner` turns an idea into a takeaway, ordered beats and a first visual.
- `asset-builder` makes or adapts illustrations and browser scenes, including integration with the bundled player, one small step at a time.
- `lesson-publisher` checks what was built and prepares a hand-off.
- `lesson-designer` reviews accuracy, audience fit and visual proof without editing anything.

## Browser player quickstart

Choose based on who drives the experience:

| Need | Mode |
| --- | --- |
| Direct selection, dragging or a scene-owned stepper | `interactive`: the scene owns input; the player supplies Reset and Fullscreen. |
| Clock-driven playback | `animation`: the player owns the clock and calls `draw` at the requested time. |
| Clock-driven playback that stops for participant input | `animation` with `guided` checkpoints. Required self-paced stops constrain forward seeking; backward seeking preserves progress. A preference is not a graded response. |

An interactive prediction/retry flow may be scene-owned; interactive mode does not provide guided checkpoints. Pick and test the mechanism that fits.

Save this complete example as `content/counter.html` and open it locally. Paths are relative to that file:

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Interactive counter</title>
<link rel="stylesheet" href="../studio/player/player.css">
<style>
  body { margin: 0; font: 18px system-ui; }
  #stage { position: relative; min-height: 300px; display: grid; place-items: center; }
</style>
<main id="stage">
  <button id="count" type="button">Count: 0</button>
  <p id="error" role="alert"></p>
</main>
<script src="../studio/player/player.js"></script>
<script>
  const button = document.querySelector('#count');
  let count = 0;
  function render() { button.textContent = `Count: ${count}`; }
  button.addEventListener('click', () => { count += 1; render(); });
  const scene = {
    reset() { count = 0; render(); },
    // Optional: resize(width, height) { /* update scene layout */ }
  };
  if (!window.Studio || typeof window.Studio.mount !== 'function') {
    document.querySelector('#error').textContent = 'Player unavailable: check the local script path.';
  } else {
    window.player = Studio.mount(document.querySelector('#stage'), scene, { mode: 'interactive' });
  }
</script>
</html>
```

Click the counter, then verify visible **Reset** and **Fullscreen** controls and that Reset restores zero. Test keyboard activation, fullscreen where supported, and the visible error with the player script unavailable. Keep essential content clear of the overlaid controls. Animation requires a positive finite `scene.duration` in seconds and `scene.draw(seconds, { reducedMotion })`; draw from time rather than starting another clock. `reset()` and `resize(width, height)` are optional scene hooks, not a scene mount hook. Player `destroy()` removes player resources; clean up scene-owned resources separately.

For guided animation load `guided.css` after `player.css`, then `guided.js` and `guided-panel.js` before `player.js`, and pass `guided` in the animation options. See the local examples: [interactive](studio/examples/interactive.html), [animation](studio/examples/animation.html), and [guided](studio/examples/guided.html), and the [player reference](studio/player/README.md). Older generated workspaces may not include these files.

## Ground rules

- Only supplied or approved material is used. Nothing is imported from another project.
- Nothing is generated, recorded, uploaded or published without explicit permission.
- Everything works from local files. No accounts, dependencies or internet connection are needed to start.
- Batch independent reads and checks where practical; order dependent steps and do not delegate unless authorized.
- Update `docs/STATE.md` before stopping so the next session knows where to continue.

## When something is missing

A missing asset gets a clearly labeled placeholder, not a lookalike. A missing renderer or format is reported as a dependency. Publishing is left to the owner.
