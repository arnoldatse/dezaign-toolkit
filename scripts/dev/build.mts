// The build (development tool, not shipped), started with `npm run build`: stages the complete package in dist/ (git-ignored).
//   node scripts/dev/build.mts [root]      root: the repository to build (default: this one)
// The TypeScript of bin/ and toolkit/ is compiled, every other shipped file is copied as it is, and package.json loses what
// only the repository needs. The toolkit's own texts, one TypeScript file per language, are published as JSON. dist/ is
// synchronized, never emptied: other processes may be reading it, so a file is written only when its content changed (a
// second build writes nothing), and every call on a busy file is tried again. After a successful build dist/ holds exactly
// the wanted files; a build that fails before writing leaves dist/ untouched. The temporary folder of a build that was
// stopped is removed by a later build, one hour after. The rules are in lib/build.mts.
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TEMP_PREFIX, dictionaryJson, dictionaryJsonPath, differences, isCompiled, isPureSource, isStaged, leftOver, publishedManifest, removeStaleTempFolders, whenFree, writtenTwice } from './lib/build.mts';
import type { Present, RootFolders } from './lib/build.mts';
import { slashed, walk } from './lib/files.mts';
import { PACKAGE_ROOTS } from './lib/rules.mts';
import { runTsc } from './lib/tsc.mts';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');

const pause = (milliseconds: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
const free = <T,>(work: () => T) => whenFree(work, pause);

const hashOf = (path: string) => free(() => createHash('sha1').update(readFileSync(path)).digest('hex'));

/** The files of the folders and files the package is made of, relative to the root. */
function repositoryFiles() {
  return PACKAGE_ROOTS
    .map((name) => join(ROOT, name))
    .filter((path) => existsSync(path))
    .flatMap((path) => (lstatSync(path).isDirectory() ? walk(path) : [path]))
    .map((path) => slashed(ROOT, path));
}

/** The compiled files, in a folder of their own; tsc refuses a project with no input, so none is run without a source. */
function compileSources(sources: string[], out: string) {
  if (!sources.some(isCompiled)) return [];
  if (sources.some(isPureSource)) runTsc(['-p', 'tsconfig.pure.json'], ROOT, 'Build');
  // the project emits nothing when run by hand: nothing compiled is ever written beside a source (CR-41)
  runTsc(['-p', 'tsconfig.build.json', '--noEmit', 'false', '--outDir', out], ROOT, 'Build');
  return existsSync(out) ? walk(out).map((path) => slashed(out, path)) : [];
}

/** The default export of a compiled dictionary; a failure names its source. */
async function textsOf(compiled: string, source: string): Promise<unknown> {
  try {
    return (await import(pathToFileURL(compiled).href) as { default: unknown }).default;
  } catch (error) {
    throw new Error(`Build: ${source} could not be loaded: ${(error as Error).message}`, { cause: error });
  }
}

/**
 * The compiled files to publish, as [path in dist/, the file to copy there]. A dictionary of the toolkit is imported and
 * written as JSON in place of its .js and its declaration.
 */
async function publishedOutputs(compiled: string[], out: string, temp: string): Promise<[string, string][]> {
  const dictionaries = compiled.filter(dictionaryJsonPath);
  const replaced = new Set(dictionaries.flatMap((path) => [path, path.replace(/js$/, 'd.ts')]));
  const json = await Promise.all(dictionaries.map(async (path, index): Promise<[string, string]> => {
    const source = path.replace(/js$/, 'ts');
    const file = join(temp, `dictionary-${index}.json`);
    writeFileSync(file, dictionaryJson(source, await textsOf(join(out, path), source)));
    // the list holds only the files that have a JSON path
    return [dictionaryJsonPath(path)!, file];
  }));
  return [...compiled.filter((path) => !replaced.has(path)).map((path): [string, string] => [path, join(out, path)]), ...json];
}

/** path in dist/ -> the file to copy there and its hash. Everything is made in `temp` before dist/ is touched. */
async function wantedFiles(temp: string) {
  const sources = repositoryFiles();
  const out = join(temp, 'out');
  const compiled = compileSources(sources, out);
  const copied = sources.filter(isStaged);
  const twice = writtenTwice(copied, compiled);
  if (twice.length) throw new Error(`Build: a JavaScript file and a TypeScript file give the same output: ${twice.join(', ')}`);
  const manifest = join(temp, 'package.json');
  const published = publishedManifest(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')));
  // written before the dictionaries are imported: it says that the compiled files below it are modules
  writeFileSync(manifest, `${JSON.stringify(published, null, 2)}\n`);
  const outputs = await publishedOutputs(compiled, out, temp);
  const both = writtenTwice(copied, outputs.map(([path]) => path));
  if (both.length) throw new Error(`Build: a JSON file and a dictionary give the same output: ${both.join(', ')}`);
  const origins: [string, string][] = [
    ...copied.map((path): [string, string] => [path, join(ROOT, path)]),
    ...outputs,
    ['package.json', manifest],
  ];
  return new Map(origins.map(([path, from]) => [path, { from, hash: hashOf(from) }]));
}

/** What dist/ holds: every entry, a link included (it is never followed). Another build may remove an entry meanwhile. */
function present(folder = DIST, found: Present = { files: new Map(), folders: [] }): Present {
  let entries;
  try {
    entries = free(() => readdirSync(folder, { withFileTypes: true }));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return found;
    throw error;
  }
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      found.folders.push(slashed(DIST, path));
      present(path, found);
    } else if (entry.isFile()) addFile(found, path);
    else found.files.set(slashed(DIST, path), 'link');
  }
  return found;
}

