// Rules of the review comments (toolkit/tools/core/comments.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../../dist/toolkit/tools/core/comments.mjs';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import { designError, refused } from './helpers/refused.mts';

// Each `!` below: the test builds or reads that element just above, so it is there.

const context = { today: '2026-12-18', owner: 'Ana' };
const made = (extra: Parameters<typeof c.newComment>[1] = {}) => c.newComment([], { body: ' Fix this ', page: '/pages/home/', anchor: { selector: '.a', text: 'Hi' }, lang: 'en', ...extra }, context);

test('a new comment gets the next id (after the highest, ignoring bad ids), trimmed text, default state and a first history line', () => {
  assert.deepEqual(c.newComment([{ id: 'C-007' }, { id: 'C-003' }, { id: 'x' }] as Comment[], { body: ' Fix this ', page: '/p/' }, context), {
    id: 'C-008', status: 'open', page: '/p/', state: 'default', lang: '',
    anchor: { selector: '', marker: '', component: '', i18n: '', text: '', tag: '' },
    body: 'Fix this', createdOn: '2026-12-18', history: [{ on: '2026-12-18', by: 'Ana', status: 'open', note: '' }],
  });
  assert.equal(c.newComment([], { body: 'x', page: '/p/' }, context).id, 'C-001');
  assert.equal(made({ state: 'error' }).state, 'error');
});

test('a comment needs a text and a page path', () => {
  refused(() => c.newComment([], { body: '  ', page: '/p/' }, context), 'comment-text', 'A comment needs a text');
  refused(() => c.newComment([], { page: '/p/' }, context), 'comment-text', 'A comment needs a text');
  refused(() => c.newComment([], { body: 'x', page: 'p' }, context), 'comment-page', 'A comment needs the page path');
  refused(() => c.newComment([], { body: 'x' }, context), 'comment-page', 'A comment needs the page path');
  assert.equal(c.checkCommentText(' a '), 'a');
  c.checkCommentPage('/');
  c.checkStatus('done');
  refused(() => c.checkStatus('closed'), 'comment-status', 'Status must be open or resolved or done');
});

test('long fields are clipped at their limits', () => {
  assert.equal(made({ body: 'a'.repeat(5000) }).body.length, 4000);
  assert.equal(made({ page: `/${'p'.repeat(600)}` }).page.length, 500);
  assert.equal(made({ lang: 'l'.repeat(20) }).lang.length, 10);
  assert.equal(made({ state: 's'.repeat(600) }).state.length, 500);
  assert.equal(made({ anchor: { selector: 's'.repeat(900) } }).anchor.selector.length, 500);
});

test('a status change records who, when and why, clipping both', () => {
  const list = [made()];
  const comment = c.applyStatus(list, 'C-001', 'resolved', { by: 'agent', note: 'done it' }, '2026-12-19');
  assert.equal(comment.status, 'resolved');
  assert.deepEqual(comment.history[1], { on: '2026-12-19', by: 'agent', status: 'resolved', note: 'done it' });
  const long = c.applyStatus(list, 'C-001', 'done', { by: 'b'.repeat(80), note: 'n'.repeat(1500) }, '2026-12-20');
  assert.deepEqual([long.history[2]!.by.length, long.history[2]!.note.length], [50, 1000]);
  assert.equal(c.applyStatus(list, 'C-001', 'open', { by: 'x' }, 'd').history[3]!.note, '');
  refused(() => c.applyStatus(list, 'C-001', 'bad', { by: 'x' }, 'd'), 'comment-status', 'Status must be open or resolved or done');
  refused(() => c.applyStatus(list, 'C-099', 'done', { by: 'x' }, 'd'), 'comment-missing', 'No comment C-099', { id: 'C-099' });
});

test('moving the anchor keeps the very first one as origin, however often it moves', () => {
  const list = [made()];
  const first = c.applyAnchor(list, 'C-001', { selector: '.b', text: 'Yo' }, 'renamed', '2026-12-19');
  assert.deepEqual(first.origin, { selector: '.a', marker: '', component: '', i18n: '', text: 'Hi', tag: '', on: '2026-12-18' });
  assert.deepEqual(first.history[1], { on: '2026-12-19', by: 'agent', status: 'open', note: 'anchor moved: .a ("Hi") -> .b ("Yo"); renamed' });
  const second = c.applyAnchor(list, 'C-001', { selector: '.c' }, '', '2026-12-20');
  assert.deepEqual(second.origin!.selector, '.a');
  assert.deepEqual(second.anchor, { selector: '.c', marker: '', component: '', i18n: '', text: '', tag: '' });
  assert.equal(second.history[2]!.note, 'anchor moved: .b ("Yo") -> .c');
  refused(() => c.applyAnchor(list, 'C-001', {}, '', 'd'), 'comment-anchor', 'An anchor needs a selector');
  refused(() => c.applyAnchor(list, 'C-099', { selector: 'x' }, '', 'd'), 'comment-missing', 'No comment C-099', { id: 'C-099' });
});

