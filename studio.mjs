// src/cli/errors.ts
var CliError = class extends Error {
};
function fail(message) {
  throw new CliError(message);
}
function errorCode(error) {
  if (error instanceof Error && "code" in error) {
    const code = error.code;
    if (typeof code === "string") return code;
    if (typeof code === "number") return String(code);
  }
  return void 0;
}
function errorStderr(error) {
  if (typeof error === "object" && error !== null && "stderr" in error) {
    const stderr = error.stderr;
    if (typeof stderr === "string") return stderr;
    if (Buffer.isBuffer(stderr)) return stderr.toString("utf8");
  }
  return "";
}

// src/cli/validate.ts
var WINDOWS_RESERVED = /* @__PURE__ */ new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`)
]);
function validateName(name) {
  if (!name) fail("Project name is required");
  if (name.startsWith(" ") || name.endsWith(" ")) {
    fail("Project name must not have leading or trailing space");
  }
  if (!/^[\p{L}\p{N} _-]+$/u.test(name)) {
    fail("Project name may contain only letters, digits, spaces, hyphens and underscores");
  }
  if (!/[\p{L}\p{N}]/u.test(name)) {
    fail("Project name must contain a letter or digit");
  }
  if (Buffer.byteLength(name, "utf8") > 255) {
    fail("Project name is too long");
  }
  if (WINDOWS_RESERVED.has(name.split(".")[0].toUpperCase())) {
    fail(`Project name is a reserved Windows name: ${name}`);
  }
}
function validateField(label, value) {
  if (/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/.test(value)) {
    fail(`${label} must not contain newline or control characters`);
  }
  const trimmed = value.trim();
  if (!trimmed) fail(`${label} must not be empty`);
  return trimmed;
}

// src/cli/args.ts
var VALUE_OPTIONS = /* @__PURE__ */ new Map([
  ["--parent", "parent"],
  ["--title", "title"],
  ["--language", "language"],
  ["--audience", "audience"],
  ["--subject", "subject"]
]);
function parseCreateArgs(args) {
  let name = null;
  const values = {};
  let git = false;
  const seen = /* @__PURE__ */ new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--git") {
      if (seen.has(arg)) fail("--git specified more than once");
      seen.add(arg);
      git = true;
      continue;
    }
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    const key = VALUE_OPTIONS.get(flag);
    if (key !== void 0) {
      if (seen.has(flag)) fail(`${flag} specified more than once`);
      seen.add(flag);
      let value;
      if (eq > 0) {
        value = arg.slice(eq + 1);
      } else {
        const next = args[i + 1];
        if (next === void 0 || next.startsWith("--")) {
          fail(`${flag} requires a value`);
        }
        value = next;
        i++;
      }
      values[key] = flag === "--parent" ? value : validateField(flag, value);
      continue;
    }
    if (arg.startsWith("--")) fail(`Unknown option: ${arg}`);
    if (name !== null) fail("create takes exactly one project name");
    name = arg;
  }
  if (name === null) fail("create requires a project name");
  validateName(name);
  return { help: false, name, git, ...values };
}
function parseDoctorArgs(args) {
  let target = null;
  for (const arg of args) {
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg.startsWith("--")) fail(`Unknown option: ${arg}`);
    if (target !== null) fail("doctor takes at most one path");
    target = arg;
  }
  return { help: false, target };
}

// src/cli/create.ts
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile
} from "node:fs/promises";
import path3 from "node:path";

// src/cli/fs-utils.ts
import { stat } from "node:fs/promises";
import path from "node:path";
async function statOrNull(target, statFn = stat) {
  try {
    return await statFn(target);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw error;
  }
}
function isSameOrInside(root, candidate) {
  let r = path.resolve(root);
  let c = path.resolve(candidate);
  if (process.platform === "win32") {
    r = r.toLowerCase();
    c = c.toLowerCase();
  }
  if (c === r) return true;
  const prefix = r.endsWith(path.sep) ? r : r + path.sep;
  return c.startsWith(prefix);
}

// src/cli/manifest.ts
var VERSION = "0.5.0";
var GUIDED_VERSION = "0.3.0";
var LEGACY_VERSION = "0.2.0";
var LEGACY_FILES = [
  "studio/player/player.css",
  "studio/player/player.js",
  "AGENTS.md",
  "PROJECT.md",
  "README.md",
  "docs/STATE.md",
  ".gitignore",
  ".opencode/agents/lesson-designer.md",
  ".opencode/skills/asset-builder/SKILL.md",
  ".opencode/skills/lesson-publisher/SKILL.md",
  ".opencode/skills/project-setup/SKILL.md",
  ".opencode/skills/story-planner/SKILL.md"
];
var GUIDED_FILES = [
  "studio/player/guided.js",
  "studio/player/guided-panel.js",
  "studio/player/guided.css"
];
var GUIDED_SNAPSHOT_FILES = [...LEGACY_FILES, ...GUIDED_FILES];
var TEMPLATE_FILES = [
  ...GUIDED_SNAPSHOT_FILES,
  "studio/player/README.md",
  "studio/examples/interactive.html",
  "studio/examples/animation.html",
  "studio/examples/guided.html"
];
var SNAPSHOTS = /* @__PURE__ */ new Map([
  [VERSION, TEMPLATE_FILES],
  ["0.4.0", GUIDED_SNAPSHOT_FILES],
  [GUIDED_VERSION, GUIDED_SNAPSHOT_FILES],
  [LEGACY_VERSION, LEGACY_FILES]
]);
function sameFileSet(files, expected) {
  return files.length === expected.length && new Set(files).size === files.length && expected.every((rel) => files.includes(rel));
}

// src/cli/paths.ts
import path2 from "node:path";
import { fileURLToPath } from "node:url";
var STUDIO_DIR = path2.dirname(fileURLToPath(import.meta.url));
var TEMPLATE_DIR = path2.join(STUDIO_DIR, "template");

// src/cli/template.ts
var TEMPLATE_FIELDS = ["title", "language", "audience", "subject"];
function isTemplateField(value) {
  return TEMPLATE_FIELDS.some((field) => field === value);
}
function substituteTemplateFields(content, fields) {
  return content.replace(
    /\{\{(title|language|audience|subject)\}\}/g,
    (match, key) => isTemplateField(key) ? fields[key] : match
  );
}

// src/cli/create.ts
async function copyTemplateFile(rel, stagingDir, fields) {
  const source = path3.join(TEMPLATE_DIR, ...rel.split("/"));
  const dest = path3.join(stagingDir, ...rel.split("/"));
  await mkdir(path3.dirname(dest), { recursive: true });
  if (rel === "PROJECT.md") {
    const content = await readFile(source, "utf8");
    await writeFile(dest, substituteTemplateFields(content, fields), "utf8");
    return;
  }
  await copyFile(source, dest, constants.COPYFILE_EXCL);
}
function execGitInit(cwd) {
  return new Promise((resolve, reject) => {
    execFile("git", ["init", "-b", "main"], { cwd, shell: false, windowsHide: true }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
async function initGit(cwd) {
  try {
    await execGitInit(cwd);
  } catch (error) {
    const detail = errorStderr(error).trim().split(/\r?\n/).filter(Boolean).pop();
    if (errorCode(error) === "ENOENT") {
      fail("Failed to initialise Git repository: git executable not found");
    }
    fail(`Failed to initialise Git repository${detail ? `: ${detail}` : ""}`);
  }
}
async function assertOutsideStudio(parentDir, targetDir) {
  const refuse = () => fail("Refusing to create a project inside the studio repository");
  if (isSameOrInside(STUDIO_DIR, parentDir) || isSameOrInside(STUDIO_DIR, targetDir)) {
    refuse();
  }
  try {
    const [studioReal, parentReal] = await Promise.all([
      realpath(STUDIO_DIR),
      realpath(parentDir)
    ]);
    const targetReal = path3.join(parentReal, path3.basename(targetDir));
    if (isSameOrInside(studioReal, parentReal) || isSameOrInside(studioReal, targetReal)) {
      refuse();
    }
  } catch (error) {
    if (error instanceof CliError) throw error;
  }
}
async function createProject(options) {
  const { name, git, parent } = options;
  validateName(name);
  const fields = {
    title: options.title === void 0 ? name : validateField("--title", options.title),
    language: options.language === void 0 ? "Undecided" : validateField("--language", options.language),
    audience: options.audience === void 0 ? "Undecided" : validateField("--audience", options.audience),
    subject: options.subject === void 0 ? "Undecided" : validateField("--subject", options.subject)
  };
  if (parent !== void 0 && parent === "") fail("--parent requires a path");
  const parentDir = path3.resolve(parent ?? process.cwd());
  const parentStat = await statOrNull(parentDir);
  if (!parentStat) fail(`Parent folder does not exist: ${parentDir}`);
  if (!parentStat.isDirectory()) fail(`Parent is not a folder: ${parentDir}`);
  const targetDir = path3.join(parentDir, name);
  await assertOutsideStudio(parentDir, targetDir);
  if (await statOrNull(targetDir, lstat)) {
    fail(`Destination already exists: ${targetDir}`);
  }
  const missingTemplates = [];
  for (const rel of TEMPLATE_FILES) {
    const sourceStat = await statOrNull(path3.join(TEMPLATE_DIR, ...rel.split("/")));
    if (!sourceStat?.isFile()) missingTemplates.push(rel);
  }
  if (missingTemplates.length > 0) {
    fail(
      `Missing template file(s): ${missingTemplates.map((rel) => `template/${rel}`).join(", ")}`
    );
  }
  let stagingDir = null;
  let claimed = false;
  try {
    stagingDir = await mkdtemp(path3.join(parentDir, ".studio-staging-"));
    for (const rel of TEMPLATE_FILES) {
      await copyTemplateFile(rel, stagingDir, fields);
    }
    await mkdir(path3.join(stagingDir, "studio"), { recursive: true });
    await mkdir(path3.join(stagingDir, "assets"), { recursive: true });
    await mkdir(path3.join(stagingDir, "content"), { recursive: true });
    await writeFile(
      path3.join(stagingDir, "studio", "version.json"),
      `${JSON.stringify({ version: VERSION, files: [...TEMPLATE_FILES] }, null, 2)}
