# 2. Understand the player

[All guides](README.md) · [Previous: Your first scene](first-scene.md) · **Studio 0.4**

When you press the right arrow, should the animation jump forward five seconds, or should the selected point move a little to the right? Both are useful. The answer depends on **who owns the input**.

## The player and the scene

The **player** manages time, transport controls, fullscreen and motion preferences. The **scene** owns the objects on screen, their relationships and the gestures that change them.

```mermaid
flowchart TD
    Person["Participant"] -->|Play, seek, reset| Player["Studio player"]
    Person -->|Drag or select| Scene["Scene"]
    Player -->|Time and motion preference| Scene
    Player -->|Resize or reset| Scene
    Scene --> Renderer{"How is the scene drawn?"}
    Renderer --> SVG["SVG: diagrams"]
    Renderer --> Canvas["Canvas 2D: illustrations"]
    Renderer --> DOM["HTML: controls and text"]
    Renderer --> WebGL["WebGL: spatial scenes"]
```

The [first tutorial](first-scene.md) uses an SVG. The [animation example](../examples/animation.html) uses Canvas. Both respond to the same call: `draw(seconds, { reducedMotion })`. A WebGL scene can use that contract too, provided the project supplies its renderer and dependencies.

## Choose a mode

Ask what changes the picture when the participant leaves the device alone.

```mermaid
flowchart TD
    A{"Does the scene advance on a clock?"}
    A -->|No| I["interactive: the participant drives"]
    A -->|Yes| B{"Should playback stop for input?"}
    B -->|No| T["animation: the timeline drives"]
    B -->|Yes| G["animation with guided checkpoints"]
```

### Interactive mode

Open the [Arabic coordinate grid](../examples/interactive.html). Drag the point, then use its arrow keys. The scene decides how far the point moves. The player offers reset and fullscreen, leaving pointer gestures to the scene.

```text
┌──────────────────────────────────┐
│               ↑                  │
│               │      ●           │
│    ───────────┼────────────→     │
│               │                  │
│               │         [↺] [⛶]  │
└──────────────────────────────────┘
```

For a minimal example, take the stage and player imports from the first tutorial. Replace the SVG with `<button id="count">Count: 0</button>` and replace the scene script with:

```js
const button = document.querySelector('#count');
let count = 0;
function render() {
  button.textContent = `Count: ${count}`;
}
button.addEventListener('click', () => {
  count += 1;
  render();
});

window.player = Studio.mount(document.querySelector('#stage'), {
  reset() {
    count = 0;
    render();
  }
}, { mode: 'interactive' });
```

Click twice, then press Reset. The browser gives the button keyboard activation. The scene knows what zero means. The player only needs to call `reset()`.

### Animation mode

An animation supplies a positive, finite duration in seconds and a drawing function. The player requests the current frame on playback and whenever the position changes.

```mermaid
sequenceDiagram
    actor P as Participant
    participant U as Player
    participant S as Scene
    P->>U: Play
    loop While playing
        U->>U: Advance time
        U->>S: draw(time, motion settings)
    end
    P->>U: Pause and seek to 4 seconds
    U->>S: draw(4, motion settings)
    S-->>P: Triangle with area 4
```

Draw from the requested time rather than counting frames. Keep a single playback clock. A second animation loop inside the scene can keep moving after the player pauses.

## Layer the controls over the artwork

The stage is the full area available to the scene. A toolbar in normal document flow reduces that area. An overlay can fade out without resizing the picture or shifting a touch target.

```text
Reserved toolbar                 Overlay controls
┌────────────────────────┐       ┌────────────────────────┐
│                        │       │                        │
│        Artwork         │       │        Artwork         │
│                        │       │                        │
├────────────────────────┤       │  ╭──────────────────╮  │
│ ▶ ━━━━━━━━━━━━━━━    ⛶ │       │  │ ▶ ━━━━━━━━━━━  ⛶ │  │
└────────────────────────┘       └──╰──────────────────╯──┘
```

During animation playback, idle controls hide after approximately two seconds. Keyboard focus keeps controls available. Touch the stage to reveal hidden controls without pausing. Pausing brings them back. Interactive scenes keep a compact pair of controls visible.

An overlay still occupies pixels. Keep important labels and drag endpoints out of its way. Check the whole viewport with controls visible and hidden; a screenshot of the canvas alone cannot reveal an obstructed button.