test('only an open comment is edited, and its history says so', () => {
  const list = [made()];
  const edited = c.applyEdit(list, 'C-001', ' new ', { today: '2026-12-19', owner: 'Ana' });
  assert.equal(edited.body, 'new');
  assert.deepEqual(edited.history[1], { on: '2026-12-19', by: 'Ana', status: 'open', note: 'text changed' });
  list[0]!.status = 'done';
  refused(() => c.applyEdit(list, 'C-001', 'x', context), 'comment-not-open', 'Only an open comment can be changed: reopen it first');
  refused(() => c.applyEdit(list, 'C-001', '', context), 'comment-text', 'A comment needs a text');
  refused(() => c.applyEdit(list, 'C-099', 'x', context), 'comment-missing', 'No comment C-099', { id: 'C-099' });
});

test('removing returns the comment and shortens the list', () => {
  const list = [made()];
  assert.equal(c.removeComment(list, 'C-001').id, 'C-001');
  assert.equal(list.length, 0);
  refused(() => c.removeComment(list, 'C-001'), 'comment-missing', 'No comment C-001', { id: 'C-001' });
});

test('old done comments: only done ones, strictly more than the days, from the last done entry (else the creation date)', () => {
  const now = Date.UTC(2026, 11, 18);
  const done = (on: string, id = 'C-001') => ({ id, status: 'done', createdOn: '2026-01-01', history: [{ on: '2026-01-01', status: 'open' }, { on, status: 'done' }] }) as Comment;
  assert.equal(c.doneOn(done('2026-11-01')), '2026-11-01');
  assert.equal(c.doneOn({ createdOn: '2026-01-01', history: [{ on: '2026-02-02', status: 'open' }] } as Comment), '2026-01-01');
  assert.equal(c.doneOn({ createdOn: 'x', history: [{ on: '2026-02-01', status: 'done' }, { on: '2026-03-01', status: 'done' }, { on: '2026-04-01', status: 'open' }] } as Comment), '2026-03-01');
  const exactly30 = done('2026-11-18');
  const day31 = done('2026-11-17');
  assert.deepEqual(c.oldDone([exactly30, day31, { ...day31, status: 'open' }], 30, now), [day31]);
  assert.deepEqual(c.oldDone([exactly30], 29, now), [exactly30]);
});

test('the cleaning advice: nothing under 20 done comments unless one is old; the exact text otherwise', () => {
  const now = Date.UTC(2026, 11, 18);
  const done = (on: string) => ({ id: 'C-001', status: 'done', createdOn: '2026-01-01', history: [{ on, status: 'done' }] }) as Comment;
  const text = (done: number, old: number) => `${done} comment(s) done, ${old} done more than 30 days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner's OK).`;
  assert.equal(c.cleaningAdvice([done('2026-12-10')], now), '');
  assert.equal(c.cleaningAdvice([done('2026-11-01')], now), text(1, 1));
  assert.equal(c.cleaningAdvice(Array.from({ length: 19 }, () => done('2026-12-10')), now), '');
  assert.equal(c.cleaningAdvice(Array.from({ length: 20 }, () => done('2026-12-10')), now), text(20, 0));
  assert.equal(c.cleaningAdvice([{ ...done('2026-11-01'), status: 'open' }], now), '');
});

test('applyAnchor: an old anchor without text, texts kept to 40 characters, a note kept to 1000', () => {
  const list = [made({ anchor: { selector: '.a' } })];
  c.applyAnchor(list, 'C-001', { selector: '.b', text: 'x'.repeat(50) }, '', '2026-12-19');
  assert.equal(list[0]!.history[1]!.note, `anchor moved: .a -> .b ("${'x'.repeat(40)}")`);
  c.applyAnchor(list, 'C-001', { selector: '.c', text: 'y'.repeat(50) }, 'z'.repeat(1500), '2026-12-20');
  const head = `anchor moved: .b ("${'x'.repeat(40)}") -> .c ("${'y'.repeat(40)}"); `;
  assert.equal(list[0]!.history[2]!.note, head + 'z'.repeat(1000 - head.length));
});

