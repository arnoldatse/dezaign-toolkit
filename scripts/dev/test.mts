// Runs the unit tests of one layer, or of a layer and the layers that depend on it (development tool, not shipped).
//   node scripts/dev/test.mts <layer>                 core | app | details | e2e | tooling
//   node scripts/dev/test.mts <layer> --dependents    the layer and every layer above it (core -> core, app, details)
//   node scripts/dev/test.mts all                     every folder
// The package is built first (the tests run what ships, in dist/); --no-build skips it.
// Extra arguments after "--" go to node --test.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layersFor } from './lib/rules.mts';
import { testFiles } from './lib/files.mts';
import { runBuild } from './lib/run-build.mts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const args = process.argv.slice(2);
const split = args.indexOf('--');
const [layer, ...given] = split === -1 ? args : args.slice(0, split);
const flags = given.filter((flag) => flag !== '--no-build');
const extra = split === -1 ? [] : args.slice(split + 1);

let folders: string[];
try {
  folders = layersFor(layer, flags);
} catch (error) {
  console.error(`${(error as Error).message}\nUsage: node scripts/dev/test.mts <core|app|details|e2e|tooling|all> [--dependents] [--no-build] [-- node --test args]`);
  process.exit(2);
}
const files = testFiles(ROOT, folders);
if (!files.length) {
  console.log(`No test yet in: ${folders.join(', ')}`);
  process.exit(0);
}
// an old dist/ is never tested: a failed build stops here
if (!given.includes('--no-build') && !runBuild()) process.exit(1);
// Each browser file starts its own server and browser: one test file at a time on a developer's machine, two in CI (with
// more, a slowed page loses a key or a click that some screen tests send without waiting: DT-163).
const concurrency = `--test-concurrency=${process.env.CI ? 2 : 1}`;
const result = spawnSync(process.execPath, ['--test', '--test-timeout=60000', concurrency, ...extra, ...files], { cwd: ROOT, stdio: 'inherit' });
process.exit(result.status ?? 1);
