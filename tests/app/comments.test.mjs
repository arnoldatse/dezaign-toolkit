// The use cases of the review comments, on the in-memory design (behavior of the comments store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AddCommentUseCase, DeleteCommentUseCase, DeleteOldDoneCommentsUseCase, EditCommentUseCase, ListCommentsUseCase, MoveCommentAnchorUseCase, SetCommentStatusUseCase } from '../../toolkit/tools/app/comments/use-cases.mjs';
import { FixedClock, MemoryDesignFiles } from './helpers/memory-design-files.mjs';
import { refusedLater } from './helpers/refused.mjs';

const clock = new FixedClock();
// the owner is given by the constructor (the composition root reads design.json once, core/comments.mjs ownerOf)
const setup = (owner = 'Ana', comments) => {
  const files = new MemoryDesignFiles({ 'design.json': '{"owner":"Not read"}', ...(comments ? { 'comments.json': comments } : {}) });
  return { files, add: new AddCommentUseCase({ files, clock, owner }), status: new SetCommentStatusUseCase({ files, clock, owner }) };
};
const NEW = { body: ' Fix this ', page: '/pages/home/', anchor: { selector: '.a', text: 'Hi' }, lang: 'en' };
const ANCHOR = (selector, text) => ({ selector, marker: '', component: '', i18n: '', text, tag: '' });
/** comments.json as the use cases write it: 2 spaces, LF, a final newline. */
const stored = (comments) => `${JSON.stringify({ comments }, null, 2)}\n`;
/** The comment C-001 as AddCommentUseCase makes it from NEW on the day of the clock, by Ana. */
const FIRST = { id: 'C-001', status: 'open', page: '/pages/home/', state: 'default', lang: 'en', anchor: ANCHOR('.a', 'Hi'), body: 'Fix this', createdOn: '2031-03-04', history: [{ on: '2031-03-04', by: 'Ana', status: 'open', note: '' }] };

test('a design with no comments.json lists none', async () => {
  assert.deepEqual(await new ListCommentsUseCase(setup()).execute(), []);
});

test('the list gives the comments of comments.json as they are stored; a file without "comments" lists none', async () => {
  const kept = { id: 'C-007', status: 'done', page: '/client/pages/shop/', body: 'Old', history: [] };
  assert.deepEqual(await new ListCommentsUseCase(setup('Ana', JSON.stringify({ comments: [kept, { id: 'C-002' }] }))).execute(), [kept, { id: 'C-002' }]);
  assert.deepEqual(await new ListCommentsUseCase(setup('Ana', '{}')).execute(), []);
});

test('adding a comment writes comments.json with the next id, the owner given (not design.json) and the date of the clock', async () => {
  const { files, add } = setup();
  assert.deepEqual(await add.execute(NEW), FIRST);
  assert.equal(files.files.get('comments.json'), stored([FIRST]));
  assert.equal((await add.execute(NEW)).id, 'C-002');
  assert.equal(files.files.get('comments.json'), stored([FIRST, { ...FIRST, id: 'C-002' }]));
});

test('a bad body or page is refused before anything is read or written', async () => {
  // a damaged comments.json: a read before the checks would give its SyntaxError instead
  const { files, add } = setup('Ana', 'not json');
  await refusedLater(() => add.execute({ ...NEW, body: ' ' }), 'comment-text', 'A comment needs a text', {});
  await refusedLater(() => add.execute({ ...NEW, page: 'x' }), 'comment-page', 'A comment needs the page path', {});
  assert.deepEqual({ reads: files.reads, writes: files.writes }, { reads: [], writes: [] });
  assert.equal(files.files.get('comments.json'), 'not json');
});