function addFile(found: Present, path: string) {
  try {
    found.files.set(slashed(DIST, path), hashOf(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function removeFolderIfEmpty(path: string) {
  try {
    free(() => rmdirSync(path));
  } catch (error) {
    // another build removed it, or is writing into it: the last verification tells
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && (error as NodeJS.ErrnoException).code !== 'ENOTEMPTY') throw error;
  }
}

/** A read-only file (the attribute of its source) could not be replaced on Windows. */
const makeWritable = (path: string) => chmodSync(path, statSync(path).mode | 0o200);

/** The file is written whole, by a rename. */
function writeFile(from: string, target: string, staged: string) {
  free(() => copyFileSync(from, staged));
  makeWritable(staged);
  free(() => mkdirSync(dirname(target), { recursive: true }));
  free(() => {
    if (lstatSync(target, { throwIfNoEntry: false })?.isFile()) makeWritable(target);
    renameSync(staged, target);
  });
}

/** What is not wanted goes first: it may stand where a wanted file or folder goes. */
function synchronize(wanted: Awaited<ReturnType<typeof wantedFiles>>, temp: string) {
  const hashes = new Map([...wanted].map(([path, file]) => [path, file.hash]));
  const { write, remove, folders } = differences(hashes, present());
  for (const path of remove) free(() => rmSync(join(DIST, path), { force: true }));
  for (const folder of folders) removeFolderIfEmpty(join(DIST, folder));
  // what is to be written comes from the wanted files
  write.forEach((path, index) => writeFile(wanted.get(path)!.from, join(DIST, path), join(temp, `write-${index}`)));
  const wrong = leftOver(hashes, present());
  if (wrong) throw new Error(wrong);
}

/** The folders of the root, as the removal of the temporary folders of stopped builds reads and removes them. */
const rootFolders: RootFolders = {
  list: () => readdirSync(ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name),
  modified: (name) => statSync(join(ROOT, name), { throwIfNoEntry: false })?.mtimeMs,
  remove: (name) => rmSync(join(ROOT, name), { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }),
  warn: (message) => console.warn(message),
};

async function build() {
  if (free(() => lstatSync(DIST, { throwIfNoEntry: false }))?.isSymbolicLink()) throw new Error('Build: dist/ is a link; remove it');
  removeStaleTempFolders(rootFolders, Date.now());
  // next to dist/, so that a rename never crosses two disks
  const temp = mkdtempSync(join(ROOT, TEMP_PREFIX));
  try {
    synchronize(await wantedFiles(temp), temp);
  } finally {
    // tried again while busy: an error here would replace the one of the build
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
}

// never process.exit() here: on a pipe it drops what is not written yet (CR-35)
try {
  await build();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
