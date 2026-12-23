// The use cases of the review comments, on the in-memory design (behavior of the comments store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AddCommentUseCase, DeleteCommentUseCase, DeleteOldDoneCommentsUseCase, EditCommentUseCase, ListCommentsUseCase, MoveCommentAnchorUseCase, PreviewOldDoneCommentsUseCase, ReanchorCommentUseCase, ReviewCommentsUseCase, CheckCommentAnchorsUseCase, SetCommentStatusUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { FixedClock, MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';
import { CheckAnchorsUseCase, ComputeAnchorUseCase } from '../../dist/toolkit/tools/app/anchors/use-cases.mjs';
import { FakeAnchorBrowser, FakePreviewServer } from './helpers/fake-browser.mts';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
// Each `!` below: the test builds or reads that element just above, so it is there.

const clock = new FixedClock();
/** comments.json as it was saved. */
const savedIn = (files: MemoryDesignFiles): { comments: Comment[] } => JSON.parse(files.files.get('comments.json') as string);
// the owner is given by the constructor (the composition root reads design.json once, core/comments.mts ownerOf)
const setup = (owner = 'Ana', comments?: string) => {
  const files = new MemoryDesignFiles({ 'design.json': '{"owner":"Not read"}', ...(comments ? { 'comments.json': comments } : {}) });
  return { files, add: new AddCommentUseCase({ files, clock, owner }), status: new SetCommentStatusUseCase({ files, clock, owner }) };
};
const NEW = { body: ' Fix this ', page: '/pages/home/', anchor: { selector: '.a', text: 'Hi' }, lang: 'en' };
const ANCHOR = (selector: string, text: string) => ({ selector, marker: '', component: '', i18n: '', text, tag: '' });
/** comments.json as the use cases write it: 2 spaces, LF, a final newline. */
const stored = (comments: readonly object[]) => `${JSON.stringify({ comments }, null, 2)}\n`;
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
  // a damaged comments.json: a read before the checks would give file-not-json instead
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
  // @ts-expect-error: no author is given as null
  const blank = await status.execute({ id: 'C-001', status: 'open', by: null });
  assert.deepEqual(blank.history[3], { on: '2031-03-04', by: '', status: 'open', note: '' });
  await status.execute({ id: 'C-001', status: 'done' });
  assert.equal(savedIn(files).comments[0]!.status, 'done');
  await refusedLater(() => status.execute({ id: 'C-001', status: 'nope' }), 'comment-status', 'Status must be open or resolved or done', {});
  await refusedLater(() => status.execute({ id: 'C-009', status: 'done' }), 'comment-missing', 'No comment C-009', { id: 'C-009' });
});

