// The spaces of the design tree: the use cases and the ViewModel, on fakes of their ports.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { SpaceQuestions } from '../../dist/toolkit/lib/app/spaces/ports.js';
import { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, MoveEntryUseCase, RenameSpaceUseCase } from '../../dist/toolkit/lib/app/spaces/use-cases.js';
import { SpacesViewModel } from '../../dist/toolkit/lib/app/spaces/view-model.js';
import { FakeNotifier, FakePreferences, FakeSpaceRepository, FakeTabMemory } from './helpers/front-fakes.mts';
import { spaceRepositoryContract } from './helpers/space-repository-contract.mts';

spaceRepositoryContract('the fake spaces', async () => {
  const repository = new FakeSpaceRepository();
  repository.entries.set('pages/home', '');
  return {
    repository,
    unreachable: Object.assign(new FakeSpaceRepository(), { server: 'down' as const }),
    unreadable: Object.assign(new FakeSpaceRepository(), { server: 'unreadable' as const }),
    page: 'home',
    spaces: async () => [...repository.spaces].map(([id, space]) => ({ id, ...space })),
  };
});

/** A person who answers each question (a cancelled one: null or false). */
class Person implements SpaceQuestions {
  readonly asked: string[][] = [];
  answers: { name: string | null; title: string | null; path: string | null; confirm: boolean } = { name: null, title: null, path: null, confirm: false };

  async askName(parent: string) {
    this.asked.push(['name', parent]);
    return this.answers.name;
  }

  async askTitle(current: string) {
    this.asked.push(['title', current]);
    return this.answers.title;
  }

  async askPath(id: string) {
    this.asked.push(['path', id]);
    return this.answers.path;
  }

  async confirmDelete(id: string) {
    this.asked.push(['delete', id]);
    return this.answers.confirm;
  }
}

function tree() {
  const repository = new FakeSpaceRepository();
  const questions = new Person();
  const preferences = new FakePreferences();
  const tab = new FakeTabMemory();
  const notifier = new FakeNotifier();
  const model = new SpacesViewModel({
    createSpace: new CreateSpaceUseCase(repository),
    renameSpace: new RenameSpaceUseCase(repository),
    deleteSpace: new DeleteSpaceUseCase(repository),
    createSpec: new CreateSpaceSpecUseCase(repository),
    moveEntry: new MoveEntryUseCase(repository),
    questions,
    wording: { movedNote: (key, space, n) => `${key} ${space} ${n}` },
    preferences,
    tab,
    notifier,
  });
  const state = { changes: 0 };
  model.changed.on(() => (state.changes += 1));
  return { repository, questions, preferences, tab, notifier, model, state };
}

test('a new space: the last part of the name typed, as a path under the parent and as its title', async () => {
  const { repository, questions, model, state } = tree();
  questions.answers.name = 'ignored/ Web App ';
  await model.create('client');
  await model.create('');
  assert.deepEqual(questions.asked, [['name', 'client'], ['name', '']]);
  assert.deepEqual(repository.writes, [['create', 'client/web-app', 'Web App'], ['create', 'web-app', 'Web App']]);
  assert.equal(state.changes, 2);
});

test('a rename writes the title, then the path, each only when it changes, and always draws again', async () => {
  const { repository, questions, model, state } = tree();
  await repository.create('client', 'Client');
  repository.writes.length = 0;
  questions.answers = { ...questions.answers, title: 'Client', path: 'client' };
  await model.rename('client', 'Client');
  assert.deepEqual([repository.writes, state.changes], [[], 1]);
  questions.answers = { ...questions.answers, title: 'Customers', path: 'People/Customers' };
  await model.rename('client', 'Client');
  assert.deepEqual(questions.asked.slice(2), [['title', 'Client'], ['path', 'client']]);
  assert.deepEqual(repository.writes, [['setTitle', 'client', 'Customers'], ['rename', 'client', 'people/customers']]);
  assert.equal(state.changes, 2);
});

