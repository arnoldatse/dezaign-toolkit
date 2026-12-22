// The layer check of L1 (development tool, not shipped): the files of toolkit/tools/ and toolkit/lib/ that are in a layer
// (core, app, details) import only what their layer may import. The rules are in lib/layers.mjs (plan DT-19, decision D3).
//   node scripts/dev/check-layers.mjs [root]      root: the repository to check (default: this one)
// The sources are read, not dist/: JavaScript and TypeScript, declaration files left out.
// It passes while no layer folder exists yet.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slashed, walk } from './lib/files.mjs';
import { checkLayers, isLayerSource } from './lib/layers.mjs';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../..', import.meta.url));
const files = ['toolkit/tools', 'toolkit/lib']
  .flatMap((dir) => (existsSync(join(ROOT, dir)) ? walk(join(ROOT, dir)) : []))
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
