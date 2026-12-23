// The helpers the use cases of every feature share (toolkit/tools/app/shared/files.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exists, pathIn, readDesign, readDesignToEdit, readExistingBytes, walk, walkFiles } from '../../dist/toolkit/tools/app/shared/files.mjs';
import { byName } from '../../dist/toolkit/tools/app/shared/names.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { MemoryProjectFiles } from './helpers/memory-project-files.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';

test('pathIn puts a name in a folder, and the root of the design is the empty folder', () => {
  assert.equal(pathIn('ui/pages', 'home'), 'ui/pages/home');
  assert.equal(pathIn('', 'design.json'), 'design.json');
});

test('walk: a folder before the folders it holds, the last folder met first as the recursive readdir of Node does, names in order', async () => {
  const files = new MemoryDesignFiles({ 'base/b.json': '', 'base/z/inner.json': '', 'base/a/deep/x.json': '', 'base/a/y.json': '', 'base/m.css': '', other: '' });
  assert.deepEqual((await walk(files, 'base')).map(({ path, name, parent, folder }) => ({ path, name, parent, folder })), [
    { path: 'a', name: 'a', parent: '', folder: true },
    { path: 'b.json', name: 'b.json', parent: '', folder: false },
    { path: 'm.css', name: 'm.css', parent: '', folder: false },
    { path: 'z', name: 'z', parent: '', folder: true },
    { path: 'z/inner.json', name: 'inner.json', parent: 'z', folder: false },
    { path: 'a/deep', name: 'deep', parent: 'a', folder: true },
    { path: 'a/y.json', name: 'y.json', parent: 'a', folder: false },
    { path: 'a/deep/x.json', name: 'x.json', parent: 'a/deep', folder: false },
  ]);
  assert.deepEqual(await walk(files, 'none'), []);
  assert.deepEqual((await walk(files, '')).map(({ path }) => path).slice(0, 2), ['base', 'other']);
  // the files come in the order of the sorted names, a folder's files together (the order of the baselines of the delivery)
  assert.deepEqual(await walkFiles(files, 'base'), ['base/a/deep/x.json', 'base/a/y.json', 'base/b.json', 'base/m.css', 'base/z/inner.json']);
});

test('byPath: the paths of a folder come together, names in order, a path before the paths below it', async () => {
  const { byPath } = await import('../../dist/toolkit/tools/app/shared/names.mjs');
  assert.deepEqual(['b/a', 'a/z', 'a', 'B', 'a/b/c', 'a/B'].sort(byPath), ['a', 'a/B', 'a/b/c', 'a/z', 'B', 'b/a']);
});

test('walk: names are in the order of a Windows folder (upper case first, then by code unit)', async () => {
  const files = new MemoryDesignFiles({ 'f/b': '', 'f/B': '', 'f/a': '', 'f/C': '' });
  assert.deepEqual((await walk(files, 'f')).map(({ name }) => name), ['a', 'B', 'b', 'C']);
});

test('walk: the same paths as the real recursive readdir of Node, each folder before what it holds, each folder\'s names in the order of byName', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-walk-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of ['Beta/inner/x.txt', 'Beta/w.txt', 'alpha/deep/y.txt', 'alpha/z.txt', 'alpha/Q.txt', 'b.txt', 'A.txt']) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), '');
  }
  // What is compared, on every file system: the set of paths, that a folder comes before the paths below it, and the names of each
  // folder once sorted with byName. The order of the names inside a folder is the file system's (Windows sorts, Linux does not), so
  // the real listing is sorted per folder before it is compared; the order across folders is proven by the tests above.
  const listed = (path: string) => readdirSync(join(root, path), { withFileTypes: true }).map((entry) => ({ name: entry.name, folder: entry.isDirectory() }));
  const real = (await readdir(root, { recursive: true })).map((path) => path.split('\\').join('/'));
  const mine = (await walk({ list: async (path: string) => listed(path) }, '')).map(({ path }) => path);
  assert.deepEqual([...mine].sort(), [...real].sort());
  for (const order of [mine, real]) for (const path of order) assert.equal(!path.includes('/') || order.indexOf(path.slice(0, path.lastIndexOf('/'))) < order.indexOf(path), true, path);
  const perFolder = (paths: readonly string[], sorted: boolean) => {
    const folders = new Map<string, string[]>();
    for (const path of paths) folders.set(path.slice(0, Math.max(0, path.lastIndexOf('/'))), [...(folders.get(path.slice(0, Math.max(0, path.lastIndexOf('/')))) ?? []), path.slice(path.lastIndexOf('/') + 1)]);
    return [...folders].map(([folder, names]): [string, string[]] => [folder, sorted ? names.sort((x, y) => byName({ name: x }, { name: y })) : names]).sort(([x], [y]) => (x < y ? -1 : 1));
  };
  assert.deepEqual(perFolder(mine, false), perFolder(real, true));
});

