// The use cases of the Markdown documents, on the in-memory design (behavior of the documents store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeleteDocumentUseCase, FixEmbedPathsUseCase, ListDocumentsUseCase, ListEveryDocumentUseCase, MoveDocumentUseCase, ReadDocumentUseCase, RelinkEmbedsUseCase, RelinkPagesUseCase, WriteDocumentUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { MemoryFileTimes } from './helpers/memory-file-times.mts';
import { refusedLater } from './helpers/refused.mts';
import type { DocumentPath, DocumentStep, PlannedRewrite, PlannedWrites } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
// Each `!` below: the test builds or reads that element just above, so it is there.

const HOME = (path: string) => `![Wireframe: Home](${path} "dezaign:wireframe/home")`;
const BAD_PATH = (path: string) => `Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`;

/** A design whose writes are recorded (`writes`, by the fake), to see that a text left as it is is not written again. */
const design = (files: Record<string, string>) => new MemoryDesignFiles(files);

const contents = (files: MemoryDesignFiles) => Object.fromEntries(files.files);
/** Plans with a relink use case, then writes. */
const apply = async <Input,>(useCase: { plan: (input: Input) => Promise<PlannedRewrite[]>; execute: (input: PlannedWrites) => Promise<unknown> }, input: Input) => useCase.execute({ writes: await useCase.plan(input) });
/** The same for the links of documents that stay where they are. */
const fixAt = (useCase: FixEmbedPathsUseCase, path: string) => apply(useCase, { moves: [{ from: path, to: path }] });

test('the list of a root: every .md at any depth, by path, with its title, its folder and the day it changed', async () => {
  // notes/a.md inserted before b.md (the fake lists in insertion order): the list is in the order of the sorted paths
  const files = design({ 'documents/notes/a.md': 'no heading', 'documents/b.md': '# Bee ##\ntext', 'documents/x.txt': 'x', 'architecture/docs/c.md': '# C' });
  const times = new MemoryFileTimes({ 'documents/b.md': Date.UTC(2026, 11, 1, 23, 59, 59), 'documents/notes/a.md': Date.UTC(2026, 10, 30, 0, 0, 0) });
  assert.deepEqual(await new ListDocumentsUseCase({ files, times }).execute({ root: 'documents' }), [
    { path: 'documents/b.md', title: 'Bee', folder: '', updated: '2026-12-01' },
    { path: 'documents/notes/a.md', title: 'a', folder: 'notes', updated: '2026-11-30' },
  ]);
  assert.deepEqual(await new ListDocumentsUseCase({ files: design({}), times }).execute({ root: 'architecture/docs' }), []);
  await refusedLater(() => new ListDocumentsUseCase({ files, times }).execute({ root: 'ui' }), 'document-root', 'Not a documents folder: ui', { root: 'ui' });
});

test('a document that has no time (it went away during the list) is file-missing', async () => {
  const files = design({ 'documents/b.md': '# Bee' });
  await refusedLater(() => new ListDocumentsUseCase({ files, times: new MemoryFileTimes({}) }).execute({ root: 'documents' }), 'file-missing', 'No such file: documents/b.md', { path: 'documents/b.md' });
});

test('a private file or a document in a private folder is not listed', async () => {
  const files = design({ 'documents/a.md': '# A', 'documents/.dezaign-m.md': '# secret', 'documents/.dezaign-n/b.md': '# secret', 'documents/x/.Dezaign-c.md': '# secret' });
  const times = new MemoryFileTimes({ 'documents/a.md': 0 });
  assert.deepEqual((await new ListDocumentsUseCase({ files, times }).execute({ root: 'documents' })).map((row) => row.path), ['documents/a.md']);
});

test('a document is read by its path (a \\ becomes a /); a bad path is refused, a missing file is file-missing', async () => {
  const read = new ReadDocumentUseCase({ files: design({ 'documents/b.md': '# Bee\n' }) });
  assert.deepEqual(await read.execute({ path: 'documents\\b.md' }), { path: 'documents/b.md', text: '# Bee\n' });
  await refusedLater(() => read.execute({ path: 'documents/../x.md' }), 'document-path', BAD_PATH('documents/../x.md'), { path: 'documents/../x.md' });
  await refusedLater(() => read.execute({ path: 'documents/nope.md' }), 'file-missing', 'No such file: documents/nope.md', { path: 'documents/nope.md' });
});

