# 3. Design a guided experience

[All guides](README.md) · [Previous: The player](player.md) · [Next: Inside the runtime](runtime.md)

> [!IMPORTANT]
> **Implemented in Studio 0.3.** The snippets on this page match the guided API in the generated `studio/player/guided.js` (source: `src/guided/`). Open the [guided triangle demo](../examples/guided.html) for working code. Continuous playback for export, audio synchronization and caption tracks remain deferred.

A guided experience gives the participant control at deliberate moments. Imagine watching the triangle rise, deciding what its area will become and then moving the apex yourself. Once you finish, the animation picks up where it stopped.

## Two ways to measure duration

The triangle has eight seconds of authored motion. Someone might spend a minute thinking about the response and another minute exploring the figure. The timeline still ends at eight seconds.

```text
Animation time
0 s ───────── 2 s ───────── 4 s ───────── 6 s ───────── 8 s
               ◆             ◆             ◆
             Pause        Response     Interaction
               │             │             │
Elapsed time   │             │             │
             Observe       Think         Drag
             Discuss       Submit        Adjust
               │           Retry         Complete
               ▼             ▼             ▼
            Continue      Continue      Continue
```

This is why a checkpoint needs a position and a completion rule. A fixed delay alone cannot tell when someone is ready.

## Author the sequence

Start with the [triangle scene](first-scene.md). The animation keeps its original `draw` function. A `guided` object describes where the player should pause and who controls progression.

```js
const guided = {
  pacing: 'selfPaced',
  checkpoints: [
    {
      at: 2,
      kind: 'pause',
      prompt: 'The base stays 4. Watch how the perpendicular height changes.'
    },
    {
      at: 4,
      kind: 'response',
      prompt: 'The height is 2. If it doubles to 4, what happens to the area?',
      options: ['It stays 4', 'It doubles to 8', 'It quadruples to 16'],
      expectedIndex: 1,
      explain: 'With a fixed base of 4, the area is twice the height.'
    },
    {
      at: 6,
      kind: 'interaction',
      prompt: 'Drag the apex or use the arrow keys to make the area 6.'
    }
  ]
};

const player = Studio.mount(root, scene, { mode: 'animation', guided });
```

Each `at` is a position in seconds. Each `kind` says how the participant can proceed. Each `prompt` is visible text. A checkpoint is required by default; set `required: false` to allow skipping in self-paced use.

## Pause: make room for observation

```mermaid
flowchart LR
    A["Play to 2 s"] --> B["Freeze the frame"]
    B --> C["Read or discuss"]
    C --> D["Continue"]
    D --> E["Resume from 2 s"]
```

Use a pause when the participant needs time to look, talk, take notes or complete an external task. A required pause is satisfied by acknowledging it. The player cannot tell whether someone actually wrote in a notebook.

**Design question:** What should the participant notice before the next frame? “Compare the base with the height” gives a clearer task than “Observe carefully.”

## Response: ask for a decision

At four seconds, the base is 4, the height is 2 and the area is 4. The participant is asked to imagine a change before manipulating anything.

```text
┌──────────────────────────────────────────┐
│ If the height doubles, what happens      │
│ to the area?                             │
│                    ●                     │
│                   /│\                    │
│                  / │ \  2                │
│                 /__│__\                  │
│                    4                     │
│ ○ Stays 4   ○ Doubles to 8   ○ Becomes 16│
│                               [Submit]   │
└──────────────────────────────────────────┘
```

```mermaid
flowchart TD
    Prompt["Show the options"] --> Submit["Submit a choice"]
    Submit --> Record["Record the attempt"]
    Record --> Match{"Matches expectedIndex?"}
    Match -->|Yes| Complete["Enable Continue"]
    Match -->|No| Feedback["Offer feedback and retry"]
    Feedback --> Retry["Clear this choice only"]
    Retry --> Prompt
    Complete --> Resume["Continue"]
```

Here `expectedIndex: 1` selects the **second** option. With a fixed base, doubling the height doubles the area. The option “It quadruples” gives you a useful follow-up: what would happen if both the base and the height doubled?

The initial response design assumes one expected choice. A preference such as “Which color do you like?” has no expected answer. Use a scene-owned selection for that case instead of grading a preference.

## Interaction: let the participant change the scene

At six seconds the current height is 2.5. The participant can raise the apex until the area reaches 6.

```text
   Height 2.5          Height 2.7          Height 3
                                                ●
                           ●                   /│\
       ●                  /│\                 / │ \
      /│\                / │ \               /  │  \
     /_│_\              /__│__\             /___│___\
    Area 5              Area 5.4             Area 6 ✓
```

The scene owns the geometry. The player owns the pause. A callback connects them.

