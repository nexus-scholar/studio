# Studio guides

Imagine a triangle on a screen. Its base stays fixed while the top vertex rises. You want someone to **watch** the shape change, **predict** what doubling its height will do, then **move** the vertex themselves.

Who draws the triangle? Who decides when to stop? If someone rewinds, should their answer disappear?

This guide follows that one example from a blank folder to a guided experience. Along the way, you'll see which decisions belong to the creator, the scene and the player.

| Guide | What you'll learn | Status |
| --- | --- | --- |
| [1. Your first scene](first-scene.md) | Create a project, animate an SVG and inspect a frame | Available since 0.3 |
| [2. The player](player.md) | Connect playback, controls, motion preferences and direct manipulation | Available since 0.3 |
| [3. Guided experiences](checkpoints.md) | Design pauses, responses and hands-on interactions | Guided runtime since 0.3 |
| [4. Inside the runtime](runtime.md) | Reason about progress, navigation and input ownership | Guided runtime since 0.3 |

> [!NOTE]
> The player supports animation, direct interaction and guided checkpoints. The [guided triangle demo](../examples/guided.html) shows all three checkpoint kinds. The [design reference](guided-experiences.md) records their exact behavior and acceptance criteria. Continuous playback for export, audio synchronization and caption tracks remain deferred.

## From idea to experience

Studio has two jobs. The **generator** creates an independent workspace. The **browser player** inside that workspace presents what you build. You can use the included OpenCode skills for planning, illustration and review, or work directly in HTML and JavaScript.

```mermaid
flowchart TD
    Idea["Creator: what should someone discover?"] --> Plan["Plan a scene"]
    Plan --> Brief["Project brief"]
    CLI["Studio CLI"] --> Workspace["Independent workspace"]
    Workspace --> Skills["Optional creative skills"]
    Skills -.-> Plan
    Brief --> Scene["Scene: drawing, data and gestures"]
    Art["Project artwork"] --> Scene
    Workspace --> Player["Local browser player"]
    Scene --> Page["Offline experience"]
    Player --> Page
```

For the triangle, the brief might be a single sentence: “After exploring the figure, explain why doubling the height doubles the area when the base stays fixed.” That sentence tells you which values to display, which point should move and which question to ask.

## What a workspace inherits

Each `create` command copies a versioned set of files. The copy belongs to the new project. Editing a local player or updating the generator leaves earlier projects alone.

```mermaid
flowchart TD
    Template["Studio 0.4 template"] --> A["Geometry workspace"]
    Template --> B["Museum workspace"]
    Template --> C["Product workspace"]
    A --> A1["Local player + triangle scene"]
    B --> B1["Local player + artifact viewer"]
    C --> C1["Local player + assembly diagram"]
```

The three projects can have different languages, visual identities and interaction rules. They start with empty asset and content folders. No other project's artwork, recordings, history or permissions travel with them.

## Where work lives

```text
geometry/
├── README.md               Start here when you reopen the project
├── AGENTS.md               Instructions for assistants
├── PROJECT.md              Audience, purpose, language and permissions
├── docs/STATE.md           Decisions, evidence and next action
├── .opencode/
│   ├── skills/             Setup, planning, asset creation and review
│   └── agents/             Optional editorial reviewer
├── studio/
│   ├── player/
│   │   ├── player.js       Browser controls and playback
│   │   ├── player.css      Control layout and appearance
│   │   ├── guided.js       Checkpoint rules, pacing and progress
│   │   ├── guided-panel.js Checkpoint prompt panel
│   │   └── guided.css      Panel layout and appearance
│   └── version.json        Template version and file list
├── assets/                 Your original or approved material
└── content/                Your HTML, scripts and scenes
```

## Inside the Studio repository

These guides describe a generated workspace. The Studio checkout also contains the TypeScript sources, the build pipeline and the test suite:

```text
src/            strict TypeScript sources
scripts/        build.mts: esbuild targets for the portable outputs
tests/          Node .mts tests, browser checks and portability checks
template/       files copied into a new workspace
examples/       demo pages; their scripts are generated from src/examples
studio.mjs      checked-in CLI bundle
```

`src/` is the source of truth. `studio.mjs`, `template/studio/player/*.js` and `examples/*.js` are checked-in outputs so a plain checkout works offline. Edit the TypeScript, then run `npm run build`; `npm run build:check` catches stale outputs. See [Development](../README.md#development) for the commands.

If you want to change the triangle's color, edit the scene. If you want every new project to receive a player improvement, change the TypeScript source under `src/`, rebuild the portable player, and test a newly generated workspace. Keeping that distinction clear makes it easier to reproduce a published experience later.

## Choose a starting point

- **I want to see it first.** Download the repository and open [the animation](../examples/animation.html), [the interactive grid](../examples/interactive.html) or [the guided triangle](../examples/guided.html) in a browser. The pages load classic scripts generated from `src/examples/`; keep the neighboring files together.
- **I have a project in mind.** Start with the [first scene tutorial](first-scene.md). You need Node.js 24 to generate a project and a browser to view it.
- **I'm evaluating the architecture.** Read [the player contract](player.md), then [the runtime diagrams](runtime.md) and [design principles](../PHILOSOPHY.md).

[Next: Build your first scene →](first-scene.md)
