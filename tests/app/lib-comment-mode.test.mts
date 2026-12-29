// The Comment mode: its ViewModel.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { CommentModeQuestions } from '../../dist/toolkit/lib/app/comment-mode/ports.js';
import { CommentModeViewModel } from '../../dist/toolkit/lib/app/comment-mode/view-model.js';
import { AddCommentUseCase, DeleteCommentUseCase, EditCommentTextUseCase, ListCommentsUseCase, SetCommentStatusUseCase } from '../../dist/toolkit/lib/app/comments/use-cases.js';
import type { ReviewComment } from '../../dist/toolkit/lib/core/review-comment.js';
import { DRAFT } from './helpers/comment-repository-contract.mts';
import { FakeCommentRepository, FakeNotifier } from './helpers/front-fakes.mts';

const HREF = 'http://localhost/pages/home/?lang=en';
const ids = (comments: readonly ReviewComment[]) => comments.map((comment) => comment.id);

/** C-001 open, C-002 done, C-003 of the state "empty" and C-004 of another page. */
async function mode(state = 'default') {
  const comments = new FakeCommentRepository();
  await comments.add(DRAFT);
  await comments.add({ ...DRAFT, state: '' });
  await comments.add({ ...DRAFT, state: 'empty' });
  await comments.add({ ...DRAFT, page: '/pages/other/' });
  await comments.setStatus('C-002', 'done', '');
  const notifier = new FakeNotifier();
  const asked: string[] = [];
  const answers = { sure: true };
  const questions: CommentModeQuestions = {
    async confirmDelete(id) {
      asked.push(id);
      return answers.sure;
    },
  };
  const model = new CommentModeViewModel({ page: '/pages/home/', state, lang: 'en', asked: 'C-003' }, {
    list: new ListCommentsUseCase(comments),
    add: new AddCommentUseCase(comments),
    editText: new EditCommentTextUseCase(comments),
    setStatus: new SetCommentStatusUseCase(comments),
    remove: new DeleteCommentUseCase(comments),
    questions,
    notifier,
  });
  const log: unknown[] = [];
  model.toggled.on(() => log.push(['toggled', model.active]));
  model.listAsked.on(() => log.push(['list', model.filter, ids(model.listed())]));
  model.threadAsked.on(({ comment, scroll }) => log.push(['thread', comment.id, scroll]));
  model.left.on((href) => log.push(['left', href]));
  model.blank.on(() => log.push(['blank']));
  model.refreshed.on(() => log.push(['refreshed', model.here().map((comment) => [comment.id, comment.body])]));
  model.pinsChanged.on(() => log.push(['pins', model.here().map((comment) => [comment.id, comment.status])]));
  await model.load();
  const said = () => notifier.notices.map(({ key, params, tone }) => [key, params, tone]);
  const comment = (id: string) => model.onThisPage().find((item) => item.id === id)!;
  return { model, comments, notifier, asked, answers, log, said, comment };
}

test('the comments of the page, those of the state shown, their counts, and the list by status, the last first', async () => {
  const { model } = await mode();
  assert.deepEqual(ids(model.onThisPage()), ['C-001', 'C-002', 'C-003']);
  assert.deepEqual(ids(model.here()), ['C-001', 'C-002']);
  assert.deepEqual(ids((await mode('empty')).model.here()), ['C-003']);
  assert.deepEqual(model.counts(), { open: 2, resolved: 0, done: 1 });
  assert.deepEqual([model.filter, ids(model.listed()), model.asked], ['open', ['C-003', 'C-001'], 'C-003']);
});

test('a resolved comment is counted and listed under its status', async () => {
  const { model, comments } = await mode();
  await comments.setStatus('C-001', 'resolved', '');
  await model.load();
  model.chooseFilter('resolved');
  assert.deepEqual([model.counts(), ids(model.listed())], [{ open: 1, resolved: 1, done: 1 }, ['C-001']]);
});

test('the list is sorted by number whatever the order the comments come in', async () => {
  const { model, comments } = await mode();
  const [first, second, third, other] = await comments.list();
  comments.list = async () => [second!, third!, first!, other!];
  await model.load();
  model.chooseFilter('all');
  assert.deepEqual(ids(model.listed()), ['C-003', 'C-002', 'C-001']);
});

test('the mode is entered and left, and a filter shows the list', async () => {
  const { model, log } = await mode();
  model.setCommenting(true);
  model.chooseFilter('all');
  model.chooseFilter('done');
  model.setCommenting(false);
  assert.deepEqual(log, [['toggled', true], ['list', 'all', ['C-003', 'C-002', 'C-001']], ['list', 'done', ['C-002']], ['toggled', false]]);
});

