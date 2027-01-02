// The documents panel: the use cases and the ViewModel, on fakes of their ports.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CreateDocumentUseCase, DeleteDocumentUseCase, FindFirstDocumentUseCase, ListCanvasChoicesUseCase, ListDocumentsUseCase, MoveDocumentUseCase,
  ReadDocumentUseCase, SaveDocumentUseCase,
} from '../../dist/toolkit/lib/app/documents/use-cases.js';
import { DocumentsViewModel } from '../../dist/toolkit/lib/app/documents/view-model.js';
import type { DocumentsContext } from '../../dist/toolkit/lib/app/documents/view-model.js';
import type { AskedDocument, AskedEmbed, DocumentQuestions, EmbedChoice } from '../../dist/toolkit/lib/app/documents/ports.js';
import { ListFoldersUseCase } from '../../dist/toolkit/lib/app/folders/use-cases.js';
import { canvasCatalogContract } from './helpers/canvas-catalog-contract.mts';
import { documentRepositoryContract } from './helpers/document-repository-contract.mts';
import { FakeCanvasCatalog, FakeDocumentRepository, FakeFolderRepository, FakeNotifier, type Server } from './helpers/front-fakes.mts';
import { refused, unreachable, unreadable } from './helpers/request-failures.mts';

const documentsOf = (server: Server) => Object.assign(new FakeDocumentRepository(), { server });
documentRepositoryContract('the fake documents', async () => ({
  repository: documentsOf('up'), refused: documentsOf('refusing'), unreachable: documentsOf('down'), unreadable: unreadableDocuments(),
}));
// holds the documents the contract writes and reads over
function unreadableDocuments() {
  const repository = documentsOf('unreadable');
  repository.texts.set('documents/contract/one.md', 'x\n');
  return repository;
}

const CHOICES: EmbedChoice[] = [{ kind: 'diagram', id: 'overview', name: 'Overview' }, { kind: 'wireframe', id: 'home', name: 'Home' }];
const catalogOf = (server: Server) => Object.assign(new FakeCanvasCatalog(), { server, choices: structuredClone(CHOICES) });
canvasCatalogContract('the fake canvases', async () => ({
  catalog: catalogOf('up'), choices: CHOICES, refused: catalogOf('refusing'), unreachable: catalogOf('down'), unreadable: catalogOf('unreadable'),
  partlyRefused: Object.assign(catalogOf('up'), { refusedKind: 'wireframe' as const }),
}));

const HOME = 'documents/features/home.md';
const START = 'documents/guides/start.md';

/** A person who answers each question with `answers`. */
class Person implements DocumentQuestions {
  readonly asked: unknown[][] = [];
  answers: { leave: boolean; delete: boolean; new: AskedDocument | null; canvas: AskedEmbed | null } = { leave: false, delete: false, new: null, canvas: null };

  async confirmLeave() {
    this.asked.push(['leave']);
    return this.answers.leave;
  }

  async confirmDelete(path: string) {
    this.asked.push(['delete', path]);
    return this.answers.delete;
  }

  async askNew(folders: readonly string[], folder: string) {
    this.asked.push(['new', [...folders], folder]);
    return this.answers.new;
  }

  async askCanvas(choices: readonly EmbedChoice[]) {
    this.asked.push(['canvas', choices]);
    return this.answers.canvas;
  }
}

async function panel(context: Partial<DocumentsContext> = {}) {
  const repository = new FakeDocumentRepository();
  repository.texts.set(HOME, '# Home\n');
  repository.texts.set(START, '# Start\n');
  const folders = new FakeFolderRepository();
  await folders.create('documents', '', 'features');
  await folders.create('documents', '', 'guides');
  const catalog = new FakeCanvasCatalog();
  const questions = new Person();
  const notifier = new FakeNotifier();
  /** what the view was told, in order, with what it reads then */
  const told: unknown[][] = [];
  const onOpen = { asked: 0, answer: true };
  const editor = { flushed: 0, waiting: null as string | null };
  const model: DocumentsViewModel = new DocumentsViewModel(
    { root: 'documents', pages: [], onOpen: async () => (onOpen.asked += 1, onOpen.answer), ...context },
    {
      list: new ListDocumentsUseCase(repository),
      read: new ReadDocumentUseCase(repository),
      save: new SaveDocumentUseCase(repository),
      create: new CreateDocumentUseCase(repository),
      move: new MoveDocumentUseCase(repository),
      remove: new DeleteDocumentUseCase(repository),
      canvases: new ListCanvasChoicesUseCase(catalog),
      listFolders: new ListFoldersUseCase(folders),
      questions,
      address: { show: (path) => told.push(['show', path]), follow: (path) => told.push(['follow', path]), reload: () => told.push(['reload']) },
      editor: {
        flush: () => {
          editor.flushed += 1;
          if (editor.waiting === null) return;
          model.readVisual(editor.waiting);
          editor.waiting = null;
        },
      },
      notifier: { say: (notice) => (told.push(['say', notice.key]), notifier.say(notice)) },
    },
  );
  model.redraw.on((part) => told.push([part, model.path, model.dirty, ...(part === 'list' ? [model.rows.map((row) => row.path)] : [model.mode])]));
  model.closed.on(() => told.push(['closed', model.path]));
  model.rewritten.on(() => told.push(['rewritten', model.text]));
  model.created.on(() => told.push(['created', model.path, model.mode]));
  return { model, repository, folders, catalog, questions, notifier, told, onOpen, editor };
}

async function opened(path = START, context: Partial<DocumentsContext> = {}) {
  const world = await panel(context);
  await world.model.load();
  await world.model.open(path);
  world.told.length = 0;
  world.repository.asked.length = 0;
  world.notifier.notices.length = 0;
  return world;
}

test('the first document: the one asked, else the first of the list, which is read all the same', async () => {
  const repository = new FakeDocumentRepository();
  const first = new FindFirstDocumentUseCase(repository);
  assert.equal(await first.execute('documents', null), null);
  assert.equal(await first.execute('documents', ''), null);
  assert.equal(await first.execute('documents', HOME), HOME);
  repository.texts.set(START, '# Start\n');
  assert.equal(await first.execute('documents', null), START);
  assert.equal(await first.execute('documents', HOME), HOME);
  assert.equal(await first.execute('documents', ''), '');
  assert.equal(repository.asked.length, 6);
});

test('a use case passes the refusal of its repository on', async () => {
  await assert.rejects(new ReadDocumentUseCase(documentsOf('refusing')).execute(HOME), refused);
  await assert.rejects(new ListCanvasChoicesUseCase(catalogOf('down')).execute([]), unreachable);
});

