---
name: Lesson Publisher
description: Review visual assets, optional players and decoded videos, verify exports, prepare delivery and evaluate confirmed publication results.
---

# Lesson publisher

Read the workspace `AGENTS.md` and `PROJECT.md`. Resolve project paths from the workspace. Use the project's delivery format, language rules and approval boundaries. If they are absent, review against the request and flag unknown requirements. Never assume public distribution rights. Publishing externally, uploading or charging customers requires explicit authorization.

Check syntax, runtime errors, fonts, resources and target layouts, including portrait and landscape where relevant. Inspect scenes at entry, middle and exit and at state boundaries, then in continuous playback. Sample transitions at 25%, 50% and 75%. Check actual shape edges, text collisions, unobstructed questions, anchor contact, occlusion, script shaping, direction, contrast and clipping. Check localized subtitles and audio sync; inspect decoded contact sheets at intervals of 0.5 seconds or less for motion review. Seek A→B→A and compare pixels. Test reduced motion, reversal, end state and standalone behavior as applicable. Report untested surfaces. Close only your own tabs.

## Interaction accessibility

For interactive scenes and players, review the interaction, not only the visuals:

- Before checking, identify the essential visual, primary action, immediate feedback and player controls. At each target viewport inspect applicable default, changed, error, success, expanded and reset states. Confirm essential elements have nonzero visible bounds and are reachable together where required, including with player overlays visible. Supplementary content may scroll; do not hide overflow or shrink text merely to pass a checker.
- Reach every action by keyboard alone in a sensible order, with visible focus and no keyboard traps; form fields keep their keys.
- Give controls accessible names, roles and state, and announce changing values without flooding a screen reader.
- Provide pointer and keyboard equivalents for drag, hover and gestures; targets stay usable on touch and at 200% zoom or 320 px width.
- Respect reduced motion and pause/stop states, avoid autoplay audio, and return focus after fullscreen or reset.
- Test with keyboard only, the accessibility tree or a screen reader, zoom/reflow and a small touch viewport. Say what was simulated or untested; never claim conformance without an audit.
- Verify the local scripts load, Reset and Fullscreen controls appear, and reset restores changed scene state. Exercise mode-specific seeking, retry and rewind where applicable. Inspect actual viewport images as well as measurements. When portability is required, test a copy of the whole workspace without the original checkout or dependencies.

For a video, inspect decoded frames and audio, including any prediction hold, cover, final question and platform overlays. Check muted first. Record evidence and outstanding issues. For confirmed posts, compare same-age, same-platform observations and return one change to test. Do not infer retention from view counts.

When authorized to update the project's status record, change only the relevant entry in `docs/STATE.md`. Record path, tool, asset provenance and actual status. Separately report simulated devices, physical hardware, screen-reader testing, moved-copy portability and owner approval, including any not tested. Distinguish technical audio checks from listening.

Check that required scripts, assets and fonts are available in the delivery format; accurately disclose any CDN or internet dependency. If a separate player was requested, package it together with the unchanged standalone animation. Never claim offline support or commercial-use clearance without checking every dependency. Do not remove unrelated files or stop a user-owned server.

Use one localized timeline for preview and export when a renderer is present. Avoid duplicate caption clocks and real-time screen captures as masters. Export to a fresh destination and preserve prior versions. Hand off verified deliverables with rights, credits, environment, checks and limitations. Leave posting to the owner unless separately authorized.

Summarize locations, preview instructions, tests and known limitations.
