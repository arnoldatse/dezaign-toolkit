// The behavior proof of the conversion to TypeScript (development tool, not shipped; removed when the conversion ends).
//   node scripts/dev/compare-emit.mts <base-ref> [root]      root: the repository to compare (default: this one)
// For each TypeScript file of bin/, toolkit/, scripts/ and tests/ (its fixtures left out) whose JavaScript file exists at
// <base-ref>, both are compiled with the options of the build, comments removed and types not checked (an import of a `.mts`
// is written as one of its `.mjs`), and the two outputs are compared. No difference is expected, but the parentheses a
// removed `/** @type */ (x)` cast leaves; any other difference is a defect. Exit code 1 when an output differs.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isTypeSource, javaScriptPath } from './lib/build.mts';
import { slashed, walk } from './lib/files.mts';
import { CODE_FOLDERS } from './lib/rules.mts';
import { runTsc } from './lib/tsc.mts';

const ROOT = process.argv[3] ? resolve(process.argv[3]) : fileURLToPath(new URL('../..', import.meta.url));
/** How long git may take, in milliseconds. */
const GIT_TIMEOUT = 120_000;

function git(...args: string[]) {
  const result = spawnSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, timeout: GIT_TIMEOUT });
  if (result.error) throw new Error(`compare-emit: git ${args[0]} did not answer: ${result.error.message}`);
  return result;
}

const typeSources = () => [...CODE_FOLDERS, 'scripts', 'tests']
  .map((name) => join(ROOT, name))
  .filter((path) => existsSync(path))
  .flatMap((path) => walk(path))
  .map((path) => slashed(ROOT, path))
  .filter((path) => isTypeSource(path) && !path.startsWith('tests/fixtures/'));

function place(folder: string, path: string, content: string | Buffer) {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

/** Compiles the files of one side into its out/ folder. */
function compile(folder: string, files: string[]) {
  place(folder, 'package.json', '{"type":"module"}\n');
  copyFileSync(join(ROOT, 'tsconfig.base.json'), join(folder, 'tsconfig.base.json'));
  const compilerOptions = { allowJs: true, noCheck: true, noResolve: true, rewriteRelativeImportExtensions: true, removeComments: true, declaration: false, noEmitOnError: false, rootDir: '.', outDir: 'out', types: [] };
  place(folder, 'tsconfig.json', JSON.stringify({ extends: './tsconfig.base.json', compilerOptions, files }));
  runTsc(['-p', 'tsconfig.json'], folder, 'compare-emit');
}

/** The JavaScript files the converted ones had at the base, written in the folder of the old side; the others are new. */
function oldSources(base: string, folder: string) {
  const pairs: { source: string; old: string }[] = [];
  for (const source of typeSources()) {
    const old = git('show', `${base}:${javaScriptPath(source)}`);
    if (old.status !== 0) console.log(`${source}: no ${javaScriptPath(source)} at ${base}, not compared`);
    else {
      place(folder, javaScriptPath(source), old.stdout);
      pairs.push({ source, old: javaScriptPath(source) });
    }
  }
  return pairs;
}

function compare(temp: string, pairs: ReturnType<typeof oldSources>) {
  let differing = 0;
  for (const { source, old } of pairs) {
    const before = join('old', 'out', old);
    const after = join('new', 'out', old);
    if (readFileSync(join(temp, before), 'utf8') === readFileSync(join(temp, after), 'utf8')) continue;
    differing += 1;
    console.log(`${source}: the output differs from ${old}`);
    console.log(spawnSync('git', ['diff', '--no-index', '--no-color', before, after], { cwd: temp, encoding: 'utf8', timeout: GIT_TIMEOUT }).stdout);
  }
  return differing;
}

function main(base: string | undefined) {
  if (!base) throw new Error('Usage: node scripts/dev/compare-emit.mts <base-ref> [root]');
  if (git('rev-parse', '--verify', '--quiet', `${base}^{commit}`).status !== 0) throw new Error(`compare-emit: unknown base: ${base}`);
  const temp = mkdtempSync(join(tmpdir(), 'dezaign-emit-'));
  try {
    const pairs = oldSources(base, join(temp, 'old'));
    if (!pairs.length) {
      console.log(`compare-emit: no converted file since ${base}`);
      return;
    }
    for (const { source } of pairs) place(join(temp, 'new'), source, readFileSync(join(ROOT, source)));
    compile(join(temp, 'old'), pairs.map((pair) => pair.old));
    compile(join(temp, 'new'), pairs.map((pair) => pair.source));
    const differing = compare(temp, pairs);
    console.log(`compare-emit: ${pairs.length} file(s) compared, ${differing} differ`);
    if (differing) process.exitCode = 1;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

try {
  main(process.argv[2]);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
