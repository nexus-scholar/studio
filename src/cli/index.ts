// Entry point for the Studio CLI. esbuild bundles this file into studio.mjs
// at the repository root; every other module here is internal.
import { parseCreateArgs, parseDoctorArgs } from './args.ts';
import { createProject } from './create.ts';
import { doctor } from './doctor.ts';
import { fail } from './errors.ts';
import { HELP } from './help.ts';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error(HELP);
    process.exitCode = 1;
    return;
  }
  const [command, ...rest] = args;
  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return;
  }
  if (command === 'create') {
    const parsed = parseCreateArgs(rest);
    if (parsed.help) {
      console.log(HELP);
      return;
    }
    await createProject(parsed);
    return;
  }
  if (command === 'doctor') {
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