```mermaid
sequenceDiagram
    actor U as Participant
    participant P as Player
    participant S as Scene
    P->>S: draw(6, settings)
    P->>P: Pause and show the prompt
    P->>S: beginInteraction(checkpoint, done)
    S-->>P: Return a cleanup function
    loop Until the target is reached
        U->>S: Drag or press an arrow key
        S->>S: Update height, area and labels
    end
    S->>P: done()
    P-->>U: Enable Continue
    U->>P: Continue
    P->>S: Run cleanup once
    P->>S: Redraw the timeline frame
```

An illustrative scene hook could look like this:

```js
scene.beginInteraction = (checkpoint, done) => {
  // These two helpers belong to this example's scene.
  const disconnect = connectApexControls(height => {
    const area = 2 * height;
    renderTriangle(height, area);
    if (Math.abs(area - 6) <= 0.05) done();
  });

  return disconnect;
};
```

`connectApexControls` and `renderTriangle` are placeholders for project code. The first should support dragging and keyboard movement, call the supplied function with a height in model units, and return a function that removes its listeners. The tolerance makes the target reachable without requiring an exact floating-point match.

> [!TIP]
> Check the transition back to authored motion. At 6 seconds the participant may have reached an area of 6 while the authored frame still shows 5. The player redraws that frame on close. Plan a visible handoff, such as a label explaining that the original animation is resuming. If the jump is confusing, redesign the scene around a matching exit pose.

## Choose the pacing

```mermaid
flowchart TD
    Experience["One authored experience"] --> Self["selfPaced"]
    Experience --> Presenter["presenterLed"]
    Experience -.-> Future["continuous: future option"]
    Self --> A["Complete required checkpoints"]
    Presenter --> B["Discuss, reveal or skip"]
    Future -.-> C["Authored waits and outcomes for export"]
```

Both policies stop at checkpoints during normal playback. The difference is who may proceed.

| Situation | `selfPaced` | `presenterLed` |
| --- | --- | --- |
| A response is requested | Participant submits a choice | Presenter invites discussion |
| The choice differs from the expected one | Retry a required response | Reveal the expected response manually |
| Someone seeks past a requirement | Stop at the first unresolved requirement | Go to the requested time |
| The group is ready to move on | Resolve the requirement first | Continue at any time |

A presenter can reveal an answer without creating a fictitious participant response. Switching pacing pauses playback and keeps progress. Previously passed checkpoints do not pull the timeline backward.

### Let each project name its controls

| Project | Self-paced label | Presenter-led label | Example interaction |
| --- | --- | --- | --- |
| Mathematics | Student | Classroom | Move a triangle vertex |
| Product demonstration | Explore | Presentation | Rotate an assembly |
| Museum | Visitor | Guided tour | Locate a feature on an artifact |
| Training | Practice | Instructor | Set an instrument to a target value |

The API describes behavior. The project supplies the words its audience recognizes.

## Plan a complete experience

Consider a room whose floor needs replacing. Start with a detailed illustration. As the camera rises, the furniture recedes and the same four floor corners become a rectangle. The participant experiences the act of choosing relevant information before anyone names it.

```mermaid
flowchart TD
    A["Enter the room"] --> B["Pause: what needs replacing?"]
    B --> C["Response: identify the quantity needed"]
    C --> D["Reveal other rooms with different dimensions"]
    D --> E["Camera rises to an overhead plan"]
    E --> F["Furniture fades; floor boundaries remain"]
    F --> G["Interaction: measure two adjacent sides"]
    G --> H["Response: choose the calculation"]
    H --> I["Show a calibrated square-metre grid"]
    I --> J["Pause: record the method"]
    J --> K["Interaction: try a different room"]
```

Here's one possible timeline. The timestamps are planning estimates, independent of discussion time.

| Time | Kind | Prompt or task |
| --- | --- | --- |
| 15 s | Pause | Which surface needs replacing? |
| 23 s | Response | Which quantity tells us how much surface to cover? |
| 42 s | Pause | Would removing the desks change the floor area? |
| 55 s | Interaction | Measure two adjacent sides with the tape. |
| 75 s | Response | Which operation produces the area? |
| 92 s | Pause | Write down the inputs, operation and result. |
| 110 s | Interaction | Apply the method to a room with new dimensions. |

The details matter. Measuring opposite sides of a rectangle repeats one dimension. Show that relationship and let the participant try another side. Fade the real tile texture before drawing square metres so that small ceramic tiles cannot be mistaken for units of area.

This is an example of a project-specific teaching decision. A generic player only needs to receive `done()` when the scene's completion condition is met.

[Next: Trace the runtime and navigation rules →](runtime.md)
