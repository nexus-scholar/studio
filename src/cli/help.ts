// The complete CLI surface. Keep this text in sync with args.ts.
export const HELP = `Usage:
  node studio.mjs create <name> [--parent <path>] [--git] [--title <text>] [--language <text>] [--audience <text>] [--subject <text>]
  node studio.mjs doctor [path]
  node studio.mjs --help

Commands:
  create <name>   Create a project folder from template/
  doctor [path]   Check a project folder (default: current folder)

Options for create:
  --parent <path>     Folder in which to create the project (default: current folder)
  --git               Initialise a Git repository on branch main (no commit)
  --title <text>      Project title (default: <name>)
  --language <text>   Project language (default: Undecided)
  --audience <text>   Project audience (default: Undecided)
  --subject <text>    Project subject (default: Undecided)`;
