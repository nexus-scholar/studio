/**
 * Builds the checked-in Studio bundles from their TypeScript sources.
 *
 * Usage:
 *   node scripts/build.mts          write every output
 *   node scripts/build.mts --check  fail when a checked-in output is stale
 *
 * The CLI is bundled for Node 24 as ESM. Player, guided and example files are
 * classic browser scripts (IIFE). guided.js and motion.js additionally keep a
 * CommonJS export because the Node tests require() them, which is also why
 * package.json does not declare "type": "module": .js stays CommonJS while
 * .mts tests and the .mjs CLI are ESM by extension.
 */
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');

interface Target {
  entry: string;
  outfile: string;
  format: 'esm' | 'iife';
  platform: 'node' | 'browser';
  target: 'node24' | 'es2020';
  /**
   * esbuild globalName. Only for entries that export a namespace and do not
   * install their own public global.
   */
  globalName?: string;
  /** Export the IIFE namespace on module.exports. */
  commonjs?: boolean;
  /**
   * Export this global on module.exports instead. For entries that install
   * their own public global (and therefore need no globalName).
   */
  commonjsGlobal?: string;
  shebang?: boolean;
}

const examples = ['animation', 'interactive', 'guided', 'motion'] as const;

const targets: Target[] = [
  {
    entry: 'src/cli/index.ts',
    outfile: 'studio.mjs',
    format: 'esm',
    platform: 'node',
    target: 'node24',
    shebang: true,
  },
  {
    entry: 'src/player/index.ts',
    outfile: 'template/studio/player/player.js',
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
  },
  {
    entry: 'src/guided/index.ts',
    outfile: 'template/studio/player/guided.js',
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    globalName: 'StudioGuided',
    commonjs: true,
  },
  {
    entry: 'src/guided/panel.ts',
    outfile: 'template/studio/player/guided-panel.js',
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
  },
  ...examples.map((name): Target => ({
    entry: `src/examples/${name}.ts`,
    outfile: `examples/${name}.js`,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    ...(name === 'motion' ? { commonjsGlobal: 'StudioMotion' } : {}),
  })),
];

// esbuild's IIFE keeps globalName in a local variable. In a classic script that
// variable is a browser global, but in Node's CommonJS wrapper it is
// module-scoped: require() would return {}. This footer exports the namespace
// for the entry Node tests require(). Entries that install their own global
// (motion) need no globalName at all: their footer reuses the installed object,
// so the browser surface stays exactly what the entry published.
function commonjsFooter(target: Target): string | undefined {
  if (target.commonjsGlobal) {
    const name = target.commonjsGlobal;
    return [
      '(function (global) {',
      '  if (typeof module === "object" && module && module.exports) {',
      `    if (!global.${name}) throw new Error("${name} was not installed");`,
      `    module.exports = global.${name};`,
      '  }',
      '})(typeof globalThis !== "undefined" ? globalThis : this);',
    ].join('\n');
  }
  if (!target.commonjs || !target.globalName) return undefined;
  const name = target.globalName;
  return `if (typeof module === "object" && module && module.exports) module.exports = ${name};`;
}

async function readIfExists(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function buildTarget(target: Target): Promise<boolean> {
  const footer = commonjsFooter(target);
  const result = await build({
    absWorkingDir: root,
    entryPoints: [target.entry],
    outfile: target.outfile,
    bundle: true,
    format: target.format,
    platform: target.platform,
    target: target.target,
    globalName: target.globalName,
    footer: footer ? { js: footer } : undefined,
    write: false,
    minify: false,
    sourcemap: false,
    legalComments: 'none',
    charset: 'utf8',
    logLevel: 'warning',
  });

  const output = result.outputFiles?.[0];
  if (!output) throw new Error(`esbuild produced no output for ${target.entry}`);
  let contents = output.text;

  if (target.shebang) {
    const source = await readFile(path.join(root, target.entry), 'utf8');
    const hashbang = /^#![^\r\n]*/.exec(source)?.[0];
    if (hashbang && !contents.startsWith('#!')) contents = `${hashbang}\n${contents}`;
  }

  const outfile = path.join(root, target.outfile);
  const current = await readIfExists(outfile);
  if (checkOnly) return current !== contents;

  if (current === contents) {
    console.log(`Unchanged ${target.outfile}`);
    return false;
  }
  await mkdir(path.dirname(outfile), { recursive: true });
  await writeFile(outfile, contents, 'utf8');
  console.log(`Built     ${target.outfile}`);
  return false;
}

const stale: string[] = [];
for (const target of targets) {
  if (await buildTarget(target)) stale.push(target.outfile);
}

if (checkOnly) {
  if (stale.length > 0) {
    console.error('Stale build output:');
    for (const file of stale) console.error(`  ${file}`);
    console.error('Run `npm run build` and commit the regenerated files.');
    process.exitCode = 1;
  } else {
    console.log(`Build output is current (${targets.length} files).`);
  }
}
