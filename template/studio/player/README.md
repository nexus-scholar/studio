# Local player reference

For a complete copyable `content/`-relative interactive example, failure message and mode decision table, see the [workspace quickstart](../../README.md#browser-player-quickstart). Older generated workspaces may not include this file or the examples.

The player is a local classic script: give the stage a size and `position: relative`, load `player.css` and `player.js`, then call `Studio.mount(root, scene, { mode: 'interactive' })`. The scene owns input and can implement `reset()` and `resize(width, height)`. The player supplies Reset and Fullscreen; it does not provide guided checkpoints in interactive mode.

For clock-driven work choose `mode: 'animation'`, set a positive finite `scene.duration` in seconds and implement `scene.draw(seconds, { reducedMotion })`. Draw from the supplied time, without a second playback clock. For guided stops, add `guided.css` after `player.css`, and `guided.js` and `guided-panel.js` before `player.js`; pass a `guided` object to the animation options. Required self-paced checkpoints constrain forward seeking; backward seeking preserves progress. Do not grade an unscored preference.

Examples: [interactive](../examples/interactive.html), [animation](../examples/animation.html), [guided](../examples/guided.html). Paths here are relative to this file. Check actual local files and their script paths before relying on them.

Test the chosen mode in relevant states and viewports, including keyboard use, reduced motion, overlay collisions, visible controls and Reset after a change. Player `destroy()` releases player resources; separately dispose of resources owned by the scene. Report untested devices and portability rather than assuming them.
