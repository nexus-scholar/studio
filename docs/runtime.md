# 4. Inside the runtime

[All guides](README.md) · [Previous: Guided experiences](checkpoints.md) · [Design reference](guided-experiences.md)

> [!NOTE]
> This chapter explains the **delivered 0.3 behavior**, unchanged through 0.5. The module boundaries and pseudocode are illustrative; for the public API, see [the player](player.md).

Suppose a participant answers a question, moves a triangle's apex and rewinds to check the original figure. You want the earlier frame to look exactly as it did before. You also want the participant's answer and their last manipulation to survive. A single playback position can't tell you all three things.

## Separate time, simulation and progress

```mermaid
flowchart TD
    E["Guided experience"] --> T["Visual time · player"]
    E --> S["Simulation · scene"]
    E --> P["Progress · player"]
    T --> T1["6 seconds, paused"]
    S --> S1["Base 4, manipulated height 3"]
    P --> P1["Second option chosen in two attempts"]
    P --> P2["Interaction completed"]
```

The screen is a view of these values. While the timeline owns the figure, draw the authored pose at the requested time. While the interaction owns it, draw the manipulated pose. Closing the interaction returns the picture to the timeline; stored simulation values can still be available on a later visit.

| Action | Visual time | Simulation | Progress |
| --- | --- | --- | --- |
| Pause | Hold | Keep | Keep |
| Seek or rewind | Move to allowed time | Keep | Keep |
| Drag | Hold | Update geometry | May complete an interaction |
| Submit | Hold | Keep | Record choice and attempt |
| Retry | Return to last submitted prompt | Keep | Clear that choice; keep attempts |
| Replay | Start at zero | Keep | Keep completed checkpoints |
| Reset | Zero, paused | Call `scene.reset()` | Clear |

An interaction may explicitly request `resetsSimulation: true` when it opens. Progress lives in memory for this design; reloading the document starts fresh.

## Model one active phase

It should be possible to answer “What happens if I press Play now?” without guessing which combination of flags is active.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Playing: Play
    Playing --> Paused: Pause
    Paused --> Playing: Play
    Playing --> Checkpoint: Reach a stop
    Paused --> Checkpoint: Seek reaches a requirement
    state Checkpoint {
        [*] --> Prompt
        Prompt --> Responding: Response
        Prompt --> Interacting: Interaction
        Prompt --> Dismissible: Pause or skip allowed
        Responding --> Responding: Retry
        Responding --> Dismissible: Expected choice
        Interacting --> Dismissible: done()
    }
    Checkpoint --> Playing: Continue after playback
    Checkpoint --> Paused: Continue after seek or retry
    Playing --> Finished: End
    Finished --> Playing: Replay
    Finished --> Ready: Reset
```

The diagram shows the usual path. Reset, seek, pacing changes and destruction also need explicit handling from intermediate phases. In particular, a participant may rewind in the middle of a drag. Release the interaction's listeners and pointer capture before drawing the earlier frame.

A small internal record can describe the active checkpoint:

```js
const active = {
  phase: 'checkpoint',
  index: 2,
  resumeOnContinue: true
};
```

The last field records **how the panel opened**. Continue after regular playback resumes motion. Continue after a deliberate seek or retry leaves the player paused, giving the participant time to inspect the frame.

## Detect a crossing

At 60 frames per second a browser might draw at 3.983 seconds and then at 4.002. Testing `time === 4` would miss the checkpoint entirely.

```text
Previous frame         Checkpoint         Requested frame
   3.983 s                4.000 s              4.002 s
      ├─────────────────────◆────────────────────┤
                            ↑
                  Draw here and pause
```

For a forward playback step, search for the earliest incomplete checkpoint in the interval. The following pseudocode assumes a stable sort by timestamp:

```js
function firstCrossing(checkpoints, from, to, isComplete) {
  return checkpoints.find(checkpoint =>
    checkpoint.at > from &&
    checkpoint.at <= to &&
    !isComplete(checkpoint)
  );
}
```

This helper deliberately excludes the starting instant. The caller must handle four boundary cases:

1. **Zero:** open a checkpoint at zero on first Play.
2. **Tied positions:** open the next checkpoint at the same timestamp before advancing, preserving author order.
3. **Resume:** honor an unresolved requirement at the current position, including after a rewind. Completed prompts stay closed.
4. **End:** handle the final checkpoint before declaring playback finished.

Use the same rules for normal and reduced motion. A drawing can show fewer poses without changing the positions of the checkpoints.

## Resolve a seek

During playback, both pacing policies stop for prompts. During a forward seek, only unresolved **required** checkpoints restrict self-paced navigation.

```text
                 Required             Required
Time   0────5───────◆────────────────────◆────────28──30
                   10                   20

Requested   5 ───────────────────────────────────► 28
selfPaced   5 ─────►10     Complete this requirement first
presenterLed
            5 ───────────────────────────────────► 28
Rewind      5 ◄─────────────────────────────────── 28
```

```mermaid
flowchart TD
    Seek["Requested position"] --> Back{"Moving backward?"}
    Back -->|Yes| Free["Close the panel and seek freely"]
    Back -->|No| Policy{"Self-paced?"}
    Policy -->|No| Free
    Policy -->|Yes| Gate{"Unresolved requirement from current time through target?"}
    Gate -->|No| Free
    Gate -->|Yes| Stop["Stop at the earliest requirement"]
    Stop --> Panel["Open or retain its panel"]