`,
      "utf8"
    );
    if (git) await initGit(stagingDir);
    try {
      await mkdir(targetDir);
    } catch (error) {
      const code = errorCode(error);
      if (code === "EEXIST" || code === "ENOTEMPTY") {
        fail(`Destination already exists: ${targetDir}`);
      }
      throw error;
    }
    claimed = true;
    for (const entry of await readdir(stagingDir)) {
      await rename(path3.join(stagingDir, entry), path3.join(targetDir, entry));
    }
    await rmdir(stagingDir);
    stagingDir = null;
  } catch (error) {
    if (claimed) await rm(targetDir, { recursive: true, force: true }).catch(() => {
    });
    if (stagingDir) await rm(stagingDir, { recursive: true, force: true }).catch(() => {
    });
    throw error;
  }
  console.log(`Created ${targetDir}`);
}

// src/cli/doctor.ts
import { readFile as readFile2 } from "node:fs/promises";
import path4 from "node:path";
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function stringArray(value) {
  if (!Array.isArray(value)) return null;
  const entries = value;
  const result = [];
  for (const entry of entries) {
    if (typeof entry !== "string") return null;
    result.push(entry);
  }
  return result;
}
async function checkVersionFile(root, problems) {
  const versionPath = path4.join(root, "studio", "version.json");
  let parsed;
  try {
    parsed = JSON.parse(await readFile2(versionPath, "utf8"));
  } catch {
    problems.push("Invalid: studio/version.json (invalid JSON)");
    return null;
  }
  if (!isRecord(parsed)) {
    problems.push("Invalid: studio/version.json (expected an object)");
    return null;
  }
  const version = parsed["version"];
  const expectedVersions = [...SNAPSHOTS.keys()].join(" or ");
  if (typeof version !== "string") {
    problems.push(`Invalid: studio/version.json (expected version ${expectedVersions})`);
    return null;
  }
  const expected = SNAPSHOTS.get(version);
  if (expected === void 0) {
    problems.push(`Invalid: studio/version.json (expected version ${expectedVersions})`);
    return null;
  }
  const files = stringArray(parsed["files"]);
  if (files === null) {
    problems.push("Invalid: studio/version.json (files must be an array of strings)");
    return expected;
  }
  if (!sameFileSet(files, expected)) {
    const missing = expected.filter((rel) => !files.includes(rel));
    const extra = files.filter((rel) => !expected.includes(rel));
    const detail = [
      missing.length > 0 ? `missing: ${missing.join(", ")}` : "",
      extra.length > 0 ? `unexpected: ${extra.join(", ")}` : ""
    ].filter(Boolean).join("; ");
    problems.push(
      `Invalid: studio/version.json (${version} files must match the snapshot${detail ? `: ${detail}` : ""})`
    );
  }
  return expected;
}
async function checkPlaceholders(root, problems) {
  let content;
  try {
    content = await readFile2(path4.join(root, "PROJECT.md"), "utf8");
  } catch {
    problems.push("Invalid: PROJECT.md (cannot be read)");
    return;
  }
  const found = new Set(
    [...content.matchAll(/\{\{(title|language|audience|subject)\}\}/g)].map((match) => match[1])
  );
  for (const key of found) {
    problems.push(`Invalid: PROJECT.md (unresolved placeholder {{${key}}})`);
  }
}
async function doctor(targetArg) {
  const root = path4.resolve(targetArg ?? process.cwd());
  const problems = [];
  const rootStat = await statOrNull(root);
  if (!rootStat) {
    problems.push(`Missing: ${root}`);
  } else if (!rootStat.isDirectory()) {
    problems.push(`Invalid: ${root} (expected a folder)`);
  } else {
    for (const rel of ["assets", "content"]) {
      const dirStat = await statOrNull(path4.join(root, rel));
      if (!dirStat) problems.push(`Missing: ${rel}/`);
      else if (!dirStat.isDirectory()) problems.push(`Invalid: ${rel}/ (expected a folder)`);
    }
    const versionRel = "studio/version.json";
    const versionStat = await statOrNull(path4.join(root, ...versionRel.split("/")));
    let requiredFiles = TEMPLATE_FILES;
    if (!versionStat) {
      problems.push(`Missing: ${versionRel}`);
    } else if (!versionStat.isFile()) {
      problems.push(`Invalid: ${versionRel} (expected a file)`);
    } else {
      const snapshot = await checkVersionFile(root, problems);
      if (snapshot) requiredFiles = snapshot;
    }
    const fileStats = /* @__PURE__ */ new Map();
    for (const rel of requiredFiles) {
      const fileStat = await statOrNull(path4.join(root, ...rel.split("/")));
      fileStats.set(rel, fileStat);
      if (!fileStat) problems.push(`Missing: ${rel}`);
      else if (!fileStat.isFile()) problems.push(`Invalid: ${rel} (expected a file)`);
    }
    if (fileStats.get("PROJECT.md")?.isFile()) {
      await checkPlaceholders(root, problems);
    }
  }
  if (problems.length > 0) {
    for (const problem of problems) console.log(problem);
    console.log(`Doctor failed: ${problems.length} problem(s) found in ${root}`);
    process.exitCode = 1;
  } else {
    console.log(`OK: ${root} is a valid studio project`);
  }
}

// src/cli/help.ts
var HELP = `Usage:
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

// src/cli/index.ts
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error(HELP);
    process.exitCode = 1;
    return;
  }
  const [command, ...rest] = args;
  if (command === "--help" || command === "-h" || command === "help") {
    console.log(HELP);
    return;
  }
  if (command === "create") {
    const parsed = parseCreateArgs(rest);
    if (parsed.help) {
      console.log(HELP);
      return;
    }
    await createProject(parsed);
    return;
  }
  if (command === "doctor") {
    const parsed = parseDoctorArgs(rest);
    if (parsed.help) {
      console.log(HELP);
      return;
    }
    await doctor(parsed.target);
    return;
  }
  fail(`Unknown command: ${command}`);
}
try {
  await main();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
