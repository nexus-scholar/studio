# Guided experiences

[All guides](README.md) · [Illustrated walkthrough](checkpoints.md) · [Runtime diagrams](runtime.md)

**Delivered in Studio 0.3.** This document specifies the guided behavior implemented by `src/guided/` (`engine`, `progress`, `snapshots`, `validation` and `panel`) and the player integration. The shipped `guided.js` and `guided-panel.js` are generated classic scripts. Items still deferred are marked as future work below.

Guided experiences add checkpoints to a seekable animation. Projects supply prompts, visual content and localized labels. A course might label its pacing choices “Student” and “Classroom”; a product demonstration might use “Explore” and “Presentation”. These labels never drive player logic.

## Mounting an experience

`Studio.mount(root, scene, options)` keeps the existing `animation` and `interactive` modes. Only `animation` has a timeline. Omitting `guided` preserves 0.2 behavior, including free seeking. A future `continuous` policy for automated playback and export is outside 0.3.

```js
Studio.mount(root, scene, {
  mode: 'animation',
  guided: {
    pacing: 'selfPaced',
    checkpoints: [
      { at: 2, kind: 'pause', prompt: 'The base stays 4. Area = ½ × base × height.' },
      { at: 4, kind: 'response', prompt: 'The height doubles from 2 to 4. What happens to the area?',
        options: ['It stays 4', 'It doubles to 8', 'It quadruples to 16'], expectedIndex: 1 },
      { at: 6, kind: 'interaction', prompt: 'Move the apex until the area is 6.' }
    ]
  }
});
```

Each checkpoint has a finite `at` in seconds between 0 and `scene.duration` inclusive, a `kind`, a plain-text `prompt` and an optional `required` flag (default `true`). Reject invalid configurations at mount with `TypeError`. Open checkpoints one at a time in chronological order, preserving array order for ties.

| Kind | Completion |
| --- | --- |
| `pause` | Continue acknowledges the prompt. An external task can use this while the participant works away from the screen. |
| `response` | Show at least two text options. Compare the submitted choice with the zero-based `expectedIndex`. Record the response and attempt count. Optional `explain` supplies feedback. |
| `interaction` | Hand input to the scene until it signals completion. Without the hook, treat the prompt as an informational pause. |

`scene.beginInteraction(checkpoint, done)` may return a cleanup function. The scene calls `done()` when its condition is met. Run cleanup once on close, including seek, reset or destroy. Ignore late completion callbacks after close.

## Pacing

| Behavior | `selfPaced` (default) | `presenterLed` |
| --- | --- | --- |
| Control | Participant | Presenter |
| Continue | Available for pauses, optional checkpoints and resolved requirements | Always available |
| Response feedback | Check on submit; allow retry after a mismatch | Manual reveal of the expected response without fabricating a participant choice |
| Forward seek | Stop at the earliest unresolved required checkpoint | Unrestricted |

Both policies pause during playback. `setPacing(value)` pauses, preserves progress and updates the open panel in place. Switching to `selfPaced` applies requirements from the current time onward. Switching to `presenterLed` releases restrictions. A manual reveal resolves the checkpoint. The host owns the pacing selector and reads the `pacing` getter.

## State and navigation

| State | Owner | Contents |
| --- | --- | --- |
| Visual time | Player | Position in seconds |
| Simulation | Scene | Manipulated geometry, sliders and other scene values |
| Progress | Player | Checkpoint status, responses, attempts and match results |

The `checkpoints` getter returns a snapshot of progress. No accounts, storage, scoring or analytics are required. Reloading discards progress.

`scene.draw(t, { reducedMotion })` must reproduce the same frame for the same inputs. An open interaction can render simulation state instead. On close, redraw the timeline frame. Opening an interaction preserves simulation state unless `resetsSimulation: true` is set. Moving an object never advances time.

