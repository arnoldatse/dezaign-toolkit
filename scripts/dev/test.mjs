// Runs the unit tests of one layer, or of a layer and the layers that depend on it (development tool, not shipped).
//   node scripts/dev/test.mjs <layer>                 core | app | details | e2e | legacy | tooling
//   node scripts/dev/test.mjs <layer> --dependents    the layer and every layer above it, then legacy (core -> core, app, details)
//   node scripts/dev/test.mjs all                     every folder
// Extra arguments after "--" go to node --test.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layersFor } from './lib/rules.mjs';
import { testFiles } from './lib/files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const args = process.argv.slice(2);
const split = args.indexOf('--');
const [layer, ...flags] = split === -1 ? args : args.slice(0, split);
const extra = split === -1 ? [] : args.slice(split + 1);

let folders;
try {
  folders = layersFor(layer, flags);
} catch (error) {
  console.error(`${error.message}\nUsage: node scripts/dev/test.mjs <core|app|details|e2e|legacy|tooling|all> [--dependents] [-- node --test args]`);
  process.exit(2);
}
const files = testFiles(ROOT, folders);
if (!files.length) {
  console.log(`No test yet in: ${folders.join(', ')}`);
  process.exit(0);
}
const result = spawnSync(process.execPath, ['--test', '--test-timeout=60000', ...extra, ...files], { cwd: ROOT, stdio: 'inherit' });
process.exit(result.status ?? 1);
