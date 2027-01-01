// The layer check of L1 (development tool, not shipped): the files of toolkit/ that are in a layer (core, app, details) import
// only what their layer may import, and a file of the front-end in no layer is an entry point on a closed list. The rules are
// in lib/layers.mts (plan DT-19, decision D3).
//   node scripts/dev/check-layers.mts [root]      root: the repository to check (default: this one)
// The sources are read, not dist/: JavaScript and TypeScript, declaration files left out.
// It passes while no layer folder exists yet.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slashed, walk } from './lib/files.mts';
import { checkLayers, isLayerSource } from './lib/layers.mts';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../..', import.meta.url));
const TOOLKIT = join(ROOT, 'toolkit');
const files = (existsSync(TOOLKIT) ? walk(TOOLKIT) : [])
  .filter(isLayerSource)
  .map((path) => ({ path: slashed(ROOT, path), source: readFileSync(path, 'utf8') }))
  .sort((a, b) => (a.path < b.path ? -1 : 1));
const { problems, checked } = checkLayers(files);
// never process.exit() here: on a pipe it drops what is not written yet (CR-35)
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\nLayers: ${problems.length} problem(s)`);
  process.exitCode = 1;
} else console.log(`Layers: OK (${checked} file(s) in a layer)`);
