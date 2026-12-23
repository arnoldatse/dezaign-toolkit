// The content of the package (development tool, not shipped), started with `npm run check:package`, by L1 and before a
// publication: `npm pack --dry-run ./dist` lists only what the package ships (lib/rules.mts). Build first.
//   node scripts/dev/check-package.mts [root]      root: the repository to check (default: this one)
import { spawnSync } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forbiddenPackagePaths, packedPaths } from './lib/rules.mts';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../..', import.meta.url));

/** @returns what is wrong */
function problem(): string | null {
  // npm is run through node and npm's own script (npm_execpath, set by `npm run`), never through a shell
  const npmCli = process.env.npm_execpath;
  if (!npmCli || !/^npm/.test(basename(npmCli))) return 'package: start it with `npm run` (npm is needed for the pack check)';
  const pack = spawnSync(process.execPath, [npmCli, 'pack', '--dry-run', '--json', './dist'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (pack.error || pack.status !== 0) return `package: npm pack --dry-run failed\n${pack.error?.message ?? ''}${pack.stdout ?? ''}${pack.stderr ?? ''}`;
  const forbidden = forbiddenPackagePaths(packedPaths(pack.stdout));
  return forbidden.length ? `package: files that must not be published: ${forbidden.join(', ')}` : null;
}

// never process.exit() here: on a pipe it drops what is not written yet (CR-35)
try {
  const found = problem();
  if (found) {
    console.error(found);
    process.exitCode = 1;
  } else console.log('Package: OK');
} catch (error) {
  console.error(`package: ${(error as Error).message}`);
  process.exitCode = 1;
}
