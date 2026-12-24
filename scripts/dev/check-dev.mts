// L1 of the development loop (development tool, not shipped), started with `npm run check:dev`. Every problem is reported.
//   1. syntax of every .js / .mjs file (node --check) and of every .json file
//   2. format of code, JSON, CSS, HTML and Markdown under bin/, toolkit/, types/, scripts/, tests/ (rules in lib/rules.mts)
//      and no test file under tests/ that the runner would leave out
//   3. the layers: the files of toolkit/tools and toolkit/lib that are in a layer import only what it may (check-layers.mts)
//   4. the build of dist/ (the TypeScript is type-checked there); a failed build stops L1, what follows would be about an old dist/
//   5. package content: what `dist/` would publish is what the package ships (check-package.mts)
//   6. the types of the scripts and tests, which Node runs without checking them (check-types.mts)
//   7. the design check of the example, every test (the eight languages' keys included) and the traceability
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatProblems, layersFor } from './lib/rules.mts';
import { slashed, unrunTestFiles, walk } from './lib/files.mts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const problems: string[] = [];
const rel = (path: string) => slashed(ROOT, path);
const sources = ['bin', 'toolkit', 'types', 'scripts', 'tests'].flatMap((dir) => walk(join(ROOT, dir)));

function run(label: string, command: string, args: readonly string[]) {
  // the default buffer (1 MB) would stop a long test run and cut what it said
  const result = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) problems.push(`${label} failed\n${result.error?.message ?? ''}${result.stdout ?? ''}${result.stderr ?? ''}`);
  return result;
}

for (const file of sources.filter((path) => /\.m?js$/.test(path))) run(`syntax: ${rel(file)}`, process.execPath, ['--check', file]);
for (const file of sources.filter((path) => path.endsWith('.json'))) {
  try { JSON.parse(readFileSync(file, 'utf8')); } catch (error) { problems.push(`syntax: ${rel(file)}: ${(error as Error).message}`); }
}
for (const file of sources.filter((path) => /\.(m?[jt]s|json|css|html|md)$/.test(path))) problems.push(...formatProblems(rel(file), readFileSync(file, 'utf8')));
for (const file of unrunTestFiles(ROOT, layersFor('all'))) problems.push(`tests: ${file} never runs: only .test.mts files in a folder of the runner do`);

run('layers', process.execPath, ['scripts/dev/check-layers.mts']);
if (run('build', process.execPath, ['scripts/dev/build.mts']).status === 0) checkBuilt();

// what reads dist/
function checkBuilt() {
  run('package', process.execPath, ['scripts/dev/check-package.mts']);
  run('types', process.execPath, ['scripts/dev/check-types.mts']);
  run('design check', process.execPath, ['dist/toolkit/tools/check.mjs']);
  run('tests', process.execPath, ['scripts/dev/test.mts', 'all', '--no-build']);
  run('traceability', process.execPath, ['scripts/dev/check-traceability.mts']);
}

// never process.exit() here: on a pipe it drops what is not written yet, so a long report would lose its end (CR-35)
if (problems.length) {
  console.error(problems.join('\n\n'));
  console.error(`\nL1: ${problems.length} problem(s)`);
  process.exitCode = 1;
} else console.log('L1: OK');