test('what a document can show: the canvases, then the pages, a page of a space named with it', async () => {
  const choices = await new ListCanvasChoicesUseCase(catalogOf('up')).execute([{ id: 'home', title: 'Home' }, { id: 'welcome', title: 'Welcome', space: 'client/web' }]);
  assert.deepEqual(choices, [...CHOICES, { kind: 'page', id: 'home', name: 'Home' }, { kind: 'page', id: 'client/web/welcome', name: 'Welcome (client/web)' }]);
});

test('the list and its folders are read, then drawn; nothing is open', async () => {
  const { model, told } = await panel();
  await model.load();
  assert.deepEqual(told, [['list', null, false, [HOME, START]]]);
  assert.deepEqual(model.folders, ['features', 'guides']);
  assert.deepEqual([model.root, model.isOpen, model.dirty, model.path, model.text, model.mode], ['documents', false, false, null, null, 'read']);
});

test('the folders are asked while the list is still on its way', async () => {
  const { model, repository, folders } = await panel();
  const held = Promise.withResolvers<void>();
  const list = repository.list.bind(repository);
  repository.list = async (root) => (await held.promise, list(root));
  let asked = false;
  const listFolders = folders.list.bind(folders);
  folders.list = async (area, space) => (asked = true, listFolders(area, space));
  const loading = model.load();
  assert.equal(asked, true);
  held.resolve();
  await loading;
});

test('another root has its own list and folders, and documents are made, moved and followed under it', async () => {
  const { model, repository, folders, questions } = await panel({ root: 'architecture/docs' });
  await folders.create('architecture-docs', '', 'adr');
  const one = 'architecture/docs/adr/one.md';
  repository.texts.set(one, '# One\n');
  await model.load();
  assert.deepEqual([model.rows.map((row) => row.path), model.folders], [[one], ['adr']]);
  await model.open(one);
  questions.answers.new = { name: 'Two', folder: 'adr' };
  await model.create();
  assert.deepEqual([questions.asked[0]![2], model.path], ['adr', 'architecture/docs/adr/two.md']);
  await model.move('adr/three');
  assert.equal(model.path, 'architecture/docs/adr/three.md');
  await model.followFolders({ from: 'adr', to: 'decisions', folder: true });
  assert.equal(model.path, 'architecture/docs/decisions/three.md');
});

test('a document is opened to be read: the screen is asked before the first one only', async () => {
  const { model, told, onOpen } = await panel();
  assert.equal(await model.open(START), true);
  assert.deepEqual(told, [['show', START], ['list', START, false, []], ['document', START, false, 'read']]);
  assert.equal(await model.open(HOME), true);
  assert.equal(onOpen.asked, 1);
  assert.deepEqual([model.isOpen, model.path, model.text, model.writesRendered], [true, HOME, '# Home\n', true]);
});

test('the screen keeps what is there: nothing is read', async () => {
  const { model, repository, onOpen } = await panel();
  onOpen.answer = false;
  assert.equal(await model.open(START), false);
  assert.deepEqual(repository.asked, []);
});

test('a document the server refuses is said with its path; another failure reaches the caller', async () => {
  const { model, notifier, repository } = await panel();
  assert.equal(await model.open('documents/nope.md'), false);
  assert.deepEqual(notifier.notices, [{ key: 'docs.missing', params: { path: 'documents/nope.md' }, tone: 'danger' }]);
  for (const [server, failure] of [['down', unreachable], ['unreadable', unreadable]] as const) {
    repository.server = server;
    await assert.rejects(model.open(START), failure);
  }
  assert.equal(model.isOpen, false);
});

test('a document refused while another is open leaves that one as it was', async () => {
  const { model, told } = await opened();
  model.setMode('edit');
  told.length = 0;
  assert.equal(await model.open('documents/nope.md'), false);
  assert.deepEqual([model.path, model.text, model.mode, told], [START, '# Start\n', 'edit', [['say', 'docs.missing']]]);
});

test('leaving a document with changes is asked; its mode comes back to read', async () => {
  const { model, questions, repository } = await opened();
  model.setMode('edit');
  model.type('changed');
  assert.equal(await model.open(HOME), false);
  assert.deepEqual([model.path, model.text, repository.asked.length], [START, 'changed', 0]);
  questions.answers.leave = true;
  assert.equal(await model.open(HOME), true);
  assert.deepEqual([model.path, model.mode, model.dirty], [HOME, 'read', false]);
  assert.deepEqual(questions.asked, [['leave'], ['leave']]);
});

test('closed, the document is left and the list drawn', async () => {
  const { model, told } = await opened();
  model.close();
  assert.deepEqual(told, [['closed', null], ['list', null, false, [HOME, START]]]);
});

test('the side written in follows the mode, then where the person is', async () => {
  const { model, told, editor } = await opened();
  model.setMode('edit');
  assert.equal(model.writesRendered, false);
  model.focused('preview');
  assert.equal(model.writesRendered, true);
  model.focused('source');
  assert.equal(model.writesRendered, false);
  model.setMode('visual');
  assert.equal(model.writesRendered, true);
  model.focused('source');
  assert.equal(model.writesRendered, true);
  // back to the Markdown from the visual editor, the person last there
  model.focused('preview');
  model.setMode('edit');
  assert.equal(model.writesRendered, false);
  assert.deepEqual(told, [['document', START, false, 'edit'], ['document', START, false, 'visual'], ['document', START, false, 'edit']]);
  assert.equal(editor.flushed, 3);
});

test('what the visual editor still holds is taken before the mode changes and the document is drawn', async () => {
  const { model, told, editor } = await opened();
  editor.waiting = 'x';
  model.setMode('edit');
  assert.deepEqual(told, [['rewritten', 'x'], ['document', START, true, 'edit']]);
});

test('with no document, nothing is typed, saved, moved, deleted, followed nor drawn', async () => {
  const { model, told, repository, editor, questions } = await panel();
  model.setMode('edit');
  model.type('x');
  model.readVisual('x');
  await model.save();
  await model.saveChanges();
  await model.move('a');
  await model.delete();
  assert.equal(model.followLink('other.md', true), false);
  assert.deepEqual([told, repository.asked, questions.asked, editor.flushed, model.mode], [[], [], [], 0, 'read']);
});

test('what is typed marks the document unsaved', async () => {
  const { model, told } = await opened();
  model.type('a');
  model.readVisual('b');
  assert.deepEqual(told, [['bar', START, true, 'read'], ['rewritten', 'b']]);
});