| Action | Result |
| --- | --- |
| Play | Stop exactly at the first incomplete checkpoint crossed, even on a long frame. Check time zero on first Play and the final checkpoint before ending. |
| Continue | Open the next checkpoint at the same time first. Otherwise resume only if playback opened the panel. After a seek or retry, remain paused. Play with a panel open follows the same eligibility rules. |
| Seek forward | Apply the pacing rule to the entire interval including the current position and target. Open the blocking checkpoint. Keep the slider range at the full duration. |
| Seek backward | Close the panel and move to the target without opening a checkpoint or clearing progress. A required checkpoint exactly at the new position must still be honored on Play. |
| `replay()` or Play at the end | Return to zero and play. Completed checkpoints stay complete. |
| `retry()` | Return to the last submitted response and clear that choice for another attempt. Preserve attempt history, other checkpoints and simulation state. |
| `reset()` | Close the panel, clear progress, call `scene.reset()` once and pause at zero. |
| `destroy()` | Close any interaction, remove controls and listeners, and restore focus as in the base player. |

Seeking alone never records a response. A forward seek while blocked stays at the same checkpoint; a backward seek can leave it unresolved. A nonblocking seek does not open a panel. Required checkpoints can interrupt scrubbing, so the controls must show why playback stopped.

## Input and accessibility

- Keep controls visible while paused or at a checkpoint. Keep the compact panel before the transport controls in DOM order. Allow internal scrolling on small screens and leave the manipulation area reachable.
- Announce the prompt politely. Preserve focus on automatic stops. On explicit seek to a checkpoint or retry, focus its heading. If a pacing change removes the focused control, return focus to the heading. On close, return panel focus to the stage.
- Keep native keys on form fields, sliders and editable controls. Ignore handled events and text composition. Space and arrows inside the panel never operate the timeline. While a scene interaction owns focus, suspend timeline shortcuts there.
- Keep pointer capture with the scene. Provide keyboard alternatives to dragging. Never put a full-screen input blocker over the scene. A touch that reveals controls must not pause playback.
- Use `labels` for localized controls. Give icons accessible names and express outcomes in text as well as color. Instructions must remain visible with captions and sound disabled. Audio synchronization and caption tracks are deferred.

## Worked example

An eight-second animation shows a triangle with base 4, height `h(t) = 1 + t/4` and area `2h`. At four seconds the height is 2 and the area is 4. The response asks about a hypothetical doubling. At six seconds the height is 2.5 and the area is 5. The participant drags the apex or uses arrow keys until `|2h − 6| ≤ 0.05`, then the scene calls `done()`. After Continue, the timeline resumes and reaches height 3 and area 6 at eight seconds.

## Acceptance checks

1. Cross checkpoints at 2 and 4 seconds. Each opens once at the exact timestamp. Test a long frame, tied timestamps, zero and duration separately.
2. Continue from playback resumes; Continue after a seek stays paused. A required pause can always be acknowledged.
3. Seek from 0 to 6 across a required response at 4. Expect 4 in `selfPaced` and 6 in `presenterLed`. Test slider, keyboard and API paths.
4. Rewind after a response. Verify the choice remains, completed prompts stay closed and the frame matches a fresh draw at the same time.
5. Replay preserves progress. Reset clears it and calls the scene reset hook exactly once.
6. Submit a mismatch, retry and match. Check attempt count, Continue eligibility and preservation of earlier progress.
7. Switch pacing with a panel open. Verify Continue eligibility, manual reveal, focus and the absence of invented responses.
8. Move the apex by keyboard and touch. Verify time stays at 6, neither endpoint is obscured and timeline shortcuts return after close.
9. Check Tab order, live announcements, focus restoration and Space on an option. Verify a scene-handled key never triggers a second action.
10. With reduced motion, RTL labels, no audio and no captions, verify identical stop times, legible instructions and reachable controls on both phone orientations.
11. Seek away, reset and destroy during separate interactions. Check cleanup once per interaction and ignore stale `done()` calls.
12. Run the 0.2 regression suite without `guided`.

The engine unit tests, guided browser checks and workspace portability tests cover these checks where practical. Physical devices, screen readers and real participants still need manual testing.

## Decisions still deferred

Evaluate track markers, placement hints from the scene, reset confirmation, feedback timing and retrying older responses. Validate focus behavior with a screen reader before claiming accessibility support.
