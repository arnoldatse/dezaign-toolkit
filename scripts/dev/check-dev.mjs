// L1 of the development loop (development tool, not shipped), started with `npm run check:dev`. Every problem is reported.
//   1. syntax of every .js / .mjs file (node --check) and of every .json file
//   2. format of code, JSON, CSS, HTML and Markdown under bin/, toolkit/, types/, scripts/, tests/ (rules in lib/rules.mjs)
//   3. the layers: the files of toolkit/tools and toolkit/lib that are in a layer import only what it may (check-layers.mjs)
//   4. the build of dist/ (the TypeScript is type-checked there); a failed build stops L1, what follows would be about an old dist/
//   5. package content: what `dist/` would publish is what the package ships (check-package.mjs)
//   6. the design check of the example, every test (the eight languages' keys included) and the traceability
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatProblems } from './lib/rules.mjs';
import { slashed, walk } from './lib/files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const problems = [];
const rel = (path) => slashed(ROOT, path);
const sources = ['bin', 'toolkit', 'types', 'scripts', 'tests'].flatMap((dir) => walk(join(ROOT, dir)));

function run(label, command, args) {
  // the default buffer (1 MB) would stop a long test run and cut what it said
  const result = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) problems.push(`${label} failed\n${result.error?.message ?? ''}${result.stdout ?? ''}${result.stderr ?? ''}`);
  return result;
}

for (const file of sources.filter((path) => /\.m?js$/.test(path))) run(`syntax: ${rel(file)}`, process.execPath, ['--check', file]);
for (const file of sources.filter((path) => path.endsWith('.json'))) {
  try { JSON.parse(readFileSync(file, 'utf8')); } catch (error) { problems.push(`syntax: ${rel(file)}: ${error.message}`); }
}
for (const file of sources.filter((path) => /\.(m?[jt]s|json|css|html|md)$/.test(path))) problems.push(...formatProblems(rel(file), readFileSync(file, 'utf8')));

run('layers', process.execPath, ['scripts/dev/check-layers.mjs']);
if (run('build', process.execPath, ['scripts/dev/build.mjs']).status === 0) checkBuilt();

// what reads dist/
function checkBuilt() {
  run('package', process.execPath, ['scripts/dev/check-package.mjs']);
  run('design check', process.execPath, ['dist/toolkit/tools/check.mjs']);
  run('tests', process.execPath, ['scripts/dev/test.mjs', 'all', '--no-build']);
  run('traceability', process.execPath, ['scripts/dev/check-traceability.mjs']);
}

// never process.exit() here: on a pipe it drops what is not written yet, so a long report would lose its end (CR-35)
if (problems.length) {
  console.error(problems.join('\n\n'));
  console.error(`\nL1: ${problems.length} problem(s)`);
  process.exitCode = 1;
} else console.log('L1: OK');
