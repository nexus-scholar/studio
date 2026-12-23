# Check a local scene

Use this when a preview opens on desktop and you want to catch a missing player, a diagram disappearing on a phone, or a panel pushing controls below the fold. `studio.mjs doctor` checks workspace files. This tool opens an actual HTML scene.

From a Studio development checkout with Node 24, `npm ci` dependencies and Chrome installed, try:

```sh
npm run --silent check:scene -- template/studio/examples/interactive.html --require "#status-value" --click "[data-choice=Build]" --click "[data-action=reset]"
```

You can also pass an absolute path to a scene in another workspace. Quote paths containing spaces. Only open trusted local files: the page executes JavaScript. The checker uses the development checkout's browser tools. The workspace needs no package installation.

## Choose what must stay visible

1. Pick a stable selector for each essential element, such as `#diagram` or `#angle`. Repeat `--require` for each one. Without these selectors the checker cannot know which artwork matters.
2. Add `--click` selectors in the order someone would use the page. Use a unique target per click. Each viewport starts fresh, offline, with reduced motion.
3. Read the JSON `checks` by `width`, `height` and `step`. Step 0 is the initial page. Step 1 follows the first click. The same requirements apply at every step. For a panel that appears only after a click, require the persistent scene and inspect the panel separately.

The example checks three states at 1280×720, 390×844 and 844×390. Exit code 0 means the checks passed, 1 means review the reported issues, and 2 indicates a usage or startup problem.

Each `--require` CSS selector needs at least one visible match intersecting the viewport. The checker looks for Studio's controls and Reset in the DOM, allowing the player bar to auto-hide. Horizontal overflow, runtime errors, failed resources and HTTP attempts are findings. `scrollY` reports extra document height in pixels for review. Vertical scrolling alone does not fail the check.

Use unique CSS selectors for clicks. A failed click stops that viewport's sequence. The checker samples after fonts load and two animation frames; delayed transitions may need a separate playback test. Keep reports local if page messages or resource URLs contain sensitive details.

## Interpret the result

Check the failing state before changing layout. Scrolling can be appropriate for supporting material. Keep the main interaction reachable, and preserve essential artwork at narrow widths. A successful click only proves the action was possible. Confirm its effect and reset behavior separately.

DOM bounds cannot establish that a canvas drew the right image, a label is readable, or a control is unobstructed throughout playback. Review the actual visuals, keyboard path and assistive technology behavior. Simulated viewports provide no physical-device sign-off.