test('a save takes what the visual editor still holds, writes it, reads the list again and says it', async () => {
  const { model, told, repository, notifier, editor } = await opened();
  model.setMode('visual');
  model.type('a');
  editor.waiting = 'ab';
  told.length = 0;
  await model.saveChanges();
  assert.deepEqual(repository.asked, [['save', START, 'ab'], ['list', 'documents']]);
  assert.deepEqual(told.map((entry) => entry.slice(0, 3)), [['rewritten', 'ab'], ['list', START, false], ['bar', START, false], ['say', 'docs.saved']]);
  assert.deepEqual(notifier.notices, [{ key: 'docs.saved', params: { path: START } }]);
  repository.asked.length = 0;
  await model.saveChanges();
  assert.deepEqual(repository.asked, []);
});

test('today: a Ctrl S before the visual editor gave the first change writes nothing (DT-192)', async () => {
  const { model, repository, editor } = await opened();
  editor.waiting = 'typed';
  await model.saveChanges();
  assert.deepEqual([repository.asked, editor.flushed], [[], 0]);
});

test('today: what is typed during a save is marked saved (DT-135)', async () => {
  const { model, repository } = await opened();
  model.type('first');
  const release = hold(repository, 'save');
  const saving = model.save();
  await new Promise((resolve) => setImmediate(resolve));
  model.type('first and more');
  release();
  await saving;
  assert.deepEqual([repository.texts.get(START), model.text, model.dirty], ['first', 'first and more', false]);
});

test('a refused save is said with the server\'s text, and the document stays unsaved', async () => {
  const { model, repository, notifier } = await opened();
  model.type('changed');
  repository.server = 'refusing';
  await model.save();
  assert.deepEqual(notifier.notices, [{ key: 'docs.not-saved', params: { error: 'No.' }, tone: 'danger' }]);
  assert.deepEqual([model.dirty, repository.asked.map(([name]) => name)], [true, ['save']]);
});

test('today: a save, a creation or a move out of reach says nothing and reaches the caller (DT-127)', async () => {
  const { model, repository, notifier, questions } = await opened();
  repository.server = 'down';
  await assert.rejects(model.move('plans/first'), unreachable);
  questions.answers.new = { name: 'Plan', folder: '' };
  await assert.rejects(model.create(), unreachable);
  model.type('changed');
  await assert.rejects(model.save(), unreachable);
  assert.deepEqual([notifier.notices, model.dirty, model.path], [[], true, START]);
});

test('a new document is written in the folder proposed or typed, then opened in the visual editor', async () => {
  const { model, repository, questions, told } = await opened();
  await model.create();
  questions.answers.new = { name: '', folder: 'x' };
  await model.create('features');
  assert.deepEqual(repository.asked, []);
  questions.answers.new = { name: 'My Plan é', folder: 'Big Ideas/2027' };
  await model.create();
  const path = 'documents/big-ideas/2027/my-plan-e.md';
  const rows = [HOME, START, path];
  assert.deepEqual(repository.asked, [['create', path, '# My Plan é\n\n'], ['list', 'documents'], ['read', path]]);
  assert.deepEqual(questions.asked.map((entry) => entry[2]), ['guides', 'features', 'guides']);
  assert.deepEqual(questions.asked[0]![1], ['features', 'guides']);
  assert.deepEqual(told, [
    ['list', START, false, rows], ['show', path], ['list', path, false, rows], ['document', path, false, 'read'],
    ['document', path, false, 'visual'], ['created', path, 'visual'],
  ]);
  assert.equal(model.writesRendered, true);
});

test('a document asked at the root is proposed at the root, whichever is open', async () => {
  const { model, questions } = await opened();
  await model.create('');
  assert.equal(questions.asked[0]![2], '');
});

test('a refused creation is said; a new document whose leaving is refused is written and not opened', async () => {
  const { model, repository, questions, notifier, told } = await opened();
  questions.answers.new = { name: 'Start', folder: 'guides' };
  await model.create();
  assert.deepEqual(notifier.notices, [{ key: 'docs.not-saved', params: { error: `${START} already exists` }, tone: 'danger' }]);
  model.type('changed');
  questions.answers.new = { name: 'Other', folder: '' };
  await model.create();
  assert.equal(repository.texts.get('documents/other.md'), '# Other\n\n');
  assert.deepEqual([model.path, model.mode, told.some(([name]) => name === 'created')], [START, 'read', false]);
});

test('a move saves first, writes the new place and follows it', async () => {
  const { model, repository, told, notifier } = await opened();
  await model.move(' /guides/start ');
  assert.deepEqual(repository.asked, []);
  model.type('changed');
  told.length = 0;
  await model.move('plans/first');
  const target = 'documents/plans/first.md';
  assert.deepEqual(repository.asked, [['save', START, 'changed'], ['list', 'documents'], ['move', START, target], ['list', 'documents']]);
  assert.deepEqual(told, [
    ['list', START, false, [HOME, START]], ['bar', START, false, 'read'], ['say', 'docs.saved'],
    ['list', target, false, [HOME, target]], ['follow', target], ['inspector', target, false, 'read'], ['say', 'docs.moved'],
  ]);
  assert.deepEqual(notifier.notices.at(-1), { key: 'docs.moved', params: { path: target }, tone: 'info' });
  assert.deepEqual([model.path, model.dirty], [target, false]);
});

test('a refused move is said, and the document stays', async () => {
  const { model, notifier } = await opened();
  await model.move('features/home');
  assert.deepEqual([model.path, notifier.notices], [START, [{ key: 'docs.not-saved', params: { error: `${HOME} already exists` }, tone: 'danger' }]]);
});

test('today: a refused save does not stop a move (DT-148)', async () => {
  const { model, repository, notifier } = await opened();
  model.type('changed');
  // the save alone is refused
  repository.save = async () => {
    repository.server = 'refusing';
    try {
      await FakeDocumentRepository.prototype.save.call(repository, START, 'changed');
    } finally {
      repository.server = 'up';
    }
  };
  await model.move('plans/first');
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.not-saved', 'docs.moved']);
  assert.deepEqual([model.path, model.dirty, repository.texts.get('documents/plans/first.md')], ['documents/plans/first.md', true, '# Start\n']);
});