test('writing a document makes its folder, removes the .gitkeep there and ends the text with a newline', async () => {
  const files = design({ 'documents/new/.gitkeep': '' });
  const write = new WriteDocumentUseCase({ files });
  assert.deepEqual(await write.execute({ path: 'documents/new/a.md', text: '# A' }), { path: 'documents/new/a.md' });
  assert.deepEqual(await write.execute({ path: 'documents/deep/er/b.md', text: 'b\n', create: true }), { path: 'documents/deep/er/b.md' });
  assert.deepEqual(contents(files), { 'documents/new/a.md': '# A\n', 'documents/deep/er/b.md': 'b\n' });
  assert.deepEqual(await write.execute({ path: 'documents/new/a.md', text: '' }), { path: 'documents/new/a.md' });
  assert.equal(files.files.get('documents/new/a.md'), '\n');
});

test('create refuses a path that is taken, before the size of the text is checked; 2 000 000 characters is the most', async () => {
  const files = design({ 'documents/a.md': 'a\n' });
  const write = new WriteDocumentUseCase({ files });
  const big = 'x'.repeat(2_000_001);
  await refusedLater(() => write.execute({ path: 'documents/a.md', text: big, create: true }), 'document-exists', 'documents/a.md already exists', { path: 'documents/a.md' });
  await refusedLater(() => write.execute({ path: 'documents/a.md', text: big }), 'document-size', 'A document is at most 2 MB', {});
  await refusedLater(() => write.execute({ path: 'notes/a.md', text: 'x' }), 'document-path', BAD_PATH('notes/a.md'), { path: 'notes/a.md' });
  await write.execute({ path: 'documents/a.md', text: big.slice(1) });
  assert.equal(files.files.get('documents/a.md')!.length, 2_000_001);
  assert.deepEqual(files.writes, ['documents/a.md']);
});

test('a moved document follows its links from its new folder; the folder it leaves keeps a .gitkeep', async () => {
  const files = design({ 'documents/old/a.md': `See ${HOME('../../ui/wireframes/home.svg')}\n`, 'documents/deep/er/.gitkeep': '' });
  const move = new MoveDocumentUseCase({ files, fixEmbedPaths: new FixEmbedPathsUseCase({ files }) });
  assert.deepEqual(await move.execute({ from: 'documents/old/a.md', to: 'documents/deep/er/a.md' }), { path: 'documents/deep/er/a.md' });
  assert.deepEqual(contents(files), { 'documents/deep/er/a.md': `See ${HOME('../../../ui/wireframes/home.svg')}\n`, 'documents/old/.gitkeep': '' });
});

test('a document moved out of the root folder leaves no .gitkeep in the root', async () => {
  const files = design({ 'architecture/docs/a.md': 'a\n' });
  const move = new MoveDocumentUseCase({ files, fixEmbedPaths: new FixEmbedPathsUseCase({ files }) });
  assert.deepEqual(await move.execute({ from: 'architecture/docs/a.md', to: 'architecture/docs/sub/a.md' }), { path: 'architecture/docs/sub/a.md' });
  assert.deepEqual(contents(files), { 'architecture/docs/sub/a.md': 'a\n' });
  assert.equal(await files.kind('architecture/docs'), 'folder');
});

test('the only document of a root moved into the other root leaves its root empty: no .gitkeep there', async () => {
  const files = design({ 'architecture/docs/a.md': 'a\n' });
  const move = new MoveDocumentUseCase({ files, fixEmbedPaths: new FixEmbedPathsUseCase({ files }) });
  assert.deepEqual(await move.execute({ from: 'architecture/docs/a.md', to: 'documents/a.md' }), { path: 'documents/a.md' });
  assert.deepEqual(contents(files), { 'documents/a.md': 'a\n' });
  assert.equal(await files.kind('architecture/docs'), 'folder');
});

