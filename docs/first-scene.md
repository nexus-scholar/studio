# 1. Build your first scene

[All guides](README.md) · **Studio 0.5** · [Next: The player](player.md)

Already have a new workspace? Open `studio/examples/animation.html` directly in your browser to try the controls. The [workspace quickstart](../template/studio/player/README.md) explains how to adapt a starter.

In this tutorial you'll animate a triangle with a fixed base of four units. After eight seconds its height will have grown from one to three units. You'll also be able to seek to any frame and check the area yourself.

## Create a workspace

From the root of your Studio checkout, run:

```sh
node studio.mjs create geometry --parent .. --title "Exploring area" --subject Geometry
node studio.mjs doctor ../geometry
```

The first command creates a sibling folder named `geometry`. The second checks its structure and version. Neither command installs packages. If `geometry` already exists, choose another name and adjust the paths below.

```text
parent/
├── studio/                     Generator checkout
└── geometry/                   Independent project
    ├── content/
    │   └── triangle.html       You'll create this file
    └── studio/player/           Local copy of the player
```

> [!TIP]
> You can also open the Studio checkout in OpenCode and ask it to create a geometry workspace. Once created, open the new folder for the rest of the work.

## Start with the geometry

The area of a triangle is half its base times its perpendicular height. With a base of four, that simplifies to `area = 2 × height`. Let the height grow by one unit every four seconds.

```text
       t = 0 s             t = 4 s             t = 8 s
                                                   ●
                              ●                   /│\
          ●                  /│\                 / │ \
        / │ \               / │ \               /  │  \
      └───┴───┘           └───┴───┘           └───┴───┘
      height 1             height 2             height 3
       area 2               area 4               area 6
```

The key is to calculate the height from the requested time. At four seconds, `1 + 4 / 4` always gives two, regardless of the browser's frame rate or which frame came before it.

## Mount the player

Create `geometry/content/triangle.html` with the following complete example:

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Exploring area</title>
<link rel="stylesheet" href="../studio/player/player.css">
<style>
  body { margin: 0; background: #102d36; color: #fff; font: 18px system-ui; }
  #stage { position: relative; height: 100dvh; display: grid; place-items: center; }
  svg { width: 100%; height: 100%; position: absolute; inset: 0; }
  text { fill: white; font-size: 20px; text-anchor: middle; }
</style>
<main id="stage">
  <svg viewBox="0 0 480 400" role="img" aria-labelledby="description">
    <title id="description">Triangle with a fixed base of four units</title>
    <polygon id="triangle" fill="#267974" stroke="#75ebd5" stroke-width="3"/>
    <line id="height" x1="240" x2="240" y1="276"
          stroke="#ffcf78" stroke-width="3" stroke-dasharray="6 4"/>
    <text x="240" y="305">Base: 4</text>
    <text id="values" x="240" y="42"></text>
  </svg>
</main>
<script src="../studio/player/player.js"></script>
<script>
  const triangle = document.querySelector('#triangle');
  const heightLine = document.querySelector('#height');
  const values = document.querySelector('#values');
  const description = document.querySelector('#description');

  const scene = {
    duration: 8,
    draw(seconds, { reducedMotion }) {
      const t = reducedMotion ? Math.floor(seconds / 2) * 2 : seconds;
      const height = 1 + t / 4;
      const top = 276 - 64 * height;
      triangle.setAttribute('points', `112,276 368,276 240,${top}`);
      heightLine.setAttribute('y2', top);
      values.textContent = `Height: ${height.toFixed(2)} · Area: ${(2 * height).toFixed(2)}`;
      description.textContent = `Triangle. Base: 4. ${values.textContent}`;
    }
  };

  window.player = Studio.mount(document.querySelector('#stage'), scene, {
    mode: 'animation',
    motion: 'auto'
  });
</script>
</html>
```

Open the file directly in a browser. Press **Play**. The apex rises while the bottom edge stays still. If your system requests reduced motion, the triangle changes in two-second steps. The motion control lets you compare both presentations.

## Read the drawing code

The SVG uses 64 drawing units for each unit of length. Its base runs from `112` to `368`, a distance of `256`, or four units. The base sits at `y = 276`. SVG coordinates increase downward, so subtracting the height moves the apex up.

```mermaid
flowchart LR
    T["Time: 4 s"] --> H["Height: 1 + 4/4 = 2"]
    H --> Y["Apex y: 276 − 128 = 148"]
    H --> A["Area: 2 × 2 = 4"]
    Y --> S["SVG triangle"]
    A --> V["Visible values"]
```

The triangle and its labels share one source of truth: `height`. If you later add a draggable apex, that same calculation can update both the shape and the readout.

## Check your work

Pause playback, then try these commands in the browser console:

```js
player.pause();
player.seek(4); // Height 2, area 4
player.seek(8); // Height 3, area 6
player.seek(4); // The same frame you saw before
player.reset(); // Height 1, area 2, paused
```

This forward-and-back check catches a common mistake: adding a little height on every frame. An incremental drawing can look smooth during playback but display the wrong shape after a seek.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| `Studio is not defined` | The HTML file belongs in `content/`. Check the relative script path and load it before the scene code. |
| Controls appear in the wrong place | Load `player.css` and give the stage both a size and `position: relative`. |
| The scene moves in steps | Check the motion setting and operating-system preference. |
| `doctor` reports a missing directory after a Git clone | Git omits empty folders. Recreate `assets/` and `content/` if missing. |

**Try it yourself:** double the duration to 16 seconds while keeping the same final height. Change both `duration` and the height calculation to `1 + t / 8`. Which timestamp now gives an area of four?

[Next: Understand the player →](player.md)
