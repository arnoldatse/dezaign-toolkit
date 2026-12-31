// The review comments: the use cases, the contract of their repository on its fake, and the ViewModel of their screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { ReviewComment } from '../../dist/toolkit/lib/core/review-comment.js';
import { AddCommentUseCase, DeleteCommentUseCase, EditCommentTextUseCase, ListCommentsUseCase, SetCommentStatusUseCase } from '../../dist/toolkit/lib/app/comments/use-cases.js';
import { CommentsViewModel } from '../../dist/toolkit/lib/app/comments/view-model.js';
import type { CommentsContext } from '../../dist/toolkit/lib/app/comments/view-model.js';
import { commentRepositoryContract, DRAFT } from './helpers/comment-repository-contract.mts';
import { FakeCommentRepository, FakeNotifier } from './helpers/front-fakes.mts';

const commentsOf = (server: 'up' | 'refusing' | 'down' | 'unreadable') => Object.assign(new FakeCommentRepository(), { server });
commentRepositoryContract('the fake comments', async () => {
  // the refusing one holds a comment already: a refused write keeps nothing
  const refused = commentsOf('up');
  await refused.add(DRAFT);
  refused.server = 'refusing';
  const kept = async () => {
    refused.server = 'up';
    const comments = await refused.list();
    refused.server = 'refusing';
    return comments.length;
  };
  return { repository: commentsOf('up'), refused, unreachable: commentsOf('down'), unreadable: commentsOf('unreadable'), kept };
});

test('each use case does its one operation and gives what the repository gives', async () => {
  const comments = new FakeCommentRepository();
  const list = new ListCommentsUseCase(comments);
  const { id } = await new AddCommentUseCase(comments).execute(DRAFT);
  assert.equal((await new EditCommentTextUseCase(comments).execute(id, 'Smaller')).body, 'Smaller');
  const resolved = await new SetCommentStatusUseCase(comments).execute(id, 'resolved', 'see');
  assert.deepEqual([resolved.status, resolved.history], ['resolved', [{ on: '2026-12-23', by: 'owner', status: 'resolved', note: 'see' }]]);
  assert.deepEqual((await list.execute()).map((comment) => [comment.id, comment.body]), [[id, 'Smaller']]);
  await new DeleteCommentUseCase(comments).execute(id);
  assert.deepEqual(await list.execute(), []);
});

test('a use case passes the refusal of the repository on', async () => {
  const comments = new FakeCommentRepository();
  comments.server = 'refusing';
  await assert.rejects(new AddCommentUseCase(comments).execute(DRAFT), { message: 'No.' });
});


/** The comments screen over a fake repository that holds C-001 (open, Home) and C-002 (resolved, a page of a space). */
async function screen(context: Partial<CommentsContext> = {}, others: string[] = []) {
  const repository = new FakeCommentRepository();
  await repository.add({ ...DRAFT, body: 'Bigger title' });
  await repository.add({ ...DRAFT, page: '/client/pages/welcome/', body: 'Count on the right' });
  await repository.setStatus('C-002', 'resolved', 'Done.');
  for (const body of others) await repository.add({ ...DRAFT, body });
  const notifier = new FakeNotifier();
  const asked: string[] = [];
  const person = { confirms: false };
  const loaded = await repository.list();
  const model = new CommentsViewModel(
    {
      config: { pages: [{ id: 'home', title: 'Home', status: 'draft' }, { id: 'welcome', title: 'Welcome', space: 'client', status: 'draft' }], components: [{ id: 'button', status: 'draft' }] },
      specs: [{ path: '/spec/', title: 'Specification' }],
      spaceTitle: (id) => `the ${id}`,
      comments: loaded,
      status: null,
      ...context,
    },
    {
      editText: new EditCommentTextUseCase(repository),
      setStatus: new SetCommentStatusUseCase(repository),
      remove: new DeleteCommentUseCase(repository),
      questions: { confirmDelete: async (id) => (asked.push(id), person.confirms) },
      notifier,
    },
  );
  const told: unknown[][] = [];
  model.redraw.on((part) => told.push(part === 'bar'
    ? ['bar', model.status, model.count('open'), model.count('resolved'), model.count('done')]
    : ['list', model.groups.map((group) => [group.page, group.comments.map((item) => item.id)]), model.selected?.id ?? null]));
  const ids = () => model.groups.flatMap((group) => group.comments.map((item) => item.id));
  return { model, repository, notifier, asked, person, loaded, told, ids };
}