```

The slider, keyboard shortcuts and `seek()` should all call the same resolver. Otherwise someone might get stuck on a slider while a keyboard shortcut bypasses the requirement. Keep the full timeline visible and explain why the handle stopped.

## Protect scene input and focus

Consider an interaction at six seconds. The apex has keyboard focus. The participant presses ArrowUp to increase its height. At that moment, the scene owns the key. The timeline must remain at six seconds.

| Event | Expected owner |
| --- | --- |
| Arrow on a focused point | Scene |
| Arrow on the seek slider | Native slider |
| Space on a response option | Response control |
| Arrow on the stage after the panel closes | Player |
| Pointer drag across the stage | Scene that captured the pointer |

Announce an automatic stop through a polite live region. Preserve the current focus during playback. For an explicit seek to a checkpoint or retry, focus the heading. Keep the panel before the transport in tab order and return focus to the stage when a focused panel closes.

An interaction can end through Continue, navigation, reset or destruction. Give each opening a distinct lifetime. Run its cleanup once and reject a delayed `done()` from a previous opening. A stale callback must never resolve a later checkpoint.

## A possible implementation

Keep the existing clock in the player. A small guided module could take the current state and requested time, then report where playback may go. This allows navigation tests to run without a browser.

```mermaid
flowchart TD
    Player["player.js · clock, controls, lifecycle"] <-->|Requested and allowed time| Guided["guided.js · checkpoint rules"]
    Guided --> Rules["Checkpoint order and pacing"]
    Guided --> Progress["Responses and progress"]
    Guided --> Panel["Accessible prompt panel"]
    Player -->|draw, resize, reset| Scene["Project scene"]
    Guided <-->|beginInteraction and done| Scene
    CSS["player.css"] --> Player
    GuidedCSS["guided.css"] --> Panel
```

The shipped `player.js`, `guided.js` and `guided-panel.js` are generated from `src/player/` (mount, clock, controls, keyboard, lifecycle) and `src/guided/` (engine, progress, snapshots, validation, panel). Edit the TypeScript modules and run `npm run build`; do not edit the bundles.

For instance, a test could request a seek from 2 to 8 with an unresolved requirement at 4. The expected result is time 4, paused, with the relevant checkpoint active. That rule should produce the same answer for an SVG, Canvas or WebGL scene.

### Implementation sequence

| Step | Deliverable | Evidence |
| --- | --- | --- |
| 1 | Validate checkpoints and track progress | Invalid options rejected; attempts survive retry |
| 2 | Resolve crossings and seeks | Tests for zero, ties, long frames, rewind and end |
| 3 | Render pauses and responses | Keyboard navigation, focus and RTL checks |
| 4 | Connect scene interactions | Drag, keyboard and cleanup tests |
| 5 | Switch pacing | No lost responses or retroactive jumps |
| 6 | Assemble the triangle experience | Complete it in both policies |
| 7 | Include it in generated workspaces | Move a project and run it offline |

The [acceptance checks](guided-experiences.md#acceptance-checks) define the behavior to verify before treating this as a working release. All seven steps are implemented in Studio 0.3 and covered by the engine unit tests, browser checks and workspace portability tests.

## Future media integration

An animation may have eight seconds of motion while a recording needs twelve seconds to explain it. If narration is added, the player will need to map media positions to visual time. Keeping this mapping at the player boundary lets the scene keep drawing in its own units.

```mermaid
flowchart TD
    Start["Playback"] --> Voice{"Narration available and enabled?"}
    Voice -->|Yes| Audio["Media clock"]
    Voice -->|No| Wall["Animation clock"]
    Audio --> Map["Map to visual time"]
    Wall --> Map
    Map --> Resolve["Resolve any checkpoint crossing"]
    Resolve --> Frame["Draw the allowed frame"]
    Resolve --> Captions["Update optional captions"]
    Resolve --> Stop{"Checkpoint open?"}
    Stop -->|Yes| Wait["Pause motion and narration"]
    Wait --> Continue["Continue from synchronized positions"]
    Stop -->|No| Next["Next playback step"]
```

Three constraints are worth preserving: captions and narration can be switched independently; essential instructions remain visible without either; and a failed audio track must leave a usable experience. This is a future integration sketch. Studio 0.3 supplies no narration or caption engine.

## From one source to several formats

```mermaid
flowchart TD
    Creator["Creator + optional skills"] --> Profile["Project brief"]
    Profile --> Definition["Scene, original assets and experience definition"]
    Definition --> Player["Player and scene renderer"]
    Player --> Browser["Interactive HTML · available today"]
    Player -.-> Guided["Guided presentation · since 0.3"]
    Player -.-> Export["Future production tools"]
    Export -.-> Film["Video"]
    Export -.-> Stills["Diagrams and stills"]
```

For a video, there is no participant to drag the apex or choose an answer. A creator would need to author a thinking interval, a demonstration of the drag and an outcome. A future `continuous` policy could play that route. A diagram might need just the frame at four seconds, with labels repositioned for print.

The reusable part is the model: base, height and area. The pacing, framing and controls depend on the audience and the medium.

## Verify a change

From the repository root with Node.js 24:

```sh
npm ci
npm run check
```

`npm run check` runs the type check, verifies the checked-in bundles are current and runs the `.mts` test suite. For browser checks, make Chrome available. Run `npm run test:browser` and `STUDIO_REQUIRE_BROWSER=1 npm run test:portability`. Set `STUDIO_PLAYWRIGHT` to an absolute module path if Playwright is installed elsewhere.

Browser simulation checks layout and input handling at several screen sizes. Test physical devices, assistive technology and real participants separately before drawing conclusions about usability.

[Back to the guides](README.md) · [Read the complete specification](guided-experiences.md)