test('describe: where the comment is, its element, text and origin, as one block', () => {
  const plain = { ...made({ anchor: { selector: '.a', marker: 'M1', text: 'Hi' } }), state: 'default' };
  assert.equal(c.describe(plain), 'C-001 [open] /pages/home/?state=default&lang=en\n  element: .a\n  section M1\n  text: "Hi"\n  comment: Fix this');
  const full = { ...made({ anchor: { selector: '.b', marker: 'M2', component: 'card', i18n: 'home.title', text: 'Yo' } }), origin: { selector: '.a', text: 'Old'.repeat(30) } } as Comment;
  assert.equal(c.describe(full), `C-001 [open] /pages/home/?state=default&lang=en\n  element: .b\n  section M2, component card, text key home.title\n  text: "Yo"\n  first pinned on: .a ("${'Old'.repeat(30).slice(0, 60)}")\n  comment: Fix this`);
  const same = { ...made({ anchor: { selector: '.a', text: 'Hi' } }), origin: { selector: '.a', text: 'Hi' } } as Comment;
  assert.equal(c.describe(same), 'C-001 [open] /pages/home/?state=default&lang=en\n  element: .a\n  text: "Hi"\n  comment: Fix this');
  const otherText = { ...made({ anchor: { selector: '.a', text: 'Hi' } }), origin: { selector: '.a', text: 'Old' } } as Comment;
  assert.equal(c.describe(otherText), 'C-001 [open] /pages/home/?state=default&lang=en\n  element: .a\n  text: "Hi"\n  first pinned on: .a ("Old")\n  comment: Fix this');
  const noText = { ...made({ anchor: { selector: '.a' } }), origin: { selector: '.z' } } as Comment;
  assert.equal(c.describe(noText), 'C-001 [open] /pages/home/?state=default&lang=en\n  element: .a\n  first pinned on: .z\n  comment: Fix this');
});

test('comment pages are rewritten, and the change is reported', () => {
  const comments = { comments: [{ page: '/a/' }, { page: '/b/' }] as Comment[] };
  assert.equal(c.rewriteCommentPages(comments, (path) => (path === '/a/' ? '/x/' : path)), true);
  assert.deepEqual(comments.comments.map((item) => item.page), ['/x/', '/b/']);
  assert.equal(c.rewriteCommentPages({}, (path) => path), false);
  assert.equal(c.rewriteCommentPages({ comments: [{ page: '/a/' }] as Comment[] }, (path) => path), false);
});

test('the statuses cannot be changed by an importer', () => {
  assert.equal(Object.isFrozen(c.STATUSES), true);
});

test('the next id goes past C-099, and a list of bad ids starts at C-001', () => {
  const context = { today: '2026-12-18', owner: 'Ana' };
  assert.equal(c.newComment([{ id: 'C-100' }] as Comment[], { body: 'x', page: '/p/' }, context).id, 'C-101');
  assert.equal(c.newComment([{ id: 'x' }, { id: 'C-ab' }] as Comment[], { body: 'x', page: '/p/' }, context).id, 'C-001');
});

test('removeComment takes the comment out of the list and returns it', () => {
  const list = [{ id: 'C-001' }, { id: 'C-002' }] as Comment[];
  assert.deepEqual(c.removeComment(list, 'C-001'), { id: 'C-001' });
  assert.deepEqual(list, [{ id: 'C-002' }]);
});

test('ownerOf: design.json "owner" trimmed and cut at 80 characters, else "owner"', () => {
  assert.equal(c.ownerOf('{"owner":" Ana "}'), 'Ana');
  assert.equal(c.ownerOf(`{"owner":"${'x'.repeat(80)}"}`), 'x'.repeat(80));
  assert.equal(c.ownerOf(`{"owner":"${'x'.repeat(81)}"}`), 'x'.repeat(80));
  assert.equal(c.ownerOf('{"owner":42}'), '42');
  for (const text of [null, '{}', '{"owner":null}', '{"owner":"  "}', '{"owner":""}']) assert.equal(c.ownerOf(text), 'owner');
});

test('ownerOf: a damaged name (design.json is not UTF-8 there) is "owner"; an ASCII name beside damaged text and an accented name are kept', () => {
  assert.equal(c.ownerOf('{"owner":"Ats\uFFFD"}'), 'owner');
  assert.equal(c.ownerOf(`{"owner":"${'x'.repeat(80)}\uFFFD"}`), 'owner');
  assert.equal(c.ownerOf('{"name":"\uFFFDt\uFFFD","owner":"Ana"}'), 'Ana');
  assert.equal(c.ownerOf('{"owner":"Atsé"}'), 'Atsé');
});