test('at the arrival, what is resolved is shown first, the status of the address else', async () => {
  const { model, told } = await screen();
  model.start('');
  assert.deepEqual(told, [['bar', 'resolved', 1, 1, 0], ['list', [['/client/pages/welcome/', ['C-002']]], 'C-002']]);
  assert.equal((await screen({ status: 'open' })).model.status, 'open');
  assert.equal(model.comments.length, 2);
});

test('a comment named by the address is selected among all, the bar drawn twice', async () => {
  const { model, told } = await screen();
  model.start('C-001');
  assert.deepEqual(told, [['bar', 'resolved', 1, 1, 0], ['bar', 'all', 1, 1, 0], ['list', [['/client/pages/welcome/', ['C-002']], ['/pages/home/', ['C-001']]], 'C-001']]);
});

test('the filter, the search and the selected comment', async () => {
  const { model, told, ids } = await screen({ status: 'all' });
  model.start('');
  model.select('C-001');
  assert.equal(model.selected!.id, 'C-001');
  model.show('all');
  assert.equal(model.selected!.id, 'C-002');
  model.select('C-001');
  model.search('  BIGGER ');
  assert.deepEqual([model.query, ids(), model.selected!.id], ['bigger', ['C-001'], 'C-001']);
  // the selected one is no longer shown
  model.search('the client');
  assert.deepEqual([ids(), model.selected!.id], [['C-002'], 'C-002']);
  model.search('zzz');
  assert.deepEqual([model.groups, model.selected], [[], null]);
  assert.equal(told.filter(([part]) => part === 'bar').length, 1);
});

test('a page is named by its title, its id or the spec\'s name, with its space', async () => {
  const { model } = await screen();
  assert.equal(model.titleOf('/pages/home/'), 'Home');
  assert.equal(model.titleOf('/client/pages/welcome/'), 'Welcome · the client');
  assert.equal(model.titleOf('/components/button/demo.html'), 'button');
  assert.equal(model.titleOf('/spec/'), 'Specification');
  assert.equal(model.titleOf('/pages/gone/'), '/pages/gone/');
});

test('the text of the selected comment is saved into the same object', async () => {
  const { model, repository, notifier, loaded } = await screen({ status: 'open' });
  model.start('');
  const told: unknown[] = [];
  model.redraw.on((part) => told.push(part));
  await model.saveText('A bigger title');
  assert.deepEqual(told, ['list']);
  assert.equal((await repository.list())[0]!.body, 'A bigger title');
  assert.equal(loaded[0]!.body, 'A bigger title');
  assert.equal(model.selected, loaded[0]);
  assert.deepEqual(notifier.notices, [{ key: 'comment.text-saved', params: { id: 'C-001' } }]);
});

test('a comment is marked done, and opened again with a note', async () => {
  const { model, repository, notifier, told } = await screen();
  model.start('');
  told.length = 0;
  await model.setStatus('done', '');
  assert.deepEqual(told, [['bar', 'resolved', 1, 0, 1], ['list', [], null]]);
  model.show('done');
  await model.setStatus('open', 'Still at the left');
  assert.equal((await repository.list())[1]!.history.at(-1)!.note, 'Still at the left');
  assert.deepEqual(notifier.notices, [{ key: 'comment.marked-done', params: { id: 'C-002' } }, { key: 'comment.reopened', params: { id: 'C-002' } }]);
});

