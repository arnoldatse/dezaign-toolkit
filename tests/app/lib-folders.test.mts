// The folders of a list: the use cases and the ViewModel, on fakes of their ports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateFolderUseCase, DeleteFolderUseCase, ListFoldersUseCase, MoveItemUseCase, RenameFolderUseCase } from '../../dist/toolkit/lib/app/folders/use-cases.js';
import { FoldersViewModel } from '../../dist/toolkit/lib/app/folders/view-model.js';
import type { FoldersContext } from '../../dist/toolkit/lib/app/folders/view-model.js';
import type { FolderQuestions } from '../../dist/toolkit/lib/app/folders/ports.js';
import { entryFolderRepositoryContract, folderRepositoryContract } from './helpers/folder-repository-contract.mts';
import { FakeFolderRepository, FakeNotifier, FakePreferences } from './helpers/front-fakes.mts';

folderRepositoryContract('the fake folders', async () => {
  const foldersOf = (server: 'up' | 'refusing' | 'down' | 'unreadable') => Object.assign(new FakeFolderRepository(), { server });
  const repository = foldersOf('up');
  repository.addItem('wireframes', '', 'login');
  // the refusing one holds a folder already: a refused write keeps nothing
  const refused = foldersOf('up');
  await refused.create('wireframes', '', 'a');
  refused.server = 'refusing';
  const kept = async () => {
    refused.server = 'up';
    const folders = await refused.list('wireframes', '');
    refused.server = 'refusing';
    return folders;
  };
  return { repository, refused, unreachable: foldersOf('down'), unreadable: foldersOf('unreadable'), area: 'wireframes', item: 'login', kept };
});

for (const [area, item] of [['pages', 'home'], ['components', 'button']] as const) {
  entryFolderRepositoryContract(`the fake folders of the ${area}`, async () => {
    const repository = new FakeFolderRepository();
    repository.addItem(area, '', item);
    return { repository, area, item };
  });
}

test('the list of folders is the repository\'s', async () => {
  const repository = new FakeFolderRepository();
  await repository.create('pages', 'client', 'a');
  assert.deepEqual(await new ListFoldersUseCase(repository).execute('pages', 'client'), ['a']);
});

/** A person who answers each question with `answers` (a cancelled one: null or false). */
class Person implements FolderQuestions {
  readonly asked: string[][] = [];
  answers: { name: string | null; path: string | null; confirm: boolean } = { name: null, path: null, confirm: false };

  async askName(parent: string) {
    this.asked.push(['name', parent]);
    return this.answers.name;
  }

  async askPath(from: string) {
    this.asked.push(['path', from]);
    return this.answers.path;
  }

  async confirmDelete(path: string) {
    this.asked.push(['delete', path]);
    return this.answers.confirm;
  }

}

function screen(context: FoldersContext = { area: 'wireframes' }) {
  const repository = new FakeFolderRepository();
  const questions = new Person();
  const preferences = new FakePreferences();
  const notifier = new FakeNotifier();
  const model = new FoldersViewModel(context, {
    createFolder: new CreateFolderUseCase(repository),
    renameFolder: new RenameFolderUseCase(repository),
    deleteFolder: new DeleteFolderUseCase(repository),
    moveItem: new MoveItemUseCase(repository),
    questions,
    wording: { rootName: () => 'the root' },
    preferences,
    notifier,
  });
  const changes: unknown[] = [];
  const asked: string[] = [];
  model.changed.on((change) => changes.push(change));
  model.newItem.on((folder) => asked.push(folder));
  return { repository, questions, preferences, notifier, model, changes, asked };
}

test('a new item is asked in the folder clicked', async () => {
  const { model, asked } = screen();
  await model.addItem('');
  await model.addItem('a');
  assert.deepEqual(asked, ['', 'a']);
});

test('a new folder: its name cleaned, made inside the parent, said, and the list drawn again', async () => {
  const { repository, questions, notifier, model, changes } = screen({ area: 'pages', space: 'client' });
  questions.answers.name = ' My Screens ';
  await model.create('mobile');
  assert.deepEqual(questions.asked, [['name', 'mobile']]);
  assert.deepEqual(repository.writes, [['create', 'pages', 'client', 'mobile/my-screens']]);
  assert.deepEqual(notifier.notices, [{ key: 'folders.created', params: { folder: 'mobile/my-screens' } }]);
  assert.deepEqual(changes, [{}]);
});