test('an agent moves a comment onto another element: the first anchor is kept as origin', async () => {
  const { add } = setup();
  await add.execute(NEW);
  const moved = await new MoveCommentAnchorUseCase({ files: add.files, clock }).execute({ id: 'C-001', anchor: { selector: '.b' }, note: 'moved' });
  assert.deepEqual(moved.anchor, ANCHOR('.b', ''));
  assert.deepEqual(moved.origin, { ...ANCHOR('.a', 'Hi'), on: '2031-03-04' });
  assert.equal(moved.history[1]!.note, 'anchor moved: .a ("Hi") -> .b; moved');
  assert.equal((add.files as MemoryDesignFiles).files.get('comments.json'), stored([{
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
  assert.deepEqual(savedIn(files).comments.map((comment) => comment.id), ['C-002']);
  await refusedLater(() => del.execute({ id: 'C-001' }), 'comment-missing', 'No comment C-001', { id: 'C-001' });
});

test('the old done comments are deleted: done more than 30 days before the clock (30 kept, 31 deleted), or the days given', async () => {
  // the clock is 2031-03-04: 2031-02-02 is 30 days before, 2031-02-01 31; 2031-02-27 is 5 days before, 2031-02-26 6
  const comment = (id: string, status: string, on: string) => ({ id, status, page: '/p/', state: 'default', lang: '', anchor: ANCHOR('.a', ''), body: 'b', createdOn: '2030-01-01', history: [{ on, by: 'o', status, note: '' }] });
  const [day30, day31, day5, day6, open] = [comment('C-001', 'done', '2031-02-02'), comment('C-002', 'done', '2031-02-01'), comment('C-003', 'done', '2031-02-27'), comment('C-004', 'done', '2031-02-26'), comment('C-005', 'open', '2030-01-01')];
  const text = JSON.stringify({ comments: [day30, day31, day5, day6, open] });
  const first = setup('Ana', text);
  assert.deepEqual(await new DeleteOldDoneCommentsUseCase({ files: first.files, clock }).execute(), [day31]);
  assert.equal(first.files.files.get('comments.json'), stored([day30, day5, day6, open]));
  const second = setup('Ana', text);
  assert.deepEqual(await new DeleteOldDoneCommentsUseCase({ files: second.files, clock }).execute({ days: 5 }), [day30, day31, day6]);
  assert.equal(second.files.files.get('comments.json'), stored([day5, open]));
});

// the clock of these tests is 2031-03-04: done 2031-02-02 is 30 days old (kept), 2031-02-01 is 31 (old)
const doneOnDay = (id: string, on: string) => ({ id, status: 'done', page: '/p/', body: 'x', history: [{ on, by: 'Ana', status: 'done', note: '' }] });

test('the preview lists what the deletion would remove, on both sides of the age, and writes nothing', async () => {
  const text = JSON.stringify({ comments: [doneOnDay('C-001', '2031-02-01'), doneOnDay('C-002', '2031-02-02'), { id: 'C-003', status: 'open' }] });
  const files = new MemoryDesignFiles({ 'comments.json': text });
  const preview = new PreviewOldDoneCommentsUseCase({ files, clock });
  assert.deepEqual((await preview.execute()).map(({ id }) => id), ['C-001']);
  assert.deepEqual((await preview.execute({ days: 29 })).map(({ id }) => id), ['C-001', 'C-002']);
  assert.deepEqual(files.writes, []);
  assert.deepEqual((await new DeleteOldDoneCommentsUseCase({ files, clock }).execute({ days: 29 })).map(({ id }) => id), ['C-001', 'C-002']);
});

test('the review gives the comments of the word asked and the advice told by the clock', async () => {
  const files = new MemoryDesignFiles({ 'comments.json': JSON.stringify({ comments: [doneOnDay('C-001', '2031-02-01'), { id: 'C-002', status: 'open' }] }) });
  const review = new ReviewCommentsUseCase({ files, clock });
  const [list, told, ...more] = await Array.fromAsync(review.execute({ which: 'open' }));
  assert.deepEqual(list!.comments!.map(({ id }) => id), ['C-002']);
  assert.match(told!.advice!, /^1 comment\(s\) done, 1 done more than 30 days ago/);
  assert.deepEqual([more, files.reads], [[], ['comments.json']]);
  assert.equal((await review.execute({ which: 'all' }).next()).value.comments.length, 2);
});

test('the review gives the comments before the advice fails on a done comment with no history', async () => {
  const files = new MemoryDesignFiles({ 'comments.json': JSON.stringify({ comments: [{ id: 'C-001', status: 'open' }, { id: 'C-002', status: 'done' }] }) });
  const review = new ReviewCommentsUseCase({ files, clock }).execute({ which: 'open' });
  assert.deepEqual((await review.next()).value, { comments: [{ id: 'C-001', status: 'open' }] });
  await assert.rejects(review.next(), TypeError);
});

/** The real use cases of the comments and of the anchors on a fake browser (CR-14). */
function anchoring(comments: readonly object[], pages: NonNullable<ConstructorParameters<typeof FakeAnchorBrowser>[1]>['pages'] = {}) {
  const events: string[] = [];
  const files = new MemoryDesignFiles({ 'comments.json': JSON.stringify({ comments }) });
  const ports = { server: new FakePreviewServer(events), browser: new FakeAnchorBrowser(events, { pages }) };
  const listComments = new ListCommentsUseCase({ files });
  return {
    events, files,
    check: new CheckCommentAnchorsUseCase({ listComments, checkAnchors: new CheckAnchorsUseCase(ports) }),
    reanchor: new ReanchorCommentUseCase({ listComments, computeAnchor: new ComputeAnchorUseCase(ports), moveCommentAnchor: new MoveCommentAnchorUseCase({ files, clock }) }),
  };
}
const PINNED = { id: 'C-001', status: 'open', page: '/pages/home/index.html', state: 'default', lang: 'en', anchor: { id: 'a', selector: 'h1', text: 'Home' }, createdOn: '2031-01-01', history: [] };
const PAGE = 'http://localhost:4100/pages/home/index.html?state=default&lang=en&shot=1';

test('re-anchoring a comment computes the anchor on its page and moves it there', async () => {
  const { reanchor, events, files } = anchoring([PINNED], { [PAGE]: { anchors: { '.a': ANCHOR('.a', 'New') } } });
  const moved = await reanchor.execute({ id: 'C-001', selector: '.a', note: 'why' });
  assert.deepEqual([moved.anchor.selector, moved.origin!.selector], ['.a', 'h1']);
  assert.equal(events.includes('anchorOf .a'), true);
  assert.equal(savedIn(files).comments[0]!.history.at(-1)!.note, 'anchor moved: h1 ("Home") -> .a ("New"); why');
});

test('re-anchoring a comment that is not there opens no page and no server', async () => {
  const { reanchor, events } = anchoring([PINNED]);
  await refusedLater(() => reanchor.execute({ id: 'C-009', selector: '.a' }), 'comment-missing', 'No comment C-009', { id: 'C-009' });
  assert.deepEqual(events, []);
});

test('the check of the anchors reads the comments and looks at them', async () => {
  const { check } = anchoring([PINNED]);
  assert.deepEqual((await check.execute()).map(({ problem }) => problem), ['lost']);
});

test('the check of the anchors stops on a stored page that leads to another site, and opens no page', async () => {
  const { check, events } = anchoring([{ ...PINNED, page: '//host/x' }]);
  await refusedLater(() => check.execute(), 'page-outside', 'Not a page of this design: //host/x', { path: '//host/x' });
  assert.deepEqual(events.filter((event) => event.startsWith('open')), []);
});

test('re-anchoring a comment whose page leads to another site opens no page and writes nothing', async () => {
  const { reanchor, events, files } = anchoring([{ ...PINNED, page: '//host/x' }]);
  await refusedLater(() => reanchor.execute({ id: 'C-001', selector: '.a' }), 'page-outside', 'Not a page of this design: //host/x', { path: '//host/x' });
  assert.deepEqual(events.filter((event) => event.startsWith('open ')), []);
  assert.deepEqual(files.writes, []);
});

test('a comments.json that is not JSON is file-not-json, for the list and for a change, nothing of its text quoted and nothing written', async () => {
  const text = '{"comments":[{"id":"C-001","body":s3cr3t}]}';
  const { files, add } = setup('Ana', text);
  await refusedNotJson(() => new ListCommentsUseCase({ files }).execute(), 'comments.json');
  await refusedNotJson(() => add.execute(NEW), 'comments.json');
  assert.deepEqual(files.writes, []);
});
