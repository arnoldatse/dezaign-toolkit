// The use cases of the review comments, on the in-memory design (behavior of the comments store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AddCommentUseCase, DeleteCommentUseCase, DeleteOldDoneCommentsUseCase, EditCommentUseCase, ListCommentsUseCase, MoveCommentAnchorUseCase, SetCommentStatusUseCase } from '../../toolkit/tools/app/comments/use-cases.mjs';
import { FixedClock, MemoryDesignFiles } from './helpers/memory-design-files.mjs';
import { refusedLater } from './helpers/refused.mjs';

const clock = new FixedClock();
const setup = (design = '{"owner":"Ana"}', comments) => {
  const files = new MemoryDesignFiles({ 'design.json': design, ...(comments ? { 'comments.json': comments } : {}) });
  return { files, add: new AddCommentUseCase({ files, clock }), status: new SetCommentStatusUseCase({ files, clock }) };
};
const NEW = { body: ' Fix this ', page: '/pages/home/', anchor: { selector: '.a', text: 'Hi' }, lang: 'en' };
const ANCHOR = (selector, text) => ({ selector, marker: '', component: '', i18n: '', text, tag: '' });

test('a design with no comments.json lists none', async () => {
  assert.deepEqual(await new ListCommentsUseCase(setup()).execute(), []);
});

test('adding a comment writes comments.json with the next id, the owner of design.json and the date of the clock', async () => {
  const { files, add } = setup();
  assert.deepEqual(await add.execute(NEW), { id: 'C-001', status: 'open', page: '/pages/home/', state: 'default', lang: 'en', anchor: ANCHOR('.a', 'Hi'), body: 'Fix this', createdOn: '2026-12-18', history: [{ on: '2026-12-18', by: 'Ana', status: 'open', note: '' }] });
  assert.equal((await add.execute(NEW)).id, 'C-002');
  assert.equal(JSON.parse(files.files.get('comments.json')).comments.length, 2);
  assert.equal(files.files.get('comments.json').endsWith('}\n'), true);
});

test('the owner is "owner" when design.json has none, is not readable or the name is blank; at most 80 characters', async () => {
  for (const design of ['{}', 'not json', '{"owner":"  "}']) assert.equal((await setup(design).add.execute(NEW)).history[0].by, 'owner');
  assert.equal((await setup(`{"owner":"${'x'.repeat(90)}"}`).add.execute(NEW)).history[0].by, 'x'.repeat(80));
});

test('a bad body or page is refused before anything is read or written', async () => {
  const { files, add } = setup();
  await refusedLater(() => add.execute({ ...NEW, body: ' ' }), 'comment-text', 'A comment needs a text', {});
  await refusedLater(() => add.execute({ ...NEW, page: 'x' }), 'comment-page', 'A comment needs the page path', {});
  assert.equal(files.files.has('comments.json'), false);
});

test('the status changes with the name given, else the owner; the history keeps the note', async () => {
  const { files, add, status } = setup();
  await add.execute(NEW);
  const resolved = await status.execute({ id: 'C-001', status: 'resolved', by: 'agent', note: 'done it' });
  assert.deepEqual(resolved.history[1], { on: '2026-12-18', by: 'agent', status: 'resolved', note: 'done it' });
  const done = await status.execute({ id: 'C-001', status: 'done' });
  assert.deepEqual(done.history[2], { on: '2026-12-18', by: 'Ana', status: 'done', note: '' });
  assert.equal(JSON.parse(files.files.get('comments.json')).comments[0].status, 'done');
  await refusedLater(() => status.execute({ id: 'C-001', status: 'nope' }), 'comment-status', 'Status must be open or resolved or done', {});
  await refusedLater(() => status.execute({ id: 'C-009', status: 'done' }), 'comment-missing', 'No comment C-009', { id: 'C-009' });
});

test('an agent moves a comment onto another element: the first anchor is kept as origin', async () => {
  const { add } = setup();
  await add.execute(NEW);
  const moved = await new MoveCommentAnchorUseCase({ files: add.files, clock }).execute({ id: 'C-001', anchor: { selector: '.b' }, note: 'moved' });
  assert.deepEqual(moved.anchor, ANCHOR('.b', ''));
  assert.deepEqual(moved.origin, { ...ANCHOR('.a', 'Hi'), on: '2026-12-18' });
  assert.equal(moved.history[1].note, 'anchor moved: .a ("Hi") -> .b; moved');
  await refusedLater(() => new MoveCommentAnchorUseCase({ files: add.files, clock }).execute({ id: 'C-001', anchor: {} }), 'comment-anchor', 'An anchor needs a selector', {});
});

test('the owner edits the text of an open comment only', async () => {
  const { files, add, status } = setup();
  await add.execute(NEW);
  const edit = new EditCommentUseCase({ files, clock });
  const edited = await edit.execute({ id: 'C-001', body: ' Better ' });
  assert.equal(edited.body, 'Better');
  await refusedLater(() => edit.execute({ id: 'C-001', body: ' ' }), 'comment-text', 'A comment needs a text', {});
  await status.execute({ id: 'C-001', status: 'done' });
  await refusedLater(() => edit.execute({ id: 'C-001', body: 'x' }), 'comment-not-open', 'Only an open comment can be changed: reopen it first', {});
});

test('the owner deletes a comment, which is returned; an unknown id is refused', async () => {
  const { files, add } = setup();
  await add.execute(NEW);
  await add.execute(NEW);
  const del = new DeleteCommentUseCase({ files });
  assert.equal((await del.execute({ id: 'C-001' })).id, 'C-001');
  assert.deepEqual(JSON.parse(files.files.get('comments.json')).comments.map((comment) => comment.id), ['C-002']);
  await refusedLater(() => del.execute({ id: 'C-001' }), 'comment-missing', 'No comment C-001', { id: 'C-001' });
});

test('the old done comments are deleted: done more than 30 days before the clock, or the days given', async () => {
  const comment = (id, status, on) => ({ id, status, page: '/p/', state: 'default', lang: '', anchor: ANCHOR('.a', ''), body: 'b', createdOn: '2026-01-01', history: [{ on, by: 'o', status, note: '' }] });
  const text = JSON.stringify({ comments: [comment('C-001', 'done', '2026-11-01'), comment('C-002', 'done', '2026-12-10'), comment('C-003', 'open', '2026-11-01')] });
  const first = setup('{}', text);
  assert.deepEqual((await new DeleteOldDoneCommentsUseCase({ files: first.files, clock }).execute()).map((item) => item.id), ['C-001']);
  assert.deepEqual(JSON.parse(first.files.files.get('comments.json')).comments.map((item) => item.id), ['C-002', 'C-003']);
  const second = setup('{}', text);
  assert.deepEqual((await new DeleteOldDoneCommentsUseCase({ files: second.files, clock }).execute({ days: 5 })).map((item) => item.id), ['C-001', 'C-002']);
});