test('a move refuses a bad path, a taken target and a missing source (checked before the target folder is made: nothing is left behind)', async () => {
  const files = design({ 'documents/a.md': 'a\n', 'documents/b.md': 'b\n' });
  const move = new MoveDocumentUseCase({ files, fixEmbedPaths: new FixEmbedPathsUseCase({ files }) });
  await refusedLater(() => move.execute({ from: 'x.md', to: 'documents/c.md' }), 'document-path', BAD_PATH('x.md'), { path: 'x.md' });
  await refusedLater(() => move.execute({ from: 'documents/a.md', to: 'x.md' }), 'document-path', BAD_PATH('x.md'), { path: 'x.md' });
  await refusedLater(() => move.execute({ from: 'documents/a.md', to: 'documents/b.md' }), 'document-exists', 'documents/b.md already exists', { path: 'documents/b.md' });
  await refusedLater(() => move.execute({ from: 'documents/nope.md', to: 'documents/new/c.md' }), 'file-missing', 'No such file: documents/nope.md', { path: 'documents/nope.md', to: 'documents/new/c.md' });
  assert.equal(await files.kind('documents/new'), null);
  assert.deepEqual(files.writes, []);
});

test('deleting a document gives back the path as it was given; its folder keeps a .gitkeep, the root none', async () => {
  const files = design({ 'documents/old/a.md': 'a\n', 'documents/b.md': 'b\n' });
  const del = new DeleteDocumentUseCase({ files });
  assert.deepEqual(await del.execute({ path: 'documents\\old\\a.md' }), { path: 'documents\\old\\a.md' });
  assert.deepEqual(await del.execute({ path: 'documents/b.md' }), { path: 'documents/b.md' });
  assert.deepEqual(contents(files), { 'documents/old/.gitkeep': '' });
  await refusedLater(() => del.execute({ path: 'documents/a.txt' }), 'document-path', BAD_PATH('documents/a.txt'), { path: 'documents/a.txt' });
});

test('deleting the only document of a root leaves the root empty: no .gitkeep there', async () => {
  const files = design({ 'documents/b.md': 'b\n' });
  assert.deepEqual(await new DeleteDocumentUseCase({ files }).execute({ path: 'documents/b.md' }), { path: 'documents/b.md' });
  assert.deepEqual(contents(files), {});
  assert.equal(await files.kind('documents'), 'folder');
});

test('deleting a document inside a folder that does not exist does nothing and writes nothing', async () => {
  const files = design({ 'documents/b.md': 'b\n' });
  assert.deepEqual(await new DeleteDocumentUseCase({ files }).execute({ path: 'documents/none/x.md' }), { path: 'documents/none/x.md' });
  assert.deepEqual(contents(files), { 'documents/b.md': 'b\n' });
  assert.deepEqual(files.writes, []);
});

test('deleting a path that is a folder (documents/v1.md holds a.md) is refused by removeFile: the folder and its content stay, nothing is written', async () => {
  const files = design({ 'documents/v1.md/a.md': 'a\n', 'documents/b.md': 'b\n' });
  await assert.rejects(() => new DeleteDocumentUseCase({ files }).execute({ path: 'documents/v1.md' }), { name: 'Error', message: "EISDIR: illegal operation on a directory, rm 'documents/v1.md'" });
  assert.deepEqual(contents(files), { 'documents/v1.md/a.md': 'a\n', 'documents/b.md': 'b\n' });
  assert.equal(await files.kind('documents/v1.md'), 'folder');
  assert.deepEqual(files.writes, []);
});

test('the links of a document are made again from its folder; a text left as it is is not written; a missing file is file-missing', async () => {
  const files = design({ 'documents/a.md': `${HOME('home.svg')}\n`, 'documents/b.md': `${HOME('../ui/wireframes/home.svg')}\n` });
  const fix = new FixEmbedPathsUseCase({ files });
  await fixAt(fix, 'documents/a.md');
  await fixAt(fix, 'documents/b.md');
  assert.equal(files.files.get('documents/a.md'), `${HOME('../ui/wireframes/home.svg')}\n`);
  assert.deepEqual(files.writes, ['documents/a.md']);
  await refusedLater(() => fixAt(fix, 'documents/c.md'), 'file-missing', 'No such file: documents/c.md', { path: 'documents/c.md' });
  await refusedLater(() => fixAt(fix, 'c.md'), 'document-path', BAD_PATH('c.md'), { path: 'c.md' });
});