test('a comment of the state shown opens; one of another state loads the page there; an unknown one does nothing', async () => {
  const { model, log } = await mode();
  model.open('C-002', HREF);
  model.open('C-001', HREF, true);
  model.open('C-003', HREF, true);
  model.open('C-999', HREF);
  assert.deepEqual(log, [['thread', 'C-002', false], ['thread', 'C-001', true], ['left', `${HREF}&state=empty&comment=C-003&mode=comment`]]);
});

test('a comment is added with the page, the state and the language; its field closes before the pins are drawn', async () => {
  const { model, comments, log, said, notifier } = await mode('empty');
  model.refreshed.on(() => log.push(['said', notifier.notices.length]));
  await model.add(DRAFT.anchor, 'New', () => log.push(['closed', ids(model.here())]));
  const created = (await comments.list()).at(-1)!;
  assert.deepEqual([created.page, created.state, created.lang, created.anchor, created.body], ['/pages/home/', 'empty', 'en', DRAFT.anchor, 'New']);
  assert.deepEqual(log, [['closed', ['C-003', 'C-005']], ['refreshed', [['C-003', 'Bigger'], ['C-005', 'New']]], ['said', 0]]);
  assert.deepEqual(said(), [['comment.added', { id: 'C-005' }, undefined]]);
});

test('a blank text is not sent', async () => {
  const { model, comments, log, notifier } = await mode();
  await model.add(DRAFT.anchor, ' \n ', () => log.push('closed'));
  assert.deepEqual([log, notifier.notices, (await comments.list()).length], [[['blank']], [], 4]);
});

test('a saved text changes the comment the screen holds, said before the screen is drawn', async () => {
  const { model, comment, log, said, notifier } = await mode();
  const held = comment('C-001');
  model.refreshed.on(() => log.push(['said', notifier.notices.length]));
  await model.saveText(held, 'Smaller');
  assert.equal(held.body, 'Smaller');
  assert.deepEqual(log, [['refreshed', [['C-001', 'Smaller'], ['C-002', 'Bigger']]], ['said', 1]]);
  assert.deepEqual(said(), [['comment.text-saved', { id: 'C-001' }, undefined]]);
});

test('a status is set with its note: the pins are drawn, and the list in the mode only', async () => {
  const { model, comment, comments, log, said } = await mode();
  await model.setStatus(comment('C-001'), 'done', 'ok');
  assert.equal((await comments.list())[0]!.history.at(-1)!.note, 'ok');
  assert.deepEqual(log, [['pins', [['C-001', 'done'], ['C-002', 'done']]]]);
  model.setCommenting(true);
  log.length = 0;
  await model.setStatus(comment('C-001'), 'open', '');
  assert.deepEqual(log, [['pins', [['C-001', 'open'], ['C-002', 'done']]], ['list', 'open', ['C-003', 'C-001']]]);
  assert.deepEqual(said(), [['comment.marked-done', { id: 'C-001' }, undefined], ['comment.reopened', { id: 'C-001' }, undefined]]);
});

test('a comment is removed once confirmed', async () => {
  const { model, comment, comments, asked, answers, log, said } = await mode();
  answers.sure = false;
  await model.delete(comment('C-001'));
  assert.deepEqual([asked, log, (await comments.list()).length], [['C-001'], [], 4]);
  answers.sure = true;
  model.setCommenting(true);
  log.length = 0;
  await model.delete(comment('C-001'));
  assert.deepEqual(log, [['pins', [['C-002', 'done']]], ['list', 'open', ['C-003']]]);
  assert.deepEqual(said(), [['comment.deleted', { id: 'C-001' }, undefined]]);
});

const writes = (model: CommentModeViewModel, comment: ReviewComment) => [
  () => model.add(DRAFT.anchor, 'New', () => assert.fail('the field stays')),
  () => model.saveText(comment, 'Smaller'),
  () => model.setStatus(comment, 'done', ''),
  () => model.delete(comment),
];

test('a refused write is said and changes nothing', async () => {
  const { model, comments, comment, log, said } = await mode();
  comments.server = 'refusing';
  for (const write of writes(model, comment('C-001'))) await write();
  assert.deepEqual(said(), Array(4).fill(['comment.not-saved', { error: 'No.' }, 'danger']));
  assert.deepEqual([log, comment('C-001').body, comment('C-001').status, ids(model.onThisPage())], [[], 'Bigger', 'open', ['C-001', 'C-002', 'C-003']]);
});

for (const [name, server, failure] of [['out of reach', 'down', { message: 'fetch failed' }], ['that cannot be read', 'unreadable', SyntaxError]] as const) {
  test(`a write ${name} is not said and reaches the caller (DT-134)`, async () => {
    const { model, comments, comment, log, notifier } = await mode();
    comments.server = server;
    for (const write of writes(model, comment('C-001'))) await assert.rejects(write(), failure);
    assert.deepEqual([log, notifier.notices, ids(model.onThisPage())], [[], [], ['C-001', 'C-002', 'C-003']]);
  });
}
