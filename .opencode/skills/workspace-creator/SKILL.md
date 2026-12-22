---
name: workspace-creator
description: Create an independent creative or educational workspace from this Studio repository using its local CLI.
---

Read README.md. Reuse answers already given. Establish a safe new folder name and existing parent (suggest a sibling of Studio). Ask only for missing essentials: subject, audience, language and what the creator wants to make. Allow undecided answers. Offer a fresh identity and empty library. Ask about references or style only if helpful. Summarize the destination and choices; proceed when authorized.

From Studio run `node studio.mjs create <name> --parent ..` with the chosen parent and optional `--title`, `--language`, `--subject`, `--audience`. Pass values as separate safely quoted arguments. Include `--git` only on request. Never overwrite, merge or delete an existing folder. If there is a conflict, offer another name.

Verify with `node studio.mjs doctor <destination>`. Record any additional confirmed creative decisions in the new PROJECT.md and the next action in docs/STATE.md. Keep private paths out of tracked files. Never copy assets, install tools, generate media or migrate projects during setup. Give the creator the full folder path and one opening prompt for their first planning session.