test('ownerOf: a design.json that is not JSON is `file-not-json`, which quotes nothing of it, and one that is `null` a TypeError (only a missing file gives "owner")', () => {
  assert.throws(() => c.ownerOf('null'), TypeError);
  refused(() => c.ownerOf('not json'), 'file-not-json', 'design.json is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.', { path: 'design.json' });
});

test('comments done: the refusal, what resolve and reopen do, the age asked, the comments listed', () => {
  designError(c.doneRefusedError(), 'comment-done-refused', 'Only the design owner marks a comment done (in the browser). An agent marks it resolved: npm run comments -- resolve C-001 "note"');
  designError(c.commentMissingError('C-9'), 'comment-missing', 'No comment C-9', { id: 'C-9' });
  assert.deepEqual([c.statusChangeOf('resolve'), c.statusChangeOf('reopen')], [{ status: 'resolved', by: 'agent' }, { status: 'open', by: undefined }]);
  assert.deepEqual(['7', undefined, 'x', '0'].map(c.cleanDaysOf), [7, 30, 30, 30]);
  const list = [{ id: 'a', status: 'open' }, { id: 'b', status: 'resolved' }] as Comment[];
  assert.deepEqual([c.commentsShown(list, 'all'), c.commentsShown(list, 'resolved'), c.commentsShown(list, 'x')], [list, [list[1]], []]);
});

test('the lines of `npm run comments`', () => {
  const one = made();
  const shown = c.describe(one);
  assert.equal(c.statusLine({ id: 'C-001', status: 'open' } as Comment), 'C-001 is now open');
  assert.deepEqual([...c.listLines([one], 'open')], ['1 open comment(s)', `\n${shown}`]);
  assert.deepEqual([...c.listLines([], 'all')], ['0 comment(s)']);
  assert.deepEqual([...c.adviceLines('careful'), ...c.adviceLines('')], ['\ncareful']);
  assert.deepEqual([...c.anchorProblemLines([])], ['Every comment still points at its element.']);
  assert.deepEqual([...c.anchorProblemLines([{ comment: one, problem: 'lost' }, { comment: one, problem: 'changed', now: 'New' }])], [
    '2 comment(s) to re-anchor (npm run comments -- anchor C-00x "<css selector>"):',
    `\n${shown}\n  LOST: no element at this place any more`,
    `\n${shown}\n  CHANGED: the element there now reads "New"`,
  ]);
  assert.equal(c.movedLine({ id: 'C-001', anchor: { selector: '.a', text: 'T'.repeat(61) } } as Comment), `C-001 now points at .a ("${'T'.repeat(60)}")`);
  assert.equal(c.movedLine({ id: 'C-001', anchor: { selector: '.a', text: '' } } as Comment), 'C-001 now points at .a');
  assert.equal(c.deletedLine([{ id: 'C-001' }, { id: 'C-002' }] as Comment[], 7), '2 comment(s) done more than 7 days ago deleted: C-001, C-002');
  assert.equal(c.deletedLine([], 30), '0 comment(s) done more than 30 days ago deleted');
  const old = { id: 'C-003', page: '/p/', body: 'b'.repeat(81), createdOn: '2000-01-01', history: [] as Comment['history'] } as Comment;
  assert.deepEqual([...c.oldDoneLines([old], 30)], ['1 comment(s) done more than 30 days ago (add --yes to delete them, only after the design owner said yes)', `  C-003 · done 2000-01-01 · /p/ · ${'b'.repeat(80)}`]);
  assert.deepEqual([...c.oldDoneLines([], 30)], ['0 comment(s) done more than 30 days ago']);
});

test('a comment cannot be on a page that leads to another site (DT-39)', () => {
  for (const page of ['//h/x', '/\\h/x', '/\t/h/x', '//', '///h', '//page.invalid/x']) refused(() => c.checkCommentPage(page), 'comment-page', 'A comment needs the page path');
  c.checkCommentPage('/a//b');
});

test('a damaged text does not replace the one of a comment that is not damaged, whatever another comment holds', () => {
  const list = [{ id: 'C-001', status: 'open', body: 'Été', history: [] }, { id: 'C-002', status: 'open', body: '\uFFFD', history: [] as Comment['history'] }] as Comment[];
  refused(() => c.applyEdit(list, 'C-001', '\uFFFD', { today: '2026-12-23', owner: 'Ana' }), 'text-damaged', 'The new text for comments.json holds damaged characters (U+FFFD) and the saved one does not: reload the page, then make your changes again', { path: 'comments.json' });
  assert.deepEqual(list[0], { id: 'C-001', status: 'open', body: 'Été', history: [] });
  assert.equal(c.applyEdit(list, 'C-002', '\uFFFD!', { today: '2026-12-23', owner: 'Ana' }).body, '\uFFFD!');
});