test('a path refused after its title was written is said, and nothing is drawn again', async () => {
  const { repository, questions, notifier, model, state } = tree();
  await repository.create('client', 'Client');
  await repository.create('admin', 'Admin');
  repository.writes.length = 0;
  questions.answers = { ...questions.answers, title: 'Customers', path: 'admin' };
  await model.rename('client', 'Client');
  questions.answers = { ...questions.answers, title: 'Customers' };
  await model.rename('client', 'Customers');
  assert.deepEqual(repository.writes, [['setTitle', 'client', 'Customers'], ['rename', 'client', 'admin'], ['rename', 'client', 'admin']]);
  const failed = { key: 'spaces.failed', params: { error: 'The space exists: admin' }, tone: 'danger' };
  assert.deepEqual(notifier.notices, [failed, failed]);
  assert.equal(state.changes, 0);
});

test('a space with no title is offered an empty one', async () => {
  const { questions, model } = tree();
  await model.rename('client', undefined);
  assert.deepEqual(questions.asked, [['title', '']]);
});

test('a delete once confirmed, and a new spec', async () => {
  const { repository, questions, model, state } = tree();
  await repository.create('client', 'Client');
  await repository.create('admin', 'Admin');
  repository.writes.length = 0;
  await model.createSpec('client');
  questions.answers.confirm = true;
  await model.delete('admin');
  assert.deepEqual(repository.writes, [['createSpec', 'client'], ['remove', 'admin']]);
  assert.equal(state.changes, 2);
});

test('a cancelled question or an empty answer writes nothing', async () => {
  const { repository, questions, model, state, notifier } = tree();
  await model.create('');
  questions.answers.name = '!';
  await model.create('');
  await model.rename('client', 'Client');
  questions.answers.title = 'Client';
  await model.rename('client', 'Client');
  questions.answers.path = '!';
  await model.rename('client', 'Client');
  await model.delete('client');
  assert.deepEqual([repository.writes, state.changes, notifier.notices], [[], 0, []]);
});

test('a move keeps its sentence for the next drawing: the texts that stayed, else those that followed', async () => {
  const { repository, tab, model, state } = tree();
  await repository.create('client', 'Client');
  repository.entries.set('pages/home', '');
  const notes: (string | null)[] = [];
  // read when the screen is told to draw again: the sentence is kept by then
  model.changed.on(() => notes.push(tab.spaceNote()));
  repository.moved = { texts: 3, kept: [] };
  await model.move({ kind: 'pages', id: 'home', from: '', to: 'client' });
  repository.moved = { texts: 3, kept: ['a', 'b'] };
  await model.move({ kind: 'pages', id: 'home', from: 'client', to: '' });
  repository.moved = {};
  await model.move({ kind: 'pages', id: 'home', from: '', to: 'client' });
  assert.deepEqual(notes, ['spaces.moved client 3', 'spaces.kept  2', 'spaces.moved client undefined']);
  assert.equal(state.changes, 3);
});

test('the sentence of a move is taken once', () => {
  const { tab, model } = tree();
  assert.equal(model.takeNote(), null);
  tab.setSpaceNote('Moved.');
  assert.deepEqual([model.takeNote(), model.takeNote(), tab.spaceNote()], ['Moved.', null, null]);
});

for (const [server, message] of [['refusing', 'No.'], ['down', 'fetch failed']] as const) {
  test(`every write of the spaces that fails (${server}) is said, and nothing is drawn again`, async () => {
    const { repository, questions, notifier, model, state, tab } = tree();
    repository.server = server;
    questions.answers = { name: 'a', title: 'B', path: 'b', confirm: true };
    await model.create('');
    await model.rename('a', 'A');
    await model.delete('a');
    await model.createSpec('a');
    await model.move({ kind: 'pages', id: 'home', from: '', to: 'a' });
    const failed = { key: 'spaces.failed', params: { error: message }, tone: 'danger' };
    assert.deepEqual(notifier.notices, [failed, failed, failed, failed, failed]);
    assert.deepEqual([state.changes, tab.spaceNote()], [0, null]);
  });
}

test('the closed spaces are kept', () => {
  const { model, preferences } = tree();
  model.setOpen('a', false);
  model.setOpen('', false);
  model.setOpen('a', true);
  assert.deepEqual([model.closedSpaces(), preferences.closedSpaces()], [new Set(['']), new Set([''])]);
});
