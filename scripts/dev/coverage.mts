// Coverage of the tested code, with a 90 % threshold on lines, functions and branches (development tool, not shipped).
// The scope is the list in tests/coverage-scope.json: each refactored layer adds its files, so the threshold always
// applies to the code that has its tests.
// The end-to-end tests are not run here: a layer's coverage comes from its own tests (CR-10), and L1 already runs them.
// The package is built first (the tests run dist/); --no-build skips it.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layersFor } from './lib/rules.mts';
import { testFiles } from './lib/files.mts';
import { runBuild } from './lib/run-build.mts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const { include }: { include: string[] } = JSON.parse(readFileSync(join(ROOT, 'tests', 'coverage-scope.json'), 'utf8'));
if (!Array.isArray(include)) {
  console.error('tests/coverage-scope.json: "include" must be an array of globs.');
  process.exit(2);
}
if (!include.length) {
  console.log('Coverage scope is empty.');
  process.exit(0);
}
// an old dist/ is never measured: a failed build stops here
if (!process.argv.includes('--no-build') && !runBuild()) process.exit(1);
// One test file at a time (see test.mts).
const args = ['--test', '--test-timeout=60000', '--test-concurrency=1', '--experimental-test-coverage', '--test-coverage-lines=90', '--test-coverage-functions=90',
  '--test-coverage-branches=90', ...include.map((glob) => `--test-coverage-include=${glob}`), ...testFiles(ROOT, layersFor('all').filter((layer) => layer !== 'e2e'))];
process.exit(spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' }).status ?? 1);