test('a delete is asked, then the first document left opens', async () => {
  const { model, repository, questions, notifier, onOpen } = await opened();
  await model.delete();
  assert.deepEqual([repository.asked, questions.asked], [[], [['delete', START]]]);
  model.type('changed');
  questions.answers.delete = true;
  await model.delete();
  assert.deepEqual(repository.asked, [['remove', START], ['list', 'documents'], ['read', HOME]]);
  assert.deepEqual(notifier.notices, [{ key: 'docs.deleted', tone: 'info' }]);
  // leaving is not asked, and the screen is asked again as for a first document
  assert.deepEqual([model.path, questions.asked.length, onOpen.asked], [HOME, 2, 2]);
});

test('the last document deleted loads the page again', async () => {
  const { model, repository, questions, told } = await opened();
  repository.texts.delete(HOME);
  questions.answers.delete = true;
  await model.delete();
  assert.deepEqual([told.at(-1), model.isOpen], [['reload'], false]);
});

test('today: a refused delete is announced as done (DT-135)', async () => {
  const { model, repository, questions, notifier } = await opened();
  questions.answers.delete = true;
  repository.remove = async () => {};
  await model.delete();
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.deleted']);
  assert.equal(repository.texts.has(START), true);
});

test('a list that cannot be read after a delete reaches the caller: the document is marked saved, nothing is said', async () => {
  const { model, repository, questions, notifier } = await opened();
  model.type('changed');
  questions.answers.delete = true;
  repository.list = async () => {
    throw new SyntaxError('Unexpected token');
  };
  await assert.rejects(model.delete(), SyntaxError);
  assert.deepEqual([model.dirty, model.path, notifier.notices], [false, START, []]);
});

test('a delete out of reach says nothing, reaches the caller and keeps the document', async () => {
  const { model, repository, questions, notifier } = await opened();
  questions.answers.delete = true;
  repository.server = 'down';
  await assert.rejects(model.delete(), unreachable);
  assert.deepEqual([notifier.notices, model.path], [[], START]);
});

test('a list that cannot be read after a save reaches the caller: the document is saved, nothing more is drawn or said', async () => {
  const { model, repository, told } = await opened();
  model.type('changed');
  told.length = 0;
  repository.list = async () => {
    throw new SyntaxError('Unexpected token');
  };
  await assert.rejects(model.save(), unreadable);
  assert.deepEqual([model.dirty, repository.texts.get(START), told], [false, 'changed', []]);
});

test('canvases out of reach reach the caller and nothing is asked', async () => {
  const { model, catalog, questions } = await opened();
  catalog.server = 'down';
  await assert.rejects(model.chooseEmbed(), unreachable);
  assert.deepEqual(questions.asked, []);
});

test('the open document is saved before the folders move it, and only it', async () => {
  const { model, repository } = await opened();
  await model.beforeItemMove(START);
  model.type('changed');
  await model.beforeItemMove(HOME);
  assert.deepEqual(repository.asked, []);
  await model.beforeItemMove(START);
  assert.deepEqual(repository.asked[0], ['save', START, 'changed']);
});

test('the open document is followed when it or its folder moved', async () => {
  const { model, told } = await opened();
  for (const change of [{}, { from: HOME, to: 'documents/a.md' }, { from: 'features', to: 'x', folder: true }]) await model.followFolders(change);
  assert.equal(model.path, START);
  assert.deepEqual(told.map(([name]) => name), ['list', 'list', 'list']);
  await model.followFolders({ from: START, to: 'documents/features/start.md' });
  assert.equal(model.path, 'documents/features/start.md');
  told.length = 0;
  await model.followFolders({ from: 'features', to: 'done', folder: true });
  assert.equal(model.path, 'documents/done/start.md');
  assert.deepEqual(told.map((entry) => entry.slice(0, 2)), [['list', 'documents/done/start.md'], ['follow', 'documents/done/start.md'], ['list', 'documents/done/start.md'], ['inspector', 'documents/done/start.md']]);
  model.close();
  told.length = 0;
  await model.followFolders({ from: 'done', to: 'y', folder: true });
  assert.deepEqual(told.map(([name]) => name), ['list']);
});

