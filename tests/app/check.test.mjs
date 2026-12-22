// The use case of `npm run check`, on the in-memory design (behavior of check.mjs of 0.1.x). The designs and the lines they give are
// in helpers/check-scenarios.mjs (the lines were compared with the command on the same files). The use cases of the shapes, the
// documents and the journal are the real ones, wired as the composition root will wire them (CR-14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CheckDesignUseCase } from '../../dist/toolkit/tools/app/check/use-cases.mjs';
import { filesWith, lenient } from '../../dist/toolkit/tools/app/check/reads.mjs';
import { ListShapesUseCase } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import { ListDocumentsUseCase, ReadDocumentUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { ReadChangesUseCase, ReadDecisionsUseCase } from '../../dist/toolkit/tools/app/journal/use-cases.mjs';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mjs';
import { MemoryFileTimes } from './helpers/memory-file-times.mjs';
import { CONFIG, validDesign } from './helpers/check-design.mjs';
import { SCENARIOS } from './helpers/check-scenarios.mjs';
import { refusedLater } from './helpers/refused.mjs';

const clock = new FixedClock();
const withoutNulls = (files) => Object.fromEntries(Object.entries(files).filter(([, text]) => text !== null));

/** The use case on a design: the valid one changed by `files` (null removes a file), or only the files of `only`; `times` and `shapes` as in the scenarios. */
function setup({ config = CONFIG, files = {}, only = null, times = {}, shapes = {}, clockOf = clock } = {}) {
  const design = new MemoryDesignFiles(only ?? withoutNulls({ ...validDesign(config), ...files }));
  const fileTimes = new MemoryFileTimes(times);
  // the documents listed by the use case have a day: any document of the design was changed on 2031-01-01
  const allTimes = { modifiedAt: async (path) => (await fileTimes.modifiedAt(path)) ?? (path.endsWith('.md') && design.files.has(path) ? Date.UTC(2031, 0, 1) : null) };
  const check = new CheckDesignUseCase({
    files: design,
    times: allTimes,
    clock: clockOf,
    listShapes: new ListShapesUseCase({ files: design, toolkit: new MemoryToolkitFiles(shapes) }),
    listDocuments: new ListDocumentsUseCase({ files: design, times: allTimes }),
    readDocument: new ReadDocumentUseCase({ files: design }),
    readChanges: new ReadChangesUseCase({ files: design }),
    readDecisions: new ReadDecisionsUseCase({ files: design }),
  });
  return { design, check };
}

for (const { name, expected, exitCode, ...design } of SCENARIOS) {
  test(`check: ${name}`, async () => {
    const { design: files, check } = setup(design);
    const result = await check.execute({ designDir: 'content' });
    assert.deepEqual(result.lines, expected);
    assert.equal(result.exitCode, exitCode);
    // the report is made of the warnings, then the errors, each with its prefix, then the verdict
    assert.deepEqual(result.lines.slice(0, -1), [...result.warnings.map((text) => `warning: ${text}`), ...result.errors.map((text) => `error: ${text}`)]);
    assert.deepEqual(files.writes, []);
  });
}

test('check: the warnings alone do not fail the check; one error does (exit 1, its count in the verdict)', async () => {
  const warned = await setup().check.execute({ designDir: 'content' });
  assert.deepEqual({ errors: warned.errors, warnings: warned.warnings.length, exitCode: warned.exitCode }, { errors: [], warnings: 1, exitCode: 0 });
  const failed = await setup({ files: { 'ui/spec/index.html': null } }).check.execute({ designDir: 'content' });
  assert.deepEqual({ errors: failed.errors, exitCode: failed.exitCode, verdict: failed.lines.at(-1) }, { errors: ['spec/index.html: missing (the design specification page)'], exitCode: 1, verdict: '\n1 error(s)' });
});

test('check: a design in the old layout (no ui/, its pages at the root) is told to migrate, and nothing else is read', async () => {
  const design = new MemoryDesignFiles({ 'design.json': '{', 'pages/home/index.html': '<p></p>' });
  const never = { execute: async () => assert.fail('nothing else is read') };
  const check = new CheckDesignUseCase({ files: design, times: new MemoryFileTimes(), clock, listShapes: never, listDocuments: never, readDocument: never, readChanges: never, readDecisions: never });
  assert.deepEqual(await check.execute({ designDir: 'design' }), {
    errors: [],
    warnings: [],
    lines: ['error: the design is in the old layout (design/pages/…): run npm run migrate (it moves the UI design into design/ui/)'],
    exitCode: 1,
  });
  assert.deepEqual(design.reads, []);
});

test('check: no ui/ and no old pages is not the old layout: the check goes on and stops on what it needs; old pages next to a ui/ are not the old layout either', async () => {
  const bare = setup({ only: { 'design.json': JSON.stringify(CONFIG) } });
  await refusedLater(() => bare.check.execute({ designDir: 'content' }), 'file-missing', 'No such file: ui/tokens/tokens.css', { path: 'ui/tokens/tokens.css' });
  assert.equal((await setup({ files: { 'pages/home/index.html': '<p></p>' } }).check.execute({ designDir: 'content' })).exitCode, 0);
});

test('check: what 0.1.x stopped on stops the check (a missing or damaged design.json, tokens.css or DECISIONS.md, no "pages")', async () => {
  const run = (files, config) => setup({ files, config }).check.execute({ designDir: 'content' });
  await refusedLater(() => run({ 'design.json': null, 'ui/pages/home/index.html': null }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  await assert.rejects(() => run({ 'design.json': '{' }), { name: 'SyntaxError', message: "Expected property name or '}' in JSON at position 1 (line 1 column 2)" });
  await refusedLater(() => run({ 'ui/tokens/tokens.css': null }), 'file-missing', 'No such file: ui/tokens/tokens.css', { path: 'ui/tokens/tokens.css' });
  await refusedLater(() => run({ 'ui/DECISIONS.md': null }), 'file-missing', 'No such file: ui/DECISIONS.md', { path: 'ui/DECISIONS.md' });
  await assert.rejects(() => run({}, { ...CONFIG, pages: undefined }), { name: 'TypeError', message: 'config.pages is not iterable' });
});

test('check: a file that is listed and has no time is file-missing (a screenshot or a file it shows that went away during the check)', async () => {
  const files = { 'ui/screenshots/pages/home/default.png': 'png' };
  await refusedLater(() => setup({ files, times: {} }).check.execute({ designDir: 'content' }), 'file-missing', 'No such file: ui/screenshots/pages/home/default.png', { path: 'ui/screenshots/pages/home/default.png' });
  await refusedLater(() => setup({ files, times: { 'ui/screenshots/pages/home/default.png': 1 } }).check.execute({ designDir: 'content' }), 'file-missing', 'No such file: ui/pages/home/index.html', { path: 'ui/pages/home/index.html' });
});

test('check: the date of the clock is the one the canvases are made on (read once for the wireframes, once for the diagrams)', async () => {
  const days = [];
  const spy = { today: () => (days.push('read'), '2031-03-04'), now: () => 0 };
  await setup({ clockOf: spy }).check.execute({ designDir: 'content' });
  assert.deepEqual(days, ['read', 'read']);
});

test('reads: a path the port refuses is a file that is not there, a path it allows goes through', async () => {
  const seen = [];
  const port = { read: async (path) => (seen.push(path), 'text'), list: async (path) => (seen.push(path), [{ name: 'a', folder: false }]), kind: async (path) => (seen.push(path), 'file') };
  const files = lenient(port);
  for (const path of ['', 'ui', 'ui/pages/home']) {
    assert.deepEqual([await files.read(path), await files.list(path), await files.kind(path)], ['text', [{ name: 'a', folder: false }], 'file']);
  }
  for (const path of ['ui/../x', '..', 'ui\\x']) {
    assert.deepEqual([await files.read(path), await files.list(path), await files.kind(path)], [null, [], null]);
  }
  assert.deepEqual(seen, ['', '', '', 'ui', 'ui', 'ui', 'ui/pages/home', 'ui/pages/home', 'ui/pages/home']);
  // the `.` and empty segments of a path of design.json are dropped, as the join of 0.1.x did
  seen.length = 0;
  for (const path of ['/ui', 'ui//x', 'ui/./x']) await files.read(path);
  assert.deepEqual(seen, ['ui', 'ui/x', 'ui/x']);
});

test('reads: the files with an extension below some folders, as paths from the design (a folder named like a file is not one)', async () => {
  const files = new MemoryDesignFiles({ 'p/a.html': '', 'p/s/b.js': '', 'p/s/c.css': '', 'p/d.html/e.txt': '', 'q/f.html': '', 'r/g.html': '' });
  assert.deepEqual(await filesWith(files, ['p', 'q'], ['.html', '.js']), ['p/a.html', 'p/s/b.js', 'q/f.html']);
  assert.deepEqual(await filesWith(files, ['none'], ['.html']), []);
});

test('check: a canvas whose JSON has no time (it went away during the check) is not older than its image', async () => {
  const files = { 'ui/wireframes/a.json': '{"id":"a","title":"A","screens":[]}', 'ui/wireframes/a.svg': '<svg/>' };
  const result = await setup({ files, times: { 'ui/wireframes/a.svg': 1 } }).check.execute({ designDir: 'content' });
  assert.deepEqual(result.errors.concat(result.warnings.filter((text) => text.startsWith('wireframes/'))), []);
});

test('reads: the `.` and empty segments of a folder are dropped from the paths given back, and `..` is still refused', async () => {
  const files = lenient(new MemoryDesignFiles({ 'ui/p/a.html': 'x', 'ui/client/p/b.html': 'y' }));
  assert.deepEqual(await filesWith(files, ['ui/./p', 'ui//p', './ui/client/p'], ['.html']), ['ui/p/a.html', 'ui/p/a.html', 'ui/client/p/b.html']);
  assert.deepEqual(await filesWith(files, ['ui/x/../p'], ['.html']), []);
});