### Think in layers

This is a picture of responsibilities, from the participant down to the data. Only create the elements your experience needs.

```text
                Participant
                     ↓
 ┌─────────────────────────────────────────┐
 │ Transport: play, seek, reset, fullscreen│
 ├─────────────────────────────────────────┤
 │ Guided prompts and feedback              │
 ├─────────────────────────────────────────┤
 │ Essential text and optional captions   │
 ├─────────────────────────────────────────┤
 │ Scene input: select, drag, measure      │
 ├─────────────────────────────────────────┤
 │ Artwork: objects, labels, camera        │
 ├─────────────────────────────────────────┤
 │ Model: geometry, quantities, rules      │
 └─────────────────────────────────────────┘
```

For example, the triangle's height drives both the picture and the area label. That label belongs to the scene. An optional transcription of a spoken explanation would belong to a caption layer. Studio 0.4 leaves captions to the project.

## Player reference

```js
const player = Studio.mount(root, scene, {
  mode: 'animation',
  motion: 'auto',
  labels: { play: 'Play', reset: 'Start over' }
});
```

`root` is the stage element. Give it a size and a positioning context. Load the stylesheet and classic script before calling `mount`. For guided experiences, also load `guided.css`, `guided.js` and `guided-panel.js` before `player.js`. Use explicit `mode` values for clarity. `player.js`, `guided.js` and `guided-panel.js` are portable classic scripts generated from the TypeScript sources in `src/player/` and `src/guided/`. A project workspace ships them as-is; in the Studio repository, edit the TypeScript and run `npm run build`.

| Scene member | When to supply it |
| --- | --- |
| `duration` | Required for animation. Use seconds. |
| `draw(seconds, { reducedMotion })` | Required for animation. Render the requested frame. |
| `reset()` | Optional in either mode. Restore scene-owned values and refresh interactive content. |
| `resize(width, height)` | Optional in either mode. Recalculate layout or canvas resolution when the stage changes size. |
| `beginInteraction(checkpoint, done)` | Optional with `guided`. Hand scene input to the participant until `done()` is called; return a cleanup function. |

| Player member | Behavior |
| --- | --- |
| `play()` / `pause()` | Start or stop an animation. Play from the end restarts it. |
| `seek(seconds)` | Clamp to the animation range and redraw. Call `pause()` first to hold a frame. With `guided`, checkpoint rules can stop a forward seek earlier. |
| `time` / `playing` | Read the current time and playback status. |
| `reset()` | Pause, return to zero and invoke the scene reset hook. |
| `destroy()` | Release player listeners, observers and controls. Dispose of listeners and resources created by your scene separately. |

With `guided`, the player also exposes `pacing` and `setPacing(value)`, the `checkpoints` snapshot, `canContinue` and `active`, plus `continue()`, `retry()`, `replay()`, `submit(index)`, `reveal()` and `complete()`. The [guided experiences guide](checkpoints.md) walks through them.

`motion: 'auto'` follows the device preference. `'smooth'` and `'reduced'` override it. The scene chooses how to simplify movement. Keep the same duration and important positions so that the explanation still makes sense.

### Keyboard shortcuts

With focus on the stage:

| Key | Animation | Interactive |
| --- | --- | --- |
| Space | Play or pause | Scene-defined |
| Left / Right | Seek five seconds | Scene-defined |
| Home / End | Beginning or end | Scene-defined |
| R / F | Reset / fullscreen | Reset / fullscreen |
| M | Cycle motion settings | Scene-defined |

Focused controls keep their own keys. A scene that handles a navigation key should call `event.preventDefault()` for that event. Provide a keyboard path for every drag operation and a visible focus indicator. Test once with the mouse set aside.

## Common integration mistakes

| What you see | What to inspect |
| --- | --- |
| A draggable point also moves the timeline | Check focusability and whether the scene handled the key before it bubbled. |
| A point drifts away from the pointer after resizing | Convert viewport coordinates into the scene's coordinate system using the current bounds or SVG transform. |
| The scene still moves while paused | Check for an independent timer, CSS animation or simulation loop. |
| Fullscreen works on one device only | Test a user-initiated click and check browser and embedding permissions. |

[Next: Design a guided experience →](checkpoints.md)