test('a link to another document opens it here; while writing, only with Ctrl', async () => {
  const { model } = await opened();
  assert.equal(model.followLink('https://example.com/', false), false);
  assert.equal(model.followLink('#next', false), false);
  assert.equal(model.followLink('../features/home.md', false), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(model.path, HOME);
  model.setMode('edit');
  assert.equal(model.followLink('../guides/start.md', false), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(model.path, HOME);
  model.setMode('visual');
  assert.equal(model.followLink('../guides/start.md', false), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(model.path, HOME);
  assert.equal(model.followLink('https://example.com/', false), true);
  assert.equal(model.followLink('https://example.com/', true), false);
  assert.equal(model.followLink('../guides/start.md', true), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(model.path, START);
});

test('with no canvas nor page, it is said and nothing is asked', async () => {
  const { model, questions, notifier } = await opened();
  assert.equal(await model.chooseEmbed(), null);
  assert.deepEqual([notifier.notices, questions.asked], [[{ key: 'docs.insert-none', tone: 'info' }], []]);
});

test('the chosen canvas or page is written as its Markdown line, for the side written in', async () => {
  const pages = [{ id: 'home', title: 'Home' }, { id: 'welcome', title: 'Welcome', space: 'client/web' }];
  const { model, catalog, questions } = await opened(START, { pages });
  catalog.choices = CHOICES;
  assert.equal(await model.chooseEmbed(), null);
  const listed: EmbedChoice[] = [...CHOICES, { kind: 'page', id: 'home', name: 'Home' }, { kind: 'page', id: 'client/web/welcome', name: 'Welcome (client/web)' }];
  assert.deepEqual(questions.asked, [['canvas', listed]]);
  // a canvas keeps no state
  questions.answers.canvas = { choice: CHOICES[0]!, state: 'empty' };
  assert.deepEqual(await model.chooseEmbed(), { line: '![Diagram: Overview](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")', rendered: true });
  model.setMode('edit');
  questions.answers.canvas = { choice: listed[3]!, state: 'a b' };
  assert.deepEqual(await model.chooseEmbed(), { line: '[Page: Welcome (client/web)](../../ui/client/web/pages/welcome/index.html "dezaign:page/client/web/welcome?state=a%20b")', rendered: false });
  questions.answers.canvas = { choice: listed[2]!, state: '' };
  assert.equal((await model.chooseEmbed())!.line, '[Page: Home](../../ui/pages/home/index.html "dezaign:page/home")');
});

const OTHER = 'documents/guides/other.md';

/** Holds the next call of a method of the repository until `release`. */
function hold(repository: FakeDocumentRepository, method: 'read' | 'save' | 'move' | 'remove' | 'list') {
  const held = Promise.withResolvers<void>();
  const run = repository[method].bind(repository) as (...args: string[]) => Promise<never>;
  repository[method] = async (...args: string[]) => {
    repository[method] = run;
    await held.promise;
    return run(...args);
  };
  return () => held.resolve();
}

// an operation acts on the document that was open when it was asked, whatever is opened while the server answers (DT-191)

test('a document opened during a move keeps its path and its text; the one moved is not followed', async () => {
  const { model, repository, told } = await opened();
  const startText = model.text;
  const release = hold(repository, 'move');
  const moving = model.move('plans/first');
  await model.open(HOME);
  release();
  await moving;
  assert.deepEqual([model.path, model.text], [HOME, '# Home\n']);
  assert.equal(told.some((entry) => entry[0] === 'follow'), false);
  model.type('home changed');
  await model.save();
  assert.equal(repository.texts.get(HOME), 'home changed');
  assert.deepEqual([repository.texts.get('documents/plans/first.md'), repository.texts.has(START)], [startText, false]);
});

test('a document opened again during its own move is shown as held, and follows once moved', async () => {
  const { model, repository, notifier, told } = await opened();
  const release = hold(repository, 'move');
  const moving = model.move('plans/first');
  await new Promise((resolve) => setImmediate(resolve));
  const opening = model.open(START);
  release();
  await Promise.all([moving, opening]);
  assert.equal(model.path, 'documents/plans/first.md');
  assert.deepEqual(repository.asked.filter(([name]) => name === 'move' || name === 'read').map(([name, path]) => [name, path]), [['move', START]]);
  assert.deepEqual(told.filter(([name]) => name === 'show' || name === 'follow').at(-1), ['follow', 'documents/plans/first.md']);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.moved']);
});

test('a document opened during the save that precedes a move is not the one moved', async () => {
  const { model, repository, questions } = await opened();
  model.type('changed');
  questions.answers.leave = true;
  const release = hold(repository, 'save');
  const moving = model.move('plans/first');
  await model.open(HOME);
  release();
  await moving;
  assert.deepEqual([model.path, model.text], [HOME, '# Home\n']);
  assert.deepEqual([repository.texts.get('documents/plans/first.md'), repository.texts.get(HOME), repository.texts.has(START)], ['changed', '# Home\n', false]);
});

test('a document opened during the delete question is not the one deleted', async () => {
  const { model, repository, questions } = await opened();
  repository.texts.set(OTHER, '# Other\n');
  const answer = Promise.withResolvers<boolean>();
  questions.confirmDelete = () => answer.promise;
  const deleting = model.delete();
  await model.open(OTHER);
  answer.resolve(true);
  await deleting;
  assert.deepEqual([model.path, repository.texts.has(START), repository.texts.has(OTHER)], [OTHER, false, true]);
});

test('the panel closed during a move or a delete stays closed, and nothing is opened nor followed', async () => {
  for (const method of ['move', 'remove'] as const) {
    const { model, repository, questions, told } = await opened();
    questions.answers.delete = true;
    const release = hold(repository, method);
    const running = method === 'move' ? model.move('plans/first') : model.delete();
    await new Promise((resolve) => setImmediate(resolve));
    model.close();
    const before = told.length;
    release();
    await running;
    assert.equal(model.isOpen, false, method);
    const after = told.slice(before).map((entry) => entry[0]);
    for (const name of ['follow', 'reload', 'show', 'inspector']) assert.equal(after.includes(name), false, `${method} ${name}`);
  }
});

test('a document read again during its own delete is left for the next one', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.delete = true;
  const release = hold(repository, 'remove');
  const deleting = model.delete();
  await new Promise((resolve) => setImmediate(resolve));
  const opening = model.open(START);
  release();
  await Promise.all([deleting, opening]);
  assert.equal(model.path, HOME);
});

test('nothing is inserted when another document is opened, or the panel left, while the canvas is chosen', async () => {
  for (const leave of ['open', 'close'] as const) {
    const { model, catalog, questions } = await opened();
    catalog.choices = [...CHOICES];
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof questions.askCanvas>>>();
    questions.askCanvas = () => answer.promise;
    const choosing = model.chooseEmbed();
    await new Promise((resolve) => setImmediate(resolve));
    if (leave === 'open') await model.open(HOME);
    else model.close();
    answer.resolve({ choice: CHOICES[0]!, state: '' });
    assert.equal(await choosing, null, leave);
  }
});

test('nothing is inserted when the document changes while the canvases are listed', async () => {
  for (const leave of ['open', 'close'] as const) {
    const { model, catalog, questions } = await opened();
    const held = Promise.withResolvers<void>();
    const list = catalog.list.bind(catalog);
    catalog.list = async () => {
      await held.promise;
      return list();
    };
    questions.answers.canvas = { choice: CHOICES[0]!, state: '' };
    catalog.choices = [...CHOICES];
    const choosing = model.chooseEmbed();
    if (leave === 'open') await model.open(HOME);
    else model.close();
    held.resolve();
    assert.equal(await choosing, null, leave);
  }
});

test('a document opened while the list is read again after a move or a delete is the one kept', async () => {
  for (const method of ['move', 'remove'] as const) {
    const { model, repository, questions, told } = await opened();
    repository.texts.set(OTHER, '# Other\n');
    questions.answers.delete = true;
    const release = hold(repository, 'list');
    const running = method === 'move' ? model.move('plans/first') : model.delete();
    await new Promise((resolve) => setImmediate(resolve));
    await model.open(OTHER);
    const before = told.length;
    release();
    await running;
    assert.equal(model.path, OTHER, method);
    const after = told.slice(before).map((entry) => entry[0]);
    for (const name of ['follow', 'show', 'inspector']) assert.equal(after.includes(name), false, `${method} ${name}`);
  }
});

test('the panel closed during the delete question does not stop the delete that was confirmed', async () => {
  const { model, repository, questions } = await opened();
  const answer = Promise.withResolvers<boolean>();
  questions.confirmDelete = () => answer.promise;
  const deleting = model.delete();
  model.close();
  answer.resolve(true);
  await deleting;
  assert.deepEqual([repository.texts.has(START), model.isOpen], [false, false]);
});

test('a second document asked for while a delete waits for the first is waited for too', async () => {
  const { model, repository, questions } = await opened();
  repository.texts.set(OTHER, '# Other\n');
  questions.answers.delete = true;
  const first = Promise.withResolvers<string>();
  const second = Promise.withResolvers<string>();
  const read = repository.read.bind(repository);
  const answers = [first.promise, second.promise];
  repository.read = async (path: string) => answers.shift() ?? read(path);
  const text = repository.texts.get(START)!;
  const opening = model.open(START);
  const deleting = model.delete();
  await new Promise((resolve) => setImmediate(resolve));
  const openingOther = model.open(OTHER);
  first.resolve(text);
  await new Promise((resolve) => setImmediate(resolve));
  second.resolve('# Other\n');
  await Promise.all([opening, openingOther, deleting]);
  assert.equal(model.path, OTHER);
  assert.equal(repository.asked.some((call) => call[0] === 'read' && call[1] === HOME), false);
});

test('a document still being read when a delete ends is the one shown, and no other is asked for', async () => {
  const { model, repository, questions } = await opened();
  repository.texts.set(OTHER, '# Other\n');
  questions.answers.delete = true;
  const release = hold(repository, 'read');
  const opening = model.open(OTHER);
  const deleting = model.delete();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(repository.asked.some((call) => call[0] === 'read' && call[1] === HOME), false);
  release();
  await Promise.all([opening, deleting]);
  assert.deepEqual([model.path, model.text], [OTHER, '# Other\n']);
});

test('a deleted document read again, answered late or not at all, is still left', async () => {
  for (const server of ['late', 'unreachable'] as const) {
    const { model, repository, questions } = await opened();
    questions.answers.delete = true;
    const text = repository.texts.get(START)!;
    const answer = Promise.withResolvers<string>();
    const read = repository.read.bind(repository);
    repository.read = async () => {
      repository.read = read;
      return answer.promise;
    };
    const opening = model.open(START).catch(() => false);
    const deleting = model.delete();
    await new Promise((resolve) => setImmediate(resolve));
    if (server === 'late') answer.resolve(text);
    else answer.reject(new Error('unreachable'));
    await Promise.all([opening, deleting]);
    assert.equal(model.path, HOME, server);
  }
});

test('a document refused while a delete waits for it leaves the next one to be opened', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.delete = true;
  const release = hold(repository, 'read');
  const opening = model.open('documents/absent.md');
  const deleting = model.delete();
  await new Promise((resolve) => setImmediate(resolve));
  release();
  await Promise.all([opening, deleting]);
  assert.equal(model.path, HOME);
});

// the writes of a document are made in the order asked, and it is not read while one waits (DT-201)

const tick = () => new Promise((resolve) => setImmediate(resolve));

// the server does what is asked at once; only its answer waits
function holdAnswer(repository: FakeDocumentRepository, method: 'read' | 'save' | 'move' | 'remove') {
  const held = Promise.withResolvers<void>();
  const run = repository[method].bind(repository) as (...args: string[]) => Promise<never>;
  repository[method] = async (...args: string[]) => {
    repository[method] = run;
    const answer = await run(...args);
    await held.promise;
    return answer;
  };
  return () => held.resolve();
}

const MOVED = 'documents/plans/first.md';
const writesOf = (repository: FakeDocumentRepository) => repository.asked.filter(([name]) => name !== 'list' && name !== 'read').map(([name]) => name);

// what the server does when the folders move the open document
function moveOnServer(repository: FakeDocumentRepository, to: string) {
  repository.texts.set(to, repository.texts.get(START)!);
  repository.texts.delete(START);
}

test('a save asked once the server has moved the document waits, then writes at the new place', async () => {
  const { model, repository } = await opened();
  const release = holdAnswer(repository, 'move');
  const moving = model.move('plans/first');
  await tick();
  model.type('typed during the move');
  const saving = model.save();
  await tick();
  release();
  await Promise.all([moving, saving]);
  assert.deepEqual(writesOf(repository), ['move', 'save']);
  assert.deepEqual([repository.texts.get(MOVED), repository.texts.has(START)], ['typed during the move', false]);
  assert.deepEqual([model.path, model.dirty], [MOVED, false]);
});

test('a save asked once the server has removed the document does not make it again', async () => {
  const { model, repository, questions, notifier } = await opened();
  questions.answers.delete = true;
  const release = holdAnswer(repository, 'remove');
  const deleting = model.delete();
  await tick();
  model.type('typed during the delete');
  const saving = model.save();
  await tick();
  release();
  await Promise.all([deleting, saving]);
  assert.deepEqual(writesOf(repository), ['remove']);
  assert.equal(repository.texts.has(START), false);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.deleted']);
});

test('a removal that cannot reach the server leaves the document to be saved', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.delete = true;
  const remove = repository.remove.bind(repository);
  repository.remove = async () => {
    repository.remove = remove;
    throw new Error('unreachable');
  };
  await assert.rejects(model.delete());
  model.type('changed');
  await model.save();
  assert.equal(repository.texts.get(START), 'changed');
});

test('the deleted document still shown, its list out of reach, says so when saved', async () => {
  const { model, repository, questions, notifier } = await opened();
  questions.answers.delete = true;
  const list = repository.list.bind(repository);
  repository.list = async () => {
    repository.list = list;
    throw new Error('unreachable');
  };
  await assert.rejects(model.delete());
  model.type('changed');
  await model.save();
  assert.equal(repository.texts.has(START), false);
  assert.deepEqual([model.dirty, notifier.notices.map((notice) => notice.key)], [true, ['docs.deleted']]);
});

test('what is typed while a save waits its turn is written', async () => {
  const { model, repository } = await opened();
  const release = holdAnswer(repository, 'move');
  const moving = model.move('plans/first');
  await tick();
  model.type('ab');
  const saving = model.save();
  model.type('abcd');
  release();
  await Promise.all([moving, saving]);
  assert.deepEqual([repository.texts.get(MOVED), model.dirty], ['abcd', false]);
});

test('the same move asked twice is made once', async () => {
  const { model, repository, notifier } = await opened();
  await Promise.all([model.move('plans/first'), model.move('plans/first')]);
  assert.deepEqual(writesOf(repository), ['move']);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.moved']);
});

test('a second move starts from where the first one put the document', async () => {
  const { model, repository } = await opened();
  await Promise.all([model.move('plans/first'), model.move('plans/second')]);
  assert.deepEqual([model.path, repository.texts.has(MOVED), repository.texts.has(START)], ['documents/plans/second.md', false, false]);
});

test('the open document read again during its save shows what was written', async () => {
  const { model, repository, questions } = await opened();
  model.type('changed');
  questions.answers.leave = true;
  const release = hold(repository, 'save');
  const saving = model.save();
  const opening = model.open(START);
  await tick();
  release();
  await Promise.all([saving, opening]);
  assert.deepEqual([model.text, model.dirty], ['changed', false]);
});

test('a read asked before a save and answered after it is dropped', async () => {
  const { model, repository } = await opened();
  const release = holdAnswer(repository, 'read');
  const opening = model.open(START);
  await tick();
  model.type('changed');
  await model.save();
  release();
  await opening;
  assert.deepEqual([model.text, model.dirty], ['changed', false]);
});

test('a read asked before a move and answered after it is dropped, and the document is followed', async () => {
  const { model, repository, notifier } = await opened();
  const release = hold(repository, 'read');
  const opening = model.open(START);
  await tick();
  await model.move('plans/first');
  release();
  assert.equal(await opening, true);
  assert.equal(model.path, MOVED);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.moved']);
});

test('a read asked before a delete and answered after it brings nothing back', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.delete = true;
  const release = holdAnswer(repository, 'read');
  const opening = model.open(START);
  await tick();
  const deleting = model.delete();
  await tick();
  release();
  await Promise.all([opening, deleting]);
  assert.equal(model.path, HOME);
});