test('a canvas moved: every document of both roots that shows it follows, the others are not written', async () => {
  const diagram = '![Diagram: Overview](../architecture/diagrams/home.svg "dezaign:diagram/home")\n';
  const files = design({ 'documents/a.md': `${HOME('../ui/wireframes/home.svg')}\n`, 'architecture/docs/sub/b.md': `${HOME('../../../ui/wireframes/home.svg')}\n`, 'documents/c.md': diagram });
  await apply(new RelinkEmbedsUseCase({ files }), { kind: 'wireframe', moves: [{ from: 'home', to: 'mobile/start' }] });
  assert.deepEqual(contents(files), {
    'documents/a.md': '![Wireframe: Home](../ui/wireframes/mobile/start.svg "dezaign:wireframe/mobile/start")\n',
    'architecture/docs/sub/b.md': '![Wireframe: Home](../../../ui/wireframes/mobile/start.svg "dezaign:wireframe/mobile/start")\n',
    'documents/c.md': diagram,
  });
  assert.deepEqual(files.writes, ['documents/a.md', 'architecture/docs/sub/b.md']);
});

test('a page moved into a space: the links to it follow, a page whose reference does not change is not written', async () => {
  const page = (ref: string, path: string) => `[Page: Home](${path} "dezaign:page/${ref}?state=empty")`;
  const files = design({ 'documents/a.md': `${page('home', '../ui/pages/home/index.html')}\n`, 'documents/b.md': `${page('about', '../ui/pages/about/index.html')}\n` });
  await apply(new RelinkPagesUseCase({ files }), { rename: (ref: string) => (ref === 'home' ? 'web/home' : ref) });
  assert.deepEqual(contents(files), { 'documents/a.md': `${page('web/home', '../ui/web/pages/home/index.html')}\n`, 'documents/b.md': `${page('about', '../ui/pages/about/index.html')}\n` });
  assert.deepEqual(files.writes, ['documents/a.md']);
});

test('every document with what it shows, root by root; a root with no document is left out, and each one is given as it is read', async () => {
  const files = design({ 'documents/a.md': '# A\n\n![Home](x.svg "dezaign:wireframe/home")\n', 'documents/b.md': '# B\n' });
  const times = new MemoryFileTimes({ 'documents/a.md': Date.UTC(2031, 0, 1), 'documents/b.md': Date.UTC(2031, 0, 2) });
  const real = new ReadDocumentUseCase({ files });
  // the documents asked of the real use case (the list reads them too, for their titles)
  const read: string[] = [];
  const readDocument = { execute: (input: DocumentPath) => (read.push(input.path), real.execute(input)) } as ReadDocumentUseCase; // only `execute`, which records then asks the real one
  const every = new ListEveryDocumentUseCase({ listDocuments: new ListDocumentsUseCase({ files, times }), readDocument });
  const items = every.execute();
  const all: unknown[] = [];
  for (const expected of [[], ['documents/a.md'], ['documents/a.md', 'documents/b.md']]) {
    const { value: item } = (await items.next()) as { value: DocumentStep };
    assert.deepEqual(read, expected);
    all.push([item.root, item.document?.path, item.embeds?.map(({ kind, id }) => `${kind} ${id}`)]);
  }
  assert.equal((await items.next()).done, true);
  assert.deepEqual(all, [['documents', undefined, undefined], ['documents', 'documents/a.md', ['wireframe home']], ['documents', 'documents/b.md', []]]);
});

test('a link that cannot be reached or leads to a folder is not listed as a document', async () => {
  const files = new LinkedDesignFiles({ 'documents/a.md': '# A\n' }, ['documents/out.md'], ['documents/folder.md']);
  const list = new ListDocumentsUseCase({ files, times: new MemoryFileTimes({ 'documents/a.md': 0 }) });
  assert.deepEqual((await list.execute({ root: 'documents' })).map((row) => row.path), ['documents/a.md']);
});