test('a rename writes the cleaned path and says what moved', async () => {
  const { repository, questions, notifier, model, changes } = screen();
  await repository.create('wireframes', '', 'a');
  repository.writes.length = 0;
  questions.answers.path = 'B/C';
  await model.rename('a');
  assert.deepEqual(repository.writes, [['rename', 'wireframes', '', 'a', 'b/c']]);
  assert.deepEqual(notifier.notices, []);
  assert.deepEqual(changes, [{ from: 'a', to: 'b/c', folder: true }]);
});

test('a delete is written only once confirmed', async () => {
  const { repository, questions, model, changes } = screen();
  await repository.create('wireframes', '', 'a');
  repository.writes.length = 0;
  questions.answers.confirm = true;
  await model.delete('a');
  assert.deepEqual(repository.writes, [['remove', 'wireframes', '', 'a']]);
  assert.deepEqual(changes, [{}]);
});

test('a cancelled question, an empty name and the same path write nothing', async () => {
  const { repository, questions, model, changes, notifier } = screen();
  await model.create('');
  questions.answers.name = ' / ';
  await model.create('');
  await model.rename('a');
  questions.answers.path = '!';
  await model.rename('a');
  questions.answers.path = 'A';
  await model.rename('a');
  await model.delete('a');
  assert.deepEqual([repository.writes, changes, notifier.notices], [[], [], []]);
});

test('an item dropped on a folder: the screen saves first, then it moves and is followed', async () => {
  const order: string[] = [];
  const save = async (id: string) => {
    await new Promise((resolve) => setImmediate(resolve));
    order.push(`saved ${id}, ${repository.writes.length} write`);
  };
  const { repository, notifier, model, changes } = screen({ area: 'wireframes', beforeMove: save });
  repository.addItem('wireframes', '', 'login');
  await model.dropItem('login', '', 'mobile');
  assert.deepEqual(order, ['saved login, 0 write']);
  await model.dropItem('mobile/login', 'mobile', '');
  assert.deepEqual(repository.writes, [['move', 'wireframes', '', 'login', 'mobile'], ['move', 'wireframes', '', 'mobile/login', '']]);
  assert.deepEqual(notifier.notices, [{ key: 'folders.moved', params: { folder: 'mobile' }, tone: 'info' }, { key: 'folders.moved', params: { folder: 'the root' }, tone: 'info' }]);
  assert.deepEqual(changes, [{ from: 'login', to: 'mobile/login' }, { from: 'mobile/login', to: 'login' }]);
});

test('a save that fails before a move is said, and nothing moves', async () => {
  const { repository, notifier, model, changes } = screen({ area: 'wireframes', beforeMove: async () => Promise.reject(new Error('Not saved.')) });
  repository.addItem('wireframes', '', 'login');
  await model.dropItem('login', '', 'mobile');
  assert.deepEqual([repository.writes, changes], [[], []]);
  assert.deepEqual(notifier.notices, [{ key: 'folders.failed', params: { error: 'Not saved.' }, tone: 'danger' }]);
});

test('each move is made in the turn the screen gives it, and says what moved before the turn ends', async () => {
  const order: string[] = [];
  const held: (() => void)[] = [];
  const inTurn = async (move: () => Promise<void>) => {
    await new Promise<void>((resolve) => held.push(resolve));
    order.push('turn');
    await move();
    order.push('done');
  };
  const { repository, questions, model } = screen({ area: 'documents', inTurn });
  model.changed.on((change) => order.push(`moved ${change.from} to ${change.to}`));
  await repository.create('documents', '', 'a');
  repository.addItem('documents', '', 'home');
  repository.writes.length = 0;
  questions.answers.path = 'b';
  const moves = [() => model.rename('a'), () => model.dropFolder('b', 'c'), () => model.dropItem('home', '', 'c')];
  for (const [index, move] of moves.entries()) {
    const moving = move();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(repository.writes.length, index, 'nothing moves before its turn');
    held.shift()!();
    await moving;
  }
  assert.deepEqual(order, ['turn', 'moved a to b', 'done', 'turn', 'moved b to c/b', 'done', 'turn', 'moved home to c/home', 'done']);
});

