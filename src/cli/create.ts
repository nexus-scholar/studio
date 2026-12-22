// `create`: validate the request, stage the explicit template allowlist and
// publish it atomically into a new project folder.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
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
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

import { CliError, errorCode, errorStderr, fail } from './errors.ts';
import { isSameOrInside, statOrNull } from './fs-utils.ts';
import { TEMPLATE_FILES, VERSION } from './manifest.ts';
import { STUDIO_DIR, TEMPLATE_DIR } from './paths.ts';
import { substituteTemplateFields, type TemplateFields } from './template.ts';
import { validateField, validateName } from './validate.ts';

export interface CreateOptions {
  name: string;
  parent?: string;
  git: boolean;
  title?: string;
  language?: string;
  audience?: string;
  subject?: string;
}

// Copy one allowlisted template file. PROJECT.md is the only file whose
// placeholders are substituted; everything else stays byte-identical.
async function copyTemplateFile(
  rel: string,
  stagingDir: string,
  fields: TemplateFields,
): Promise<void> {
  const source = path.join(TEMPLATE_DIR, ...rel.split('/'));
  const dest = path.join(stagingDir, ...rel.split('/'));
  await mkdir(path.dirname(dest), { recursive: true });
  if (rel === 'PROJECT.md') {
    const content = await readFile(source, 'utf8');
    await writeFile(dest, substituteTemplateFields(content, fields), 'utf8');
    return;
  }
  await copyFile(source, dest, constants.COPYFILE_EXCL);
}

function execGitInit(cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('git', ['init', '-b', 'main'], { cwd, shell: false, windowsHide: true }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function initGit(cwd: string): Promise<void> {
  try {
    await execGitInit(cwd);
  } catch (error) {
    const detail = errorStderr(error).trim().split(/\r?\n/).filter(Boolean).pop();
    if (errorCode(error) === 'ENOENT') {
      fail('Failed to initialise Git repository: git executable not found');
    }
    fail(`Failed to initialise Git repository${detail ? `: ${detail}` : ''}`);
  }
}

// The CLI may live inside a Studio checkout, but it must never write a project
// into it. Check the lexical paths first, then the resolved ones so a symlink
// or junction cannot smuggle the destination back inside.
async function assertOutsideStudio(parentDir: string, targetDir: string): Promise<void> {
  const refuse = (): never => fail('Refusing to create a project inside the studio repository');
  if (isSameOrInside(STUDIO_DIR, parentDir) || isSameOrInside(STUDIO_DIR, targetDir)) {
    refuse();
  }
  try {
    const [studioReal, parentReal] = await Promise.all([
      realpath(STUDIO_DIR),
      realpath(parentDir),
    ]);
    const targetReal = path.join(parentReal, path.basename(targetDir));
    if (isSameOrInside(studioReal, parentReal) || isSameOrInside(studioReal, targetReal)) {
      refuse();
    }
  } catch (error) {
    if (error instanceof CliError) throw error;
    // Lexical check above already ran; ignore realpath failures here.
  }
}

export async function createProject(options: CreateOptions): Promise<void> {
  const { name, git, parent } = options;
  validateName(name);
  const fields: TemplateFields = {
    title: options.title === undefined ? name : validateField('--title', options.title),
    language:
      options.language === undefined ? 'Undecided' : validateField('--language', options.language),
    audience:
      options.audience === undefined ? 'Undecided' : validateField('--audience', options.audience),
    subject:
      options.subject === undefined ? 'Undecided' : validateField('--subject', options.subject),
  };
  if (parent !== undefined && parent === '') fail('--parent requires a path');

  const parentDir = path.resolve(parent ?? process.cwd());
  const parentStat = await statOrNull(parentDir);
  if (!parentStat) fail(`Parent folder does not exist: ${parentDir}`);
  if (!parentStat.isDirectory()) fail(`Parent is not a folder: ${parentDir}`);

  const targetDir = path.join(parentDir, name);
  await assertOutsideStudio(parentDir, targetDir);

  if (await statOrNull(targetDir, lstat)) {
    fail(`Destination already exists: ${targetDir}`);
  }

  const missingTemplates: string[] = [];
  for (const rel of TEMPLATE_FILES) {
    const sourceStat = await statOrNull(path.join(TEMPLATE_DIR, ...rel.split('/')));
    if (!sourceStat?.isFile()) missingTemplates.push(rel);
  }
  if (missingTemplates.length > 0) {
    fail(
      `Missing template file(s): ${missingTemplates.map((rel) => `template/${rel}`).join(', ')}`,
    );
  }

  let stagingDir: string | null = null;
  let claimed = false;
  try {
    stagingDir = await mkdtemp(path.join(parentDir, '.studio-staging-'));
    for (const rel of TEMPLATE_FILES) {
      await copyTemplateFile(rel, stagingDir, fields);
    }
    await mkdir(path.join(stagingDir, 'studio'), { recursive: true });
    await mkdir(path.join(stagingDir, 'assets'), { recursive: true });
    await mkdir(path.join(stagingDir, 'content'), { recursive: true });
    await writeFile(
      path.join(stagingDir, 'studio', 'version.json'),
      `${JSON.stringify({ version: VERSION, files: [...TEMPLATE_FILES] }, null, 2)}\n`,
      'utf8',
    );
    if (git) await initGit(stagingDir);

    // Claim the destination exclusively, then publish the staged entries.
    // A competitor that loses the claim cleans up only its own staging.
    try {
      await mkdir(targetDir);
    } catch (error) {
      const code = errorCode(error);
      if (code === 'EEXIST' || code === 'ENOTEMPTY') {
        fail(`Destination already exists: ${targetDir}`);
      }
      throw error;
    }
    claimed = true;
    for (const entry of await readdir(stagingDir)) {
      await rename(path.join(stagingDir, entry), path.join(targetDir, entry));
    }
    await rmdir(stagingDir);
    stagingDir = null;
  } catch (error) {
    if (claimed) await rm(targetDir, { recursive: true, force: true }).catch(() => {});
    if (stagingDir) await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  console.log(`Created ${targetDir}`);
}
