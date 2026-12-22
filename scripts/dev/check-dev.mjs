// L1 of the development loop (development tool, not shipped), started with `npm run check:dev`. Every problem is reported.
//   1. syntax of every .js / .mjs file (node --check) and of every .json file
//   2. format of code, JSON, CSS, HTML and Markdown under bin/, toolkit/, scripts/, tests/ (rules in lib/rules.mjs)
//   3. package content: `npm pack --dry-run` lists only what the package ships
//   4. the layers: the files of toolkit/tools and toolkit/lib that are in a layer import only what it may (check-layers.mjs)
//   5. the design check of the example, every test (the eight languages' keys included) and the traceability
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatProblems, forbiddenPackagePaths, packedPaths } from './lib/rules.mjs';
import { walk } from './lib/files.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const problems = [];
const rel = (path) => relative(ROOT, path).split('\\').join('/');
const sources = ['bin', 'toolkit', 'scripts', 'tests'].flatMap((dir) => walk(join(ROOT, dir)));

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
for (const file of sources.filter((path) => /\.(m?js|json|css|html|md)$/.test(path))) problems.push(...formatProblems(rel(file), readFileSync(file, 'utf8')));

// npm is run through node and npm's own script (npm_execpath, set by `npm run`), never through a shell
const npmCli = process.env.npm_execpath;
if (!npmCli || !/^npm/.test(basename(npmCli))) problems.push('package: start L1 with `npm run check:dev` (npm is needed for the pack check)');
else {
  const pack = run('npm pack --dry-run', process.execPath, [npmCli, 'pack', '--dry-run', '--json']);
  try {
    const forbidden = forbiddenPackagePaths(packedPaths(pack.stdout));
    if (forbidden.length) problems.push(`package: files that must not be published: ${forbidden.join(', ')}`);
  } catch (error) { problems.push(`package: ${error.message}`); }
}
run('layers', process.execPath, ['scripts/dev/check-layers.mjs']);
run('design check', process.execPath, ['toolkit/tools/check.mjs']);
run('tests', process.execPath, ['scripts/dev/test.mjs', 'all']);
run('traceability', process.execPath, ['scripts/dev/check-traceability.mjs']);

// never process.exit() here: on a pipe it drops what is not written yet, so a long report would lose its end (CR-35)
if (problems.length) {
  console.error(problems.join('\n\n'));
  console.error(`\nL1: ${problems.length} problem(s)`);
  process.exitCode = 1;
} else console.log('L1: OK');