test('every write is made in the space of the list', async () => {
  const { repository, questions, model } = screen({ area: 'pages', space: 'client' });
  await repository.create('pages', 'client', 'a');
  repository.addItem('pages', 'client', 'home');
  repository.writes.length = 0;
  questions.answers = { name: null, path: 'b', confirm: true };
  await model.rename('a');
  await model.dropFolder('b', 'c');
  await model.delete('c/b');
  await model.dropItem('home', '', 'c');
  assert.deepEqual(repository.writes, [
    ['rename', 'pages', 'client', 'a', 'b'],
    ['rename', 'pages', 'client', 'b', 'c/b'],
    ['remove', 'pages', 'client', 'c/b'],
    ['move', 'pages', 'client', 'home', 'c'],
  ]);
});

test('what is made and moved is what the repository answers', async () => {
  const { repository, questions, notifier, model, changes } = screen();
  repository.create = async () => 'made';
  repository.moveItem = async () => 'moved';
  questions.answers.name = 'asked';
  await model.create('');
  await model.dropItem('login', '', 'a');
  assert.deepEqual(notifier.notices[0], { key: 'folders.created', params: { folder: 'made' } });
  assert.deepEqual(changes, [{}, { from: 'login', to: 'moved' }]);
});

test('what a listener throws at once is said', async () => {
  const { questions, notifier, model } = screen();
  model.newItem.on(() => {
    throw new Error('no dialog');
  });
  model.changed.on(() => {
    throw new Error('no drawing');
  });
  await model.addItem('');
  questions.answers.name = 'a';
  await model.create('');
  assert.deepEqual(notifier.notices.map((notice) => notice.params), [{ error: 'no dialog' }, { folder: 'a' }, { error: 'no drawing' }]);
});

test('an item dropped where it is stays, and nothing is saved', async () => {
  let saved = 0;
  const { repository, model } = screen({ area: 'wireframes', beforeMove: () => (saved += 1) });
  await model.dropItem('a/login', 'a', 'a');
  assert.deepEqual([saved, repository.writes], [0, []]);
});

test('a folder dropped on a folder moves under it; where it is or inside itself it stays', async () => {
  const { repository, model, changes } = screen();
  await repository.create('wireframes', '', 'a/b');
  repository.writes.length = 0;
  await model.dropFolder('a/b', 'a');
  await model.dropFolder('a', 'a/b');
  assert.deepEqual(repository.writes, []);
  await model.dropFolder('a/b', '');
  assert.deepEqual(repository.writes, [['rename', 'wireframes', '', 'a/b', 'b']]);
  assert.deepEqual(changes, [{ from: 'a/b', to: 'b', folder: true }]);
});

for (const [server, message] of [['refusing', 'No.'], ['down', 'fetch failed']] as const) {
  test(`every write of the folders that fails (${server}) is said, and nothing is drawn again`, async () => {
    const { repository, questions, notifier, model, changes } = screen();
    repository.server = server;
    questions.answers = { name: 'a', path: 'b', confirm: true };
    await model.create('');
    await model.rename('a');
    await model.delete('a');
    await model.dropItem('x', '', 'a');
    await model.dropFolder('a', 'b');
    const failed = { key: 'folders.failed', params: { error: message }, tone: 'danger' };
    assert.deepEqual(notifier.notices, [failed, failed, failed, failed, failed]);
    assert.deepEqual(changes, []);
  });
}

test('the closed folders are kept per area, and per space when there is one', () => {
  const shared = screen({ area: 'pages' });
  shared.model.setOpen('a', false);
  assert.deepEqual(shared.preferences.closedFolders('pages'), new Set(['a']));
  const spaced = screen({ area: 'pages', space: 'client' });
  spaced.preferences.setClosedFolders('pages:client', new Set(['a', 'b']));
  spaced.model.setOpen('a', true);
  spaced.model.setOpen('c', false);
  assert.deepEqual(spaced.model.closedFolders(), new Set(['b', 'c']));
  assert.deepEqual(spaced.preferences.closedFolders('pages:client'), new Set(['b', 'c']));
});
