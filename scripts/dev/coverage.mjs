// Coverage of the tested code, with a 90 % threshold on lines, functions and branches (development tool, not shipped).
// The scope is the list in tests/coverage-scope.json: each refactored layer adds its files, so the threshold always
// applies to the code that has its tests. Needs Node >= 22.8 (the coverage threshold flags).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layersFor } from './lib/rules.mjs';
import { testFiles } from './lib/files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 8)) {
  console.error('Coverage thresholds need Node >= 22.8.');
  process.exit(2);
}
const { include } = JSON.parse(readFileSync(join(ROOT, 'tests', 'coverage-scope.json'), 'utf8'));
if (!Array.isArray(include)) {
  console.error('tests/coverage-scope.json: "include" must be an array of globs.');
  process.exit(2);
}
if (!include.length) {
  console.log('Coverage scope is empty.');
  process.exit(0);
}
const args = ['--test', '--test-timeout=60000', '--experimental-test-coverage', '--test-coverage-lines=90', '--test-coverage-functions=90',
  '--test-coverage-branches=90', ...include.map((glob) => `--test-coverage-include=${glob}`), ...testFiles(ROOT, layersFor('all'))];
process.exit(spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' }).status ?? 1);
