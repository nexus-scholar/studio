# Studio

Studio creates independent project folders for interactive lessons and educational animations. Each project starts with a creative brief, a progress log, empty folders for artwork and content, and optional OpenCode skills for planning and review.

The CLI uses Node.js built-ins. Once created, a project can move to another machine without a link back to Studio.

## Create a project

Use Node.js 24. Git is optional unless you pass `--git`.

```sh
git clone https://github.com/nexus-scholar/studio.git
cd studio
node studio.mjs create optics --parent .. --subject Physics --audience "Secondary students"
node studio.mjs doctor ../optics
```

Open `../optics/PROJECT.md` to set the learning goal and visual direction. Record decisions and the next task in `docs/STATE.md`. The starter contains no sample lessons, media or rendering engine.

## CLI reference

`create <name>` requires an existing parent directory outside the Studio checkout. The default parent is the current directory. An existing destination, including an empty folder, is left untouched.

| Option | Default | Purpose |
| --- | --- | --- |
| `--parent <path>` | Current directory | Location for the new folder |
| `--title <text>` | Folder name | Heading in the project brief |
| `--subject <text>` | Undecided | Topic |
| `--audience <text>` | Undecided | Intended learners |
| `--language <text>` | Undecided | Learner-facing language |
| `--git` | Off | Initialize `main` without making a commit |

`doctor [path]` checks the required files, directories and template version. It exits with a nonzero status if a check fails and leaves the project unchanged. Git omits empty directories, so recreate `assets/` and `content/` after cloning an empty project.

## Development

Run `node --test tests/create.test.mjs` from the repository root. The integration tests create disposable workspaces in the system temporary directory.

The generator copies an explicit list of files from [`template/`](template/). When changing that list, update the manifest and the expected file set in the tests together.

See [Design principles](PHILOSOPHY.md) for the thinking behind Studio.
