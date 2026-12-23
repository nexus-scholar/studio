# Studio

Studio creates independent project folders for interactive lessons and educational animations. Each project starts with a creative brief, a progress log, empty folders for artwork and content, and optional OpenCode skills for planning and review.

The CLI uses Node.js built-ins and has no runtime dependencies. Once created, a project can move to another machine without a link back to Studio.

## Guides

**[Start with the visual guide](docs/README.md)** or jump to a specific task:

1. [Build your first scene](docs/first-scene.md) — create a workspace and run an eight-second SVG animation offline.
2. [Understand the player](docs/player.md) — choose a mode, connect controls and keep gestures accessible.
3. [Design a guided experience](docs/checkpoints.md) — follow a participant through three checkpoints with the guided player.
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

Studio includes a local CSS and JavaScript player with optional guided checkpoints. The scene owns the drawing and direct input. The player adds controls over the artwork.

Open an example directly in a browser:

- [Canvas animation](examples/animation.html): seek through a 12-second sequence or switch between system, smooth and reduced motion.
- [Interactive grid](examples/interactive.html): drag the point or move it with the arrow keys. The Arabic layout uses reset and fullscreen controls without a timeline.
- [Guided triangle](examples/guided.html): pause, answer and move the apex through three checkpoints, switching between self-paced and presenter-led.

The full examples stay in this repository. Each new 0.5 workspace includes a [player quickstart](template/studio/player/README.md) and three small offline starters in `studio/examples/`. Open `interactive.html` for direct manipulation, `animation.html` for timed playback or `guided.html` for checkpoints. `doctor` validates 0.2 through 0.5 workspaces; older 0.1 projects need their original CLI.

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

Studio's source is strict TypeScript. Node 24 runs the sources and tests directly; npm is only needed for the pinned development tools.

```sh
npm ci         # install the development dependencies once
npm run check  # typecheck, verify generated files, run the tests
```

| Command | What it does |
| --- | --- |
| `npm run build` | Regenerate the checked-in portable scripts and `studio.mjs` |
| `npm run build:check` | Fail if any generated file is stale |
| `npm run typecheck` | Check `src/`, `scripts/` and `tests/` with `tsc` |
| `npm test` | Run `node --test "tests/*.test.mts"` |
| `npm run test:browser` | Run the player, guided and scene verifier browser suites |
| `npm run check:scene -- path/to/scene.html` | [Check a local scene](docs/check-scene.md) at three viewport sizes |
| `npm run test:portability` | Run the workspace portability suite |
| `npm run check` | `typecheck` + `build:check` + `test` |

`src/` is the source of truth. `studio.mjs`, `template/studio/player/*.js` and `examples/*.js` are portable outputs checked in so a plain checkout works offline, without npm or a network connection. Edit the TypeScript source, then run `npm run build`; never edit a generated file by hand. CI runs `npm run build:check` to catch stale outputs.

```text
src/cli/        CLI: arguments, create, doctor, manifest, template substitution
src/player/     Browser player: mount, clock, controls, keyboard, lifecycle
src/guided/     Guided engine, progress snapshots, validation and prompt panel
src/examples/   Demo scenes and the typed player API they use
scripts/        build.mts: esbuild targets and the --check mode
tests/          Node .mts tests, browser checks and portability checks
template/       Files copied into a new workspace
examples/       Demo pages; their .js files are generated from src/examples
```

The browser files stay classic scripts so a workspace can load them with plain `<script>` tags. `guided.js` and `motion.js` also keep a CommonJS export for the Node tests, which is why `package.json` has no `"type": "module"`: `.js` stays CommonJS while `.mts` tests and the `.mjs` CLI are ESM by extension.

The suite covers the CLI, templates, player, guided checkpoints, Markdown links and portability. Portability tests generate disposable workspaces in the system temporary directory. Browser checks need Chrome and Playwright:

```sh
npm run test:browser
STUDIO_REQUIRE_BROWSER=1 npm run test:portability
```

Set `STUDIO_PLAYWRIGHT` to an absolute Playwright module path if it is installed elsewhere. Set `STUDIO_REQUIRE_BROWSER=1` to fail instead of skipping when the portability suite cannot launch a browser.

CI runs three tiers: documentation-only pull requests validate Markdown links and run the workspace generator tests (template Markdown ships to creators); code pull requests install from the lockfile, then run the type check, the bundle check and the Node suite on Linux plus the Chrome checks; pushes to `main` and manual runs also include Windows. Run the documentation tier locally with `node --test tests/docs.test.mts tests/create.test.mts`. Screenshots go into a fresh directory under `build/`.

The generator copies an explicit list of files from [`template/`](template/). When changing that list, update `src/cli/manifest.ts`, regenerate `studio.mjs` with `npm run build`, and update the independent expected list in the tests together.

Only contributors need `npm ci`. The bundled `studio.mjs` and the generated workspaces have no runtime dependencies, so creating and opening a project stays offline.

See [Design principles](PHILOSOPHY.md) for the thinking behind Studio.
