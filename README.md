# Studio

Studio creates independent project folders for interactive lessons and educational animations. Each project starts with a creative brief, a progress log, empty folders for artwork and content, and optional OpenCode skills for planning and review.

The CLI uses Node.js built-ins. Once created, a project can move to another machine without a link back to Studio.

## Guides

**[Start with the visual guide](docs/README.md)** or jump to a specific task:

1. [Build your first scene](docs/first-scene.md) — create a workspace and run an eight-second SVG animation offline.
2. [Understand the player](docs/player.md) — choose a mode, connect controls and keep gestures accessible.
3. [Design a guided experience](docs/checkpoints.md) — follow a participant through three checkpoints with the 0.3 guided player.
4. [Understand the runtime](docs/runtime.md) — trace state, seeking, pacing and the implementation plan.

## Create a project

Use Node.js 24. Git is optional unless you pass `--git`.

```sh
git clone https://github.com/nexus-scholar/studio.git
cd studio
node studio.mjs create optics --parent .. --subject Physics --audience "Secondary students"
node studio.mjs doctor ../optics
```

Open `../optics/PROJECT.md` to set the learning goal and visual direction. Record decisions and the next task in `docs/STATE.md`.

## Browser player

Version 0.3 includes a local CSS and JavaScript player with optional guided checkpoints. The scene owns the drawing and learner input. The player adds controls over the artwork.

Open an example directly in a browser:

- [Canvas animation](examples/animation.html): seek through a 12-second sequence or switch between system, smooth and reduced motion.
- [Interactive grid](examples/interactive.html): drag the point or move it with the arrow keys. The Arabic layout uses reset and fullscreen controls without a timeline.
- [Guided triangle](examples/guided.html): pause, answer and move the apex through three checkpoints, switching between self-paced and presenter-led.

The examples stay in this repository. Generated projects receive only the player files in `studio/player/`. `doctor` validates both 0.2 and 0.3 workspaces; older 0.1 projects need their original CLI.

## CLI reference

`create <name>` requires an existing parent directory outside the Studio checkout. The default parent is the current directory. An existing destination, including an empty folder, is left untouched.

| Option | Default | Purpose |
| --- | --- | --- |
| `--parent <path>` | Current directory | Location for the new folder |
| `--title <text>` | Folder name | Heading in the project brief |
| `--subject <text>` | Undecided | Topic |
| `--audience <text>` | Undecided | Intended learners |
| `--language <text>` | Undecided | Learner-facing language |
| `--git` | Off | Initialize `main` without making a commit |

`doctor [path]` checks the required files, directories and template version. It exits with a nonzero status if a check fails and leaves the project unchanged. Git omits empty directories, so recreate `assets/` and `content/` after cloning an empty project.

## Development

Node tests run on Node 24 from the repository root:

```sh
node --test "tests/*.test.mjs"
```

The suite covers the CLI, templates, motion, guided checkpoints, Markdown links and portability. Portability tests generate disposable workspaces in the system temporary directory.

Browser checks need Chrome and Playwright. Set `STUDIO_PLAYWRIGHT` to an absolute Playwright module path if it is installed elsewhere:

```sh
node tests/player.mjs
STUDIO_REQUIRE_BROWSER=1 node --test tests/portability.test.mjs
node tests/guided-browser.mjs
```

Set `STUDIO_REQUIRE_BROWSER=1` to fail instead of skipping when the portability suite cannot launch a browser.

CI runs three tiers: documentation-only pull requests validate Markdown links and run the workspace generator tests (template Markdown ships to creators); code pull requests run the Node suite on Linux and the Chrome checks; pushes to `main` and manual runs also include Windows. Screenshots go into a fresh directory under `build/`.

The generator copies an explicit list of files from [`template/`](template/). When changing that list, update the manifest and the expected file set in the tests together.

See [Design principles](PHILOSOPHY.md) for the thinking behind Studio.