test('a document left, then opened again during its own save, shows what was written', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  model.type('changed');
  const release = hold(repository, 'save');
  const saving = model.save();
  await tick();
  await model.open(HOME);
  const opening = model.open(START);
  await tick();
  release();
  await Promise.all([saving, opening]);
  assert.deepEqual([model.path, model.text], [START, 'changed']);
});

test('a document opened again while its write waits is shown at once, and what is typed then is kept', async () => {
  for (const leave of [false, true]) {
    const { model, repository, questions } = await opened();
    questions.answers.leave = true;
    const release = hold(repository, 'move');
    const moving = model.move('plans/first');
    await tick();
    if (leave) await model.open(HOME);
    repository.asked.length = 0;
    assert.equal(await model.open(START), true);
    assert.deepEqual(repository.asked.filter(([name]) => name === 'read'), [], String(leave));
    model.type('typed while it moves');
    release();
    await moving;
    assert.deepEqual([model.path, model.text, model.dirty], [MOVED, 'typed while it moves', true], String(leave));
  }
});

test('what is typed after a save, then given up with the document, is not written', async () => {
  for (const leave of ['open', 'close'] as const) {
    const { model, repository, questions } = await opened();
    questions.answers.leave = true;
    const release = hold(repository, 'move');
    const moving = model.move('plans/first');
    await tick();
    model.type('a');
    const saving = model.save();
    model.type('ab');
    if (leave === 'open') await model.open(HOME);
    else model.close();
    release();
    await Promise.all([moving, saving]);
    assert.equal(repository.texts.get(MOVED), 'a', leave);
  }
});