test('the status changes with the name given, else the owner; the history keeps the note', async () => {
  const { files, add, status } = setup();
  await add.execute(NEW);
  const resolved = await status.execute({ id: 'C-001', status: 'resolved', by: 'agent', note: 'done it' });
  assert.deepEqual(resolved.history[1], { on: '2031-03-04', by: 'agent', status: 'resolved', note: 'done it' });
  const done = await status.execute({ id: 'C-001', status: 'done' });
  assert.deepEqual(done.history[2], { on: '2031-03-04', by: 'Ana', status: 'done', note: '' });
  // only a missing name gives the owner (0.1.x: a default parameter): null is kept as given, an empty name
  const blank = await status.execute({ id: 'C-001', status: 'open', by: null });
  assert.deepEqual(blank.history[3], { on: '2031-03-04', by: '', status: 'open', note: '' });
  await status.execute({ id: 'C-001', status: 'done' });
  assert.equal(JSON.parse(files.files.get('comments.json')).comments[0].status, 'done');
  await refusedLater(() => status.execute({ id: 'C-001', status: 'nope' }), 'comment-status', 'Status must be open or resolved or done', {});
  await refusedLater(() => status.execute({ id: 'C-009', status: 'done' }), 'comment-missing', 'No comment C-009', { id: 'C-009' });
});

test('an agent moves a comment onto another element: the first anchor is kept as origin', async () => {
  const { add } = setup();
  await add.execute(NEW);
  const moved = await new MoveCommentAnchorUseCase({ files: add.files, clock }).execute({ id: 'C-001', anchor: { selector: '.b' }, note: 'moved' });
  assert.deepEqual(moved.anchor, ANCHOR('.b', ''));
  assert.deepEqual(moved.origin, { ...ANCHOR('.a', 'Hi'), on: '2031-03-04' });
  assert.equal(moved.history[1].note, 'anchor moved: .a ("Hi") -> .b; moved');
  assert.equal(add.files.files.get('comments.json'), stored([{
    ...FIRST,
    anchor: ANCHOR('.b', ''),
    history: [...FIRST.history, { on: '2031-03-04', by: 'agent', status: 'open', note: 'anchor moved: .a ("Hi") -> .b; moved' }],
    origin: { ...ANCHOR('.a', 'Hi'), on: '2031-03-04' },
  }]));
  await refusedLater(() => new MoveCommentAnchorUseCase({ files: add.files, clock }).execute({ id: 'C-001', anchor: {} }), 'comment-anchor', 'An anchor needs a selector', {});
});

test('the owner edits the text of an open comment only', async () => {
  const { files, add, status } = setup();
  await add.execute(NEW);
  // another owner than the one who added it: the history names the owner given to the edit use case
  const edit = new EditCommentUseCase({ files, clock: new FixedClock('2031-03-09'), owner: 'Bea' });
  const edited = await edit.execute({ id: 'C-001', body: ' Better ' });
  const expected = { ...FIRST, body: 'Better', history: [...FIRST.history, { on: '2031-03-09', by: 'Bea', status: 'open', note: 'text changed' }] };
  assert.deepEqual(edited, expected);
  assert.equal(files.files.get('comments.json'), stored([expected]));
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

test('the old done comments are deleted: done more than 30 days before the clock (30 kept, 31 deleted), or the days given', async () => {
  // the clock is 2031-03-04: 2031-02-02 is 30 days before, 2031-02-01 31; 2031-02-27 is 5 days before, 2031-02-26 6
  const comment = (id, status, on) => ({ id, status, page: '/p/', state: 'default', lang: '', anchor: ANCHOR('.a', ''), body: 'b', createdOn: '2030-01-01', history: [{ on, by: 'o', status, note: '' }] });
  const [day30, day31, day5, day6, open] = [comment('C-001', 'done', '2031-02-02'), comment('C-002', 'done', '2031-02-01'), comment('C-003', 'done', '2031-02-27'), comment('C-004', 'done', '2031-02-26'), comment('C-005', 'open', '2030-01-01')];
  const text = JSON.stringify({ comments: [day30, day31, day5, day6, open] });
  const first = setup('Ana', text);
  assert.deepEqual(await new DeleteOldDoneCommentsUseCase({ files: first.files, clock }).execute(), [day31]);
  assert.equal(first.files.files.get('comments.json'), stored([day30, day5, day6, open]));
  const second = setup('Ana', text);
  assert.deepEqual(await new DeleteOldDoneCommentsUseCase({ files: second.files, clock }).execute({ days: 5 }), [day30, day31, day6]);
  assert.equal(second.files.files.get('comments.json'), stored([day5, open]));
});
