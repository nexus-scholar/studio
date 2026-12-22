# Guided learning (Studio 0.3 proposal)

**Status:** proposal for review. This change adds one design document; it does not
implement the player changes described here.

## Scope and assumptions

*Classroom* means one shared display with a teacher deciding the pace, possibly
several learners answering aloud. *Student* means one learner alone on one device.

This proposal covers checkpoint prompts, audience policy, navigation rules, state
separation and input ownership. It adds no accounts, networking, storage, scoring or
analytics. Audio, captions and media integration are out of scope (see
[Instructions, captions and audio](#instructions-captions-and-audio)). The guided
layer is opt-in: a project that does not pass `guided` keeps the 0.2 behavior.

## Baseline in 0.2

`Studio.mount(root, scene, options)` supports two modes:

- `animation`: `scene.duration`, deterministic `scene.draw(seconds, { reducedMotion })`,
  optional `scene.reset()` and `scene.resize(w, h)`. The player owns a seekable timeline.
- `interactive`: no timeline; `scene.reset()` and `scene.resize(w, h)`. The player adds
  reset and fullscreen controls and never intercepts scene gestures.

The returned API is `play()`, `pause()`, `seek(seconds)`, `reset()`, `destroy()`, with
`time` and `playing` getters. Keyboard shortcuts are Space, ArrowLeft/Right (±5 s),
Home/End, `r`, `f` and `m`; the seek slider keeps its native keys. 0.3 keeps these
contracts and adds `guided` to the mount options.

## Three kinds of state

| State | Owner | Examples | Changed by |
| --- | --- | --- | --- |
| Visual time `t` | Player | 0…duration | play, seek, rewind, replay, checkpoint clamp |
| Simulation `S` | Scene | dragged apex, slider value, constructed figure | learner input, `scene.reset()` |
| Learning `L` | Player | checkpoint status, response, attempts, audience | answering, retry, reset, mode switch |

Rules:

1. While the timeline is in control, `draw(t, …)` is deterministic: the same `t` and
   motion setting produce the same frame. Checkpoints must not change what `draw(t)`
   draws.
2. Seeking and replaying change `t` only. They never change `S` or `L`.
3. `retry` changes one checkpoint in `L` only.
4. `reset()` clears `L`, calls `scene.reset()` and sets `t = 0`, paused.
5. During an activity checkpoint the scene may draw `S`. That is a bounded exception:
   when the checkpoint closes, the player redraws `draw(t)`.

So a learner who rewinds to re-watch does not lose an answer, and a learner who drags
the figure does not silently move the timeline.

## Checkpoints

`guided` is one object:

```js
Studio.mount(root, scene, {
  mode: 'animation',
  guided: {
    audience: 'student',
    checkpoints: [
      { at: 2, kind: 'pause', prompt: 'Area = ½ × base × height. The base stays 4.' },
      { at: 4, kind: 'prediction', prompt: 'The height is 2. If it doubles, the area…',
        options: ['stays 4', 'doubles to 8', 'quadruples to 16'], answer: 1 },
      { at: 6, kind: 'activity', prompt: 'Drag the apex until the area is 6.' }
    ]
  }
});
```

Shared fields: `at` (seconds, `0 ≤ at ≤ duration`), `kind`, `prompt` (plain text) and
optional `required` (default `true`). `required` only gates in student mode, because
classroom always allows Continue. Invalid checkpoints fail at mount with a
`TypeError`, like other invalid mount options.

| Kind | Player behavior | Extra fields |
| --- | --- | --- |
| `pause` | Stops at `at`, shows the prompt and Continue. | none |
| `prediction` | Stops, shows the prompt and options. Records the choice. | `options` (2+ strings), `answer` (index), optional `explain` |
| `activity` | Stops, shows the prompt, hands control to the scene. | scene hook below, optional `resetsSimulation` |

Prediction is multiple choice in 0.3. Activity uses the only new scene method:

```js
scene.beginActivity(checkpoint, done) // optional; may return a cleanup function
```

The player calls it when an activity checkpoint opens. The scene sets up its
manipulation and calls `done()` when the learner succeeds; the returned cleanup runs
when the checkpoint closes for any reason (Continue, seek, reset, destroy). Without
`beginActivity`, an activity is informational: prompt plus Continue.

Checkpoints open one at a time, in `at` order; equal times use array order, and the
next one at the same time opens when Continue closes the previous. A checkpoint at 0
opens on the first Play, not on mount. A checkpoint at `duration` opens when playback
reaches the end.

## Classroom and student

| | Classroom | Student |
| --- | --- | --- |
| Who drives | Teacher | Learner |
| Continue | Always enabled | Disabled while a required checkpoint is unresolved |
| Prediction answer | Hidden until "Reveal answer" | Checked on submit; wrong answers can be retried |
| Skipping | Any checkpoint | Only `required: false` |
| Forward seek past an unanswered required checkpoint | Allowed | Clamped to the checkpoint |

`audience` defaults to `'student'` (proposed; see open decisions). The player exposes
`setAudience('classroom' | 'student')` and an `audience` getter. A switch pauses
playback, keeps `L`, and updates an open checkpoint in place. Switching from classroom
to student does not retroactively gate checkpoints behind the current time; switching
to classroom releases any gate. In classroom, "Reveal answer" resolves the checkpoint
without recording a response.

Mode switch in 0.3 means classroom ↔ student. Switching guided ↔ free is a remount or
an open decision, not an API.

## Playback and navigation

Let `gate(t)` be the earliest required, unanswered checkpoint with `at >= t` in
student mode. There is no gate in classroom mode. Using `>=` means a checkpoint at the
current time (including one at 0) still clamps a forward seek.

| Action | `t` | `S` | `L` | Open checkpoint |
| --- | --- | --- | --- | --- |
| Play | advances | unchanged | unchanged | Opens at the next incomplete checkpoint; `t` is clamped to `at` |
| Seek forward | `min(target, gate(t))` | unchanged | unchanged | Closes the current one; opens a gate it is clamped to |
| Seek backward (rewind) | target | unchanged | unchanged | Closes the current one; rewind never opens a checkpoint |
| Replay | 0, then play | unchanged | unchanged | Completed checkpoints do not reopen |
| Retry | last answered checkpoint's `at` | unchanged | clears that response | Reopens it |
| Reset | 0, paused | `scene.reset()` | cleared | Closes |
| Mode switch | unchanged | unchanged | unchanged | Stays open with the new policy |

More rules:

- **Forward playback is frame-safe.** Each frame the player checks whether a
  checkpoint lies in `(t, t + delta]`; if so it sets `t` to `at`, pauses and opens it.
  A long frame cannot skip one.
- **Continue** resumes playback only if the checkpoint opened during playback. After a
  seek or retry it stays paused. **Play while open** acts like Continue when the
  checkpoint is dismissible; otherwise it does nothing.
- **Seek while a required checkpoint is open** in student mode: forward seek stays at
  `at`; backward seek dismisses it unanswered. In classroom mode any seek dismisses it.
  Answers are never lost. Seeking exactly onto a checkpoint that is not a gate does not
  open it; playback from before it does.
- **End of timeline** pauses and shows the controls. Play at the end replays from 0
  without clearing `L`, matching today's behavior.
- **The seek slider keeps the full duration as its range.** In student mode an input
  past a gate snaps back to the gate and opens it. Gate markers on the track are an
  open decision.
- **Auto-hide is disabled while a checkpoint is open** or while paused.

Proposed API additions: `setAudience(audience)`, `replay()`, `retry()`, and the
`audience` and `checkpoints` getters. The `checkpoints` snapshot reports each
checkpoint's status, response and correctness. `play`, `pause`, `seek` and `reset` keep
their names and extend as described above.

## Focus and direct manipulation

Keyboard ownership:

- Existing shortcut rules stay: no shortcuts while a text field, contenteditable,
  slider or other scene control has focus; the seek slider keeps native keys.
- The checkpoint panel counts as an interactive surface. Space and arrows inside it
  never control playback.
- While an activity checkpoint is open and focus is inside the scene (not the nav or
  panel), timeline shortcuts are suspended. The scene's arrows and drags belong to the
  learner; leaving the scene restores them.
- Every checkpoint control is reachable by Tab and activates with Enter/Space. The
  prompt is announced with `aria-live="polite"`.
- The player does not move focus when a checkpoint opens during playback: stealing
  focus mid-drag or mid-read is worse than announcing. Focus moves only when a
  checkpoint is opened by an explicit seek or retry. This proposal is to revisit with
  screen-reader testing. If a focused control disappears on a mode switch, focus moves
  to the checkpoint heading; if the panel closes, focus returns to the stage.
- The panel sits before the nav in DOM order, so Tab reaches the prompt and its
  controls before the transport controls.

Pointer ownership:

- The player never calls `preventDefault` on scene pointer events and never attaches a
  full-screen blocker. The checkpoint panel is a compact card (top inline-start,
  internal scroll on small screens) and must not cover the scene's manipulation area.
- Opening an activity does not reset `S` unless the checkpoint sets
  `resetsSimulation: true`.
- Pointer capture stays with the scene. The nav reveals on pointer movement without
  pausing, as in 0.2.

## Instructions, captions and audio

- Every required instruction is visible text in the checkpoint, with a programmatic
  label where needed. A learner with sound off and closed captions (CC) off can
  complete each checkpoint.
- Icons have accessible names, and correctness is never signaled by color alone
  ("Correct" / "Not yet", not green/red only).
- Player chrome is localized through the existing `labels` option. Checkpoint prompts
  are authored in the lesson language.
- 0.3 has no audio element, caption track or speech API. If audio is added later,
  captions should mirror the instruction, not carry it. Audio integration is deferred.

## Triangle-area example

An 8-second animation: base 4, height `h(t) = 1 + t/4`, area `2h`. The figure labels
the base, the height and the area.

1. `at: 2`, pause: "Area = ½ × base × height. The base stays 4."
2. `at: 4`, prediction: "The height is 2. If it doubles to 4, the area…" Options:
   "stays 4", "doubles to 8", "quadruples to 16"; answer 1.
3. `at: 6`, activity: "Drag the apex until the area is 6." `beginActivity` lets the
   learner drag the apex vertically, starting at `h(6) = 2.5` (area 5), and calls
   `done()` when `|2h − 6| ≤ 0.05` (h = 3).

After Continue, the timeline resumes and reaches `h(8) = 3`, area 6, confirming the
activity. Rewinding after answering keeps both answers; reset clears them.

## Acceptance tests

Concrete browser checks for `tests/player.mjs`; names are proposals.

1. **Checkpoint fires exactly once.** 8 s animation, checkpoints at 2 and 4. Play:
   `time === 2`, `playing === false`, prompt 1 visible. Continue, play: prompt 2 at 4.
   Prompt 1 does not return.
2. **Long frame cannot skip.** Checkpoint at 0.5; dispatch one 3 s frame from 0:
   playback stops at 0.5, not at 1 or 3.
3. **Continue policy.** Reached by Play, Continue resumes. Reached by a gate seek while
   paused, Continue leaves `playing === false`.
4. **Student gate.** Checkpoint at 4 unanswered: `seek(6)` yields `time === 4` and opens
   it; `seek(1)` is allowed. With `audience: 'classroom'`, `seek(6)` yields 6.
5. **Rewind keeps learning state.** Answer at 2, rewind to 0, play: no prompt at 2.
   `seek(1)` draws the same canvas frame as a fresh mount seeked to 1.
6. **Replay vs reset.** After all checkpoints, `replay()` shows none. `reset()` clears
   them, calls `scene.reset()` once and returns to 0 paused.
7. **Retry is local.** Wrong answer at 4, `retry()`: only that response clears,
   `time === 4`, earlier checkpoints stay complete.
8. **Prediction policy.** Student: a wrong answer enables "Try again" and disables
   Continue; a correct answer enables Continue and records `correct: true`. Classroom:
   Continue is always enabled; the answer stays hidden until "Reveal answer".
9. **Activity owns input.** At the activity, focus the apex and press ArrowUp: the
   triangle changes and `time` stays 6. Tab to Continue, close, focus the stage, press
   ArrowRight: the timeline seeks (clamped to duration) instead of the apex moving.
10. **Panel does not block manipulation.** The apex at both ends of a 40 px drag is
    outside the checkpoint panel's bounding box, and the drag changes the area.
11. **Focus and reading order.** Opening during playback leaves `document.activeElement`
    unchanged; the prompt is a live region; Tab visits options then Continue; Space on
    an option does not toggle playback.
12. **Mode switch.** While a required student checkpoint is open,
    `setAudience('classroom')` enables Continue without clearing the response;
    switching back gates only unanswered checkpoints at/after `t`.
13. **No audio or captions.** With sound disabled and no caption track, every prompt is
    visible text and each checkpoint can be completed.
14. **Reduced motion and RTL.** Checkpoint times are identical with
    `reducedMotion: 'reduce'`; the panel has no transition; with Arabic labels and
    `dir="rtl"` all controls remain reachable and no text is clipped.
15. **Destroy while open.** With an activity checkpoint open, `destroy()` removes the
    panel and nav, runs the activity cleanup once and restores focus.
16. **Compatibility.** All existing 0.2 player checks pass unchanged when `guided` is
    absent.

## Tradeoffs

- **Clamping seek protects sequence but blocks review.** Only required student gates
  clamp; everything else seeks freely. The cost is a jumpy slider at those gates.
- **Learning state survives seeks.** Rewatching does not re-ask; replay can feel stale.
  `retry` and `reset` are the escape hatches. Re-arming on rewind is the opposite
  tradeoff.
- **Player-rendered pause and prediction prompts.** Consistent and accessible with
  little API, but custom prediction UIs would need more hooks. Activity uses the one
  scene hook because manipulation belongs to the scene.
- **Activities break pure `draw(t)`.** Rendering `S` during an activity is the
  pragmatic choice; requiring a second render path would enlarge the scene contract.
  The player redraws `t` on close.
- **Frame-exact checkpoints.** Clamping to `at` makes tests deterministic, but the
  displayed checkpoint frame is `draw(at)`, up to one frame behind the frame that
  crossed it.
- **No persistence.** Reloading loses `L`. Acceptable for 0.3; classroom use may want it
  later.
- **Destructive reset.** `r` and the reset button clear answers. This is consistent
  with 0.2, but a confirmation is an open decision.

## Open decisions

1. Default audience: `student` is proposed; `classroom` may suit a shared player better.
2. Is the audience switch player UI or page-owned? This proposal exposes only the API.
3. Wrong prediction: reveal `explain` immediately, after N attempts, or only on
   "Reveal answer"?
4. `retry`: last answered checkpoint only (proposed), or any checkpoint from a review
   list?
5. Should a required activity checkpoint also accept "Skip" after a teacher action?
6. Checkpoint at 0: first Play (proposed) or mount?
7. Gate markers on the seek track in 0.3 or later?
8. Panel placement: fixed top-start, or an anchor provided by the scene?
9. `resetsSimulation`: opt-in per checkpoint (proposed) or the default for activities?
10. Guided ↔ free mode switch: out of scope for 0.3?
