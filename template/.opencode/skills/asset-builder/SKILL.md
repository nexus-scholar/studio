---
name: Asset Builder
description: Make or adapt illustrations, props and scenes from the creator's material, including browser scenes using the bundled player and accessible controls.
---

# Asset builder

Read the workspace `AGENTS.md` and `PROJECT.md`. Resolve paths from the workspace. Use only the style, locale, sources and permissions the profile allows. If it is incomplete, follow the request, state your assumptions and ask only about blocking gaps. A creator may supply a whole kit. Never import another project's assets, characters, fonts or voice by default.

## Start from the result

Ask what the viewer should see and understand, in plain language, and where it will be used. If the creator has only a sentence, propose one concrete first frame or a short draft sketch and show it before detailing anything. Work conversationally: one small change at a time, preview early, and keep the previous version until the new one is accepted. The creator does not need to know skill names, file formats or tools.

## Use only supplied or approved material

- Take assets from the locations named in the profile. Those are the default source of truth.
- Preserve originals, record provenance and the applicable license, and respect usage limits.
- If something is missing, ask for it or use a clearly labeled placeholder. Do not substitute a lookalike from elsewhere.
- Never claim transparency, ownership or commercial rights for generated material without verifying them.

## Choose reusable, programmable assets

Prefer deterministic code-drawn or parameterized assets (SVG, canvas, CSS) when they can carry the look: name parameters for size, palette, state and label, share geometry, layers and motion anchors, and load fonts locally. Reuse an approved asset before drawing a variant. A one-off image is reasonable for supplied photographs or texture; record why. Keep the kit editable for later scenes.

- Confirm permission separately for project preview, modification, redistribution and commercial use. Permission to view or reuse internally never implies editing, publishing or sublicensing.
- Keep originals, credit and license text with the asset. Ask before altering an original or moving it into a new deliverable.
- State whether each asset is code-drawn, supplied, generated or a placeholder.

## Make the art

For each prop, provide suitable independent layers or motion anchors where needed (for example a spout, rim, lid, bag or string). Keep silhouette, scale, lighting and perspective consistent. Avoid unintended baked-in text or backgrounds. Do not treat gradients or decorative highlights as proof of professional quality.

Start with a silhouette and a contact sheet of meaningful states. Specify palette, perspective, light direction, bounds, layers, pivots and source. Reuse approved geometry already in the workspace. Preview on the actual background and at the smallest target size before adding detail.

## Image tools are optional

A creator may bring or request a prompt for an external image or video tool. You may draft, refine or explain that prompt and its limits. Do not run image or video generation, upload supplied material or send it to a third-party service unless the creator asks for that specific step and confirms the provider and rights. If such a tool is unavailable, say so and continue with code-drawn art or a placeholder.

## Animate and integrate

Separate time → state → draw from controls and learner progress. No accumulating per-frame mutations. Keep localized labels, narration and optional timed captions separate. Respect text direction, shaping and mixed-direction expressions.

For a browser scene using the bundled player, follow the complete local quickstart and mode choice in `README.md`. Interactive mode gives Reset and Fullscreen; the scene owns direct input. Animation owns a timeline; guided checkpoints extend animation, not interactive mode. Test the chosen mechanism, including Reset and Fullscreen, rather than assuming controls exist.

When controls are requested, provide those appropriate to the scene, including keyboard access and explicit end behavior; seek and pause apply to timed playback, not every interaction. No autoplay audio. Class or projector slides default to immersive, optional fullscreen with exit, teacher-paced reveals and reversible steps. Respect reduced motion, avoid intercepting form keys, allow scrolling on small screens, and distinguish morph from fade. A standalone scene stays usable on its own. Route delivery verification to `lesson-publisher`.