test('the save waiting behind a move of a document left goes to the new path', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  const release = holdAnswer(repository, 'move');
  const moving = model.move('plans/first');
  await tick();
  model.type('changed');
  const saving = model.save();
  await model.open(HOME);
  release();
  await Promise.all([moving, saving]);
  assert.deepEqual([repository.texts.get(MOVED), repository.texts.has(START)], ['changed', false]);
});

test('a document is held until the last of its writes is done, then read again', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  model.type('first');
  const first = hold(repository, 'save');
  const saving = model.save();
  await tick();
  const second = hold(repository, 'save');
  model.type('second');
  const again = model.save();
  await model.open(HOME);
  first();
  await saving;
  await model.open(START);
  assert.equal(model.text, 'second');
  second();
  await again;
  await model.open(HOME);
  repository.texts.set(START, 'changed on disk');
  await model.open(START);
  assert.equal(model.text, 'changed on disk');
});

test('the open document asked again with nothing waiting is read from the file', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  model.type('typed');
  repository.texts.set(START, 'changed on disk');
  await model.open(START);
  assert.deepEqual([model.text, model.dirty], ['changed on disk', false]);
});

test('what is typed before a move that waits its turn is written with it, though the document is left', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  const release = hold(repository, 'move');
  const first = model.move('plans/first');
  await tick();
  model.type('ab');
  const second = model.move('plans/second');
  await model.open(HOME);
  release();
  await Promise.all([first, second]);
  assert.equal(repository.texts.get('documents/plans/second.md'), 'ab');
});

test('what a save wrote after waiting is not replaced by what was asked of it', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  const release = hold(repository, 'move');
  const first = model.move('plans/first');
  await tick();
  model.type('a');
  const saving = model.save();
  const second = model.move('plans/second');
  const third = model.move('plans/third');
  model.type('ab');
  const held = hold(repository, 'move');
  release();
  await Promise.all([first, saving]);
  await tick();
  await model.open(HOME);
  held();
  await Promise.all([second, third]);
  assert.equal(repository.texts.get('documents/plans/third.md'), 'ab');
});

test('what is given up when the same document is asked again is not written', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  const release = hold(repository, 'move');
  const moving = model.move('plans/first');
  await tick();
  model.type('a');
  const saving = model.save();
  model.type('ab');
  await model.open(START);
  assert.equal(model.text, 'a');
  release();
  await Promise.all([moving, saving]);
  assert.equal(repository.texts.get(MOVED), 'a');
});

test('a text refused once and put back is not written by a later move of the document left', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  const start = model.text!;
  model.type('refused');
  repository.server = 'refusing';
  await model.save();
  repository.server = 'up';
  model.type(start);
  const release = hold(repository, 'move');
  const first = model.move('plans/first');
  await tick();
  const second = model.move('plans/second');
  await model.open(HOME);
  release();
  await Promise.all([first, second]);
  assert.equal(repository.texts.get('documents/plans/second.md'), start);
});

test('a late read of a document being moved shows the one held', async () => {
  const { model, repository } = await opened();
  await model.open(HOME);
  const late = holdAnswer(repository, 'read');
  const slow = model.open(START);
  await tick();
  await model.open(START);
  const release = hold(repository, 'move');
  const moving = model.move('plans/first');
  await tick();
  model.type('typed');
  late();
  await slow;
  release();
  await moving;
  assert.deepEqual([model.path, model.text], [MOVED, 'typed']);
});

test('a move asked while the delete waits is not sent', async () => {
  const { model, repository, questions, notifier } = await opened();
  questions.answers.delete = true;
  const release = holdAnswer(repository, 'remove');
  const deleting = model.delete();
  await tick();
  const moving = model.move('plans/first');
  release();
  await Promise.all([deleting, moving]);
  assert.deepEqual(writesOf(repository), ['remove']);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.deleted']);
});