test('exists tells a file or a folder, readExistingBytes gives the bytes or the file-missing error', async () => {
  const files = new MemoryProjectFiles({ 'a/b.bin': new Uint8Array([1, 2]) });
  assert.deepEqual([await exists(files, 'a'), await exists(files, 'a/b.bin'), await exists(files, 'a/c')], [true, true, false]);
  assert.deepEqual([...(await readExistingBytes(files, 'a/b.bin'))], [1, 2]);
  await refusedLater(() => readExistingBytes(files, 'a/c.bin'), 'file-missing', 'No such file: a/c.bin', { path: 'a/c.bin', file: files.locate('a/c.bin') });
});

test('withCleanup: the work, then every clean-up even after one that failed; what is thrown never hides the error of the work', async () => {
  const { withCleanup } = await import('../../dist/toolkit/tools/app/shared/cleanup.mjs');
  const events: string[] = [];
  const step = (name: string, error?: unknown) => async () => {
    events.push(name);
    if (error) throw error;
  };
  assert.equal(await withCleanup(async () => 'result', [step('a'), step('b')]), 'result');
  const boom = new Error('boom');
  await assert.rejects(withCleanup(async () => { throw boom; }, [step('a')]), (error) => error === boom);
  // a clean-up that fails after a good work is the error; several are an AggregateError
  const one = new Error('one');
  await assert.rejects(withCleanup(async () => 'ok', [step('a', one), step('b')]), (error) => error === one);
  const two = new Error('two');
  await assert.rejects(withCleanup(async () => 'ok', [step('a', one), step('b', two)]), (error) => error instanceof AggregateError && error.message === 'one' && error.errors[0] === one && error.errors[1] === two);
  // both failed: the AggregateError holds the error of the work first
  await assert.rejects(withCleanup(async () => { throw boom; }, [step('a', one)]), (error) => error instanceof AggregateError && error.message === 'boom' && error.errors[0] === boom && error.errors[1] === one);
  // a thing that is not an Error is thrown as it is, and named by its text
  await assert.rejects(withCleanup(async () => { throw 'text'; }, [step('a', 'also text')]), (error) => error instanceof AggregateError && error.message === 'text');
  assert.deepEqual(events, ['a', 'b', 'a', 'a', 'b', 'a', 'b', 'a', 'a']);
});

test('filesAmong keeps the files: not a folder, not what is not there, in the order given', async () => {
  const { filesAmong } = await import('../../dist/toolkit/tools/app/shared/files.mjs');
  const files = new MemoryProjectFiles({ 'a/b.txt': '', 'c.txt': '' });
  assert.deepEqual(await filesAmong(files, ['c.txt', 'a', 'gone.txt', 'a/b.txt']), ['c.txt', 'a/b.txt']);
  assert.deepEqual(await filesAmong(files, []), []);
});

test('a name with a backslash is not a file to read and is not asked about; its folder stands for its content', async () => {
  const { filesAmong, filesUnder, countFiles } = await import('../../dist/toolkit/tools/app/shared/files.mjs');
  const files = new MemoryProjectFiles({ 'a/b\\c.txt': '', 'a/d\\e/f.txt': '', 'a/g.txt': '' });
  assert.deepEqual(await filesAmong(files, ['a/b\\c.txt', 'a/g.txt']), ['a/g.txt']);
  assert.deepEqual(await filesUnder(files, 'a'), ['a/b\\c.txt', 'a/d\\e', 'a/g.txt']);
  assert.equal(await countFiles(files, 'a'), 3);
});

test('a git folder counts as one file of the folder that holds it, so that the folder is not empty (DT-39)', async () => {
  const { countFiles, filesUnder } = await import('../../dist/toolkit/tools/app/shared/files.mjs');
  const files = new MemoryProjectFiles({ 'a/.git/config': 'x' });
  assert.deepEqual(await filesUnder(files, 'a'), ['a/.git']);
  assert.equal(await countFiles(files, 'a'), 1);
});

test('readDesign and readDesignToEdit: a design.json that is not JSON is file-not-json, nothing of its text quoted', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{"delivery":{"repository":s3cr3t@git.example.test}}' });
  await refusedNotJson(() => readDesign(files), 'design.json');
  await refusedNotJson(() => readDesignToEdit(files), 'design.json');
});