test('a comment is deleted after a question', async () => {
  const { model, repository, notifier, asked, person, told } = await screen();
  model.start('');
  await model.delete();
  assert.deepEqual([asked, (await repository.list()).length], [['C-002'], 2]);
  person.confirms = true;
  told.length = 0;
  await model.delete();
  assert.deepEqual((await repository.list()).map((item) => item.id), ['C-001']);
  assert.deepEqual(told, [['bar', 'resolved', 1, 0, 0], ['list', [], null]]);
  assert.deepEqual(notifier.notices, [{ key: 'comment.deleted', params: { id: 'C-002' } }]);
});

test('with no comment selected, nothing is written nor asked', async () => {
  const { model, repository, asked, told } = await screen();
  repository.server = 'down';
  await model.saveText('x');
  await model.setStatus('done', '');
  await model.delete();
  assert.deepEqual([asked, told], [[], []]);
});

test('a refused write is said with the server\'s text, and the comment stays', async () => {
  const { model, repository, notifier, person, told } = await screen();
  model.start('');
  person.confirms = true;
  repository.server = 'refusing';
  told.length = 0;
  await model.saveText('x');
  await model.setStatus('done', '');
  await model.delete();
  const refusal = { key: 'comment.not-saved', params: { error: 'No.' }, tone: 'danger' };
  assert.deepEqual(notifier.notices, [refusal, refusal, refusal]);
  assert.deepEqual([told, model.selected!.id, model.selected!.status, model.comments.length], [[], 'C-002', 'resolved', 2]);
});

test('today: a write out of reach says nothing and reaches the caller (DT-134)', async () => {
  const { model, repository, notifier, person } = await screen();
  model.start('');
  person.confirms = true;
  repository.server = 'down';
  await assert.rejects(model.saveText('x'), { message: 'fetch failed' });
  await assert.rejects(model.setStatus('done', ''), { message: 'fetch failed' });
  await assert.rejects(model.delete(), { message: 'fetch failed' });
  assert.deepEqual(notifier.notices, []);
});

test('an empty status of the address is kept as it is, and lists nothing', async () => {
  const { model, ids } = await screen({ status: '' });
  model.start('');
  assert.deepEqual([model.status, ids(), model.selected], ['', [], null]);
});

test('a write answered after another comment was selected goes to the one it was asked for', async () => {
  for (const [method, write] of [['editText', 'saveText'], ['setStatus', 'setStatus']] as const) {
    const { model, repository } = await screen({ status: 'all' });
    model.start('C-001');
    const held = Promise.withResolvers<void>();
    const done = repository[method].bind(repository) as (...args: unknown[]) => Promise<ReviewComment>;
    repository[method] = async (...args: unknown[]) => (await held.promise, done(...args));
    const writing = write === 'saveText' ? model.saveText('Changed') : model.setStatus('done', '');
    model.select('C-002');
    const other = structuredClone(model.selected);
    held.resolve();
    await writing;
    const first = model.comments.find((item) => item.id === 'C-001')!;
    assert.equal(write === 'saveText' ? first.body : first.status, write === 'saveText' ? 'Changed' : 'done');
    assert.equal(model.selected!.id, 'C-002');
    assert.deepEqual(model.selected, other);
  }
});

test('a delete answered after another comment was selected removes the one asked, and selects the first shown', async () => {
  const { model, repository, person, ids } = await screen({ status: 'all' }, ['A third one']);
  model.start('C-002');
  person.confirms = true;
  const held = Promise.withResolvers<void>();
  const remove = repository.remove.bind(repository);
  repository.remove = async (id) => (await held.promise, remove(id));
  const deleting = model.delete();
  model.select('C-001');
  held.resolve();
  await deleting;
  assert.deepEqual([ids(), model.selected!.id], [['C-003', 'C-001'], 'C-003']);
});