test('a delete asked while the move waits removes the moved document', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.delete = true;
  const release = holdAnswer(repository, 'move');
  const moving = model.move('plans/first');
  await tick();
  const deleting = model.delete();
  await tick();
  release();
  await Promise.all([moving, deleting]);
  assert.deepEqual([repository.texts.has(MOVED), repository.texts.has(START)], [false, false]);
});

test('a document read again while its delete is asked is not made again by a save', async () => {
  const { model, repository, questions } = await opened();
  const answer = Promise.withResolvers<boolean>();
  questions.confirmDelete = () => answer.promise;
  const deleting = model.delete();
  await model.open(START);
  const release = holdAnswer(repository, 'remove');
  answer.resolve(true);
  await tick();
  model.type('changed');
  const saving = model.save();
  release();
  await Promise.all([deleting, saving]);
  assert.equal(repository.texts.has(START), false);
});

test('a move of the deleted document still shown says it is deleted', async () => {
  const { model, repository, questions, notifier } = await opened();
  questions.answers.delete = true;
  const list = repository.list.bind(repository);
  repository.list = async () => {
    repository.list = list;
    throw new Error('unreachable');
  };
  await assert.rejects(model.delete());
  await model.move('plans/first');
  assert.deepEqual(writesOf(repository), ['remove']);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['docs.deleted']);
});

test('a move asked back before the answer is made too', async () => {
  const { model, repository } = await opened();
  await Promise.all([model.move('plans/first'), model.move(START.slice('documents/'.length))]);
  assert.deepEqual([model.path, repository.texts.has(START), repository.texts.has(MOVED)], [START, true, false]);
});

test('a save asked while the folders move the document waits for them, then writes at the new path', async () => {
  const { model, repository, told } = await opened();
  const target = 'documents/features/start.md';
  const answer = Promise.withResolvers<void>();
  const moving = model.whileMoving(async () => {
    moveOnServer(repository, target);
    await answer.promise;
    void model.followFolders({ from: START, to: target });
  });
  await tick();
  model.type('changed');
  const saving = model.save();
  await tick();
  answer.resolve();
  await Promise.all([moving, saving]);
  assert.deepEqual([repository.texts.get(target), repository.texts.has(START)], ['changed', false]);
  assert.deepEqual(told.filter(([name]) => name === 'follow').at(-1), ['follow', target]);
});

test('the save of a document left during a move by the folders goes to its new path', async () => {
  const { model, repository, questions } = await opened();
  questions.answers.leave = true;
  const target = 'documents/features/start.md';
  const answer = Promise.withResolvers<void>();
  const moving = model.whileMoving(async () => {
    moveOnServer(repository, target);
    await answer.promise;
    void model.followFolders({ from: START, to: target });
  });
  await tick();
  model.type('changed');
  const saving = model.save();
  await model.open(HOME);
  answer.resolve();
  await Promise.all([moving, saving]);
  assert.deepEqual([repository.texts.get(target), repository.texts.has(START), model.path], ['changed', false, HOME]);
});

test('the address does not follow a document left while the folders read the list', async () => {
  const { model, repository, told } = await opened();
  const release = hold(repository, 'list');
  const following = model.followFolders({ from: START, to: 'documents/features/start.md' });
  await model.open(HOME);
  told.length = 0;
  release();
  await following;
  assert.deepEqual(told.filter(([name]) => name !== 'list'), []);
});

test('a write that fails does not hold the next one', async () => {
  const { model, repository } = await opened();
  const move = repository.move.bind(repository);
  repository.move = async () => {
    repository.move = move;
    throw new Error('unreachable');
  };
  const moving = model.move('plans/first');
  await assert.rejects(moving);
  model.type('changed');
  await model.save();
  assert.equal(repository.texts.get(START), 'changed');
});

test('a document opened during a delete stays open with its changes', async () => {
  const { model, repository, questions } = await opened();
  repository.texts.set(OTHER, '# Other\n');
  questions.answers.delete = true;
  const release = hold(repository, 'remove');
  const deleting = model.delete();
  await new Promise((resolve) => setImmediate(resolve));
  await model.open(OTHER);
  model.type('changed');
  release();
  await deleting;
  assert.deepEqual([model.path, model.text, model.dirty], [OTHER, 'changed', true]);
  assert.equal(repository.texts.has(START), false);
});

test('a document opened and changed during a save keeps its changes to save', async () => {
  const { model, repository, questions, notifier } = await opened();
  model.type('changed');
  questions.answers.leave = true;
  const release = hold(repository, 'save');
  const saving = model.save();
  await model.open(HOME);
  model.type('home changed');
  release();
  await saving;
  assert.deepEqual([model.path, model.text, model.dirty, repository.texts.get(HOME)], [HOME, 'home changed', true, '# Home\n']);
  assert.equal(repository.texts.get(START), 'changed');
  assert.deepEqual(notifier.notices.at(-1), { key: 'docs.saved', params: { path: START } });
});

test('a document closed during its save is saved, and said so', async () => {
  const { model, repository, notifier } = await opened();
  model.type('changed');
  const release = hold(repository, 'save');
  const saving = model.save();
  model.close();
  release();
  await saving;
  assert.equal(repository.texts.get(START), 'changed');
  assert.deepEqual(notifier.notices, [{ key: 'docs.saved', params: { path: START } }]);
  assert.equal(model.isOpen, false);
});

test('today: of two openings the last answer wins, not the last asked (DT-192)', async () => {
  const { model, repository } = await opened();
  repository.texts.set(OTHER, '# Other\n');
  const release = hold(repository, 'read');
  const first = model.open(HOME);
  await model.open(OTHER);
  release();
  await first;
  assert.equal(model.path, HOME);
});

test('today: what the visual editor has not given yet is lost when another document is opened (DT-192)', async () => {
  const { model, repository, editor, questions } = await opened();
  editor.waiting = 'typed';
  assert.equal(await model.open(HOME), true);
  assert.deepEqual([model.path, questions.asked, editor.flushed, repository.texts.get(START)], [HOME, [], 0, '# Start\n']);
});

test('today: a link to a document with the server out of reach is a rejection nothing handles (DT-192)', async () => {
  const { model, repository } = await opened();
  repository.server = 'down';
  // the handlers of the test runner are set aside while the rejection is caught here
  const handlers = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  try {
    const unhandled = new Promise((resolve) => process.once('unhandledRejection', resolve));
    assert.equal(model.followLink('../features/home.md', false), true);
    unreachable(await unhandled);
  } finally {
    process.removeAllListeners('unhandledRejection');
    for (const handler of handlers) process.on('unhandledRejection', handler);
  }
});
