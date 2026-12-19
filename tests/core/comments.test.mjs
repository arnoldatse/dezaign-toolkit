// Rules of the review comments (toolkit/tools/core/comments.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newComment, applyStatus, applyAnchor, applyEdit, removeComment, oldDone, doneOn, cleaningAdvice, describe } from '../../toolkit/tools/core/comments.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const context = { today: '2026-12-18', owner: 'Ana' };
const made = (extra = {}) => newComment([], { body: ' Fix this ', page: '/pages/home/', anchor: { selector: '.a', text: 'Hi' }, lang: 'en', ...extra }, context);
const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('a new comment gets the next id, trimmed text, default state and a first history line', () => {
  assert.deepEqual(newComment([{ id: 'C-007' }], { body: ' Fix this ', page: '/p/' }, context), {
    id: 'C-008', status: 'open', page: '/p/', state: 'default', lang: '',
    anchor: { selector: '', marker: '', component: '', i18n: '', text: '', tag: '' },
    body: 'Fix this', createdOn: '2026-12-18', history: [{ on: '2026-12-18', by: 'Ana', status: 'open', note: '' }],
  });
});

test('a comment needs a text and a page path', () => {
  refused(() => newComment([], { body: '  ', page: '/p/' }, context), 'comment-text', 'A comment needs a text');
  refused(() => newComment([], { body: 'x', page: 'p' }, context), 'comment-page', 'A comment needs the page path');
});

test('long fields are clipped', () => {
  assert.equal(made({ body: 'a'.repeat(5000) }).body.length, 4000);
  assert.equal(made({ anchor: { selector: 's'.repeat(900) } }).anchor.selector.length, 500);
});

test('status change checks the status and the id, and records who and why', () => {
  const list = [made()];
  const comment = applyStatus(list, 'C-001', 'resolved', { by: 'agent', note: 'done it' }, '2026-12-19');
  assert.equal(comment.status, 'resolved');
  assert.deepEqual(comment.history[1], { on: '2026-12-19', by: 'agent', status: 'resolved', note: 'done it' });
  refused(() => applyStatus(list, 'C-001', 'bad', { by: 'x' }, 'd'), 'comment-status', 'Status must be open or resolved or done');
  refused(() => applyStatus(list, 'C-099', 'done', { by: 'x' }, 'd'), 'comment-missing', 'No comment C-099');
});

test('moving the anchor keeps the first one as origin and says so in the history', () => {
  const list = [made()];
  const comment = applyAnchor(list, 'C-001', { selector: '.b', text: 'Yo' }, 'renamed', '2026-12-19');
  assert.equal(comment.anchor.selector, '.b');
  assert.deepEqual(comment.origin.selector, '.a');
  assert.equal(comment.history[1].note, 'anchor moved: .a ("Hi") -> .b ("Yo"); renamed');
  refused(() => applyAnchor(list, 'C-001', {}, '', 'd'), 'comment-anchor', 'An anchor needs a selector');
});

test('only an open comment is edited', () => {
  const list = [made()];
  assert.equal(applyEdit(list, 'C-001', ' new ', context).body, 'new');
  list[0].status = 'done';
  refused(() => applyEdit(list, 'C-001', 'x', context), 'comment-not-open', 'Only an open comment can be changed: reopen it first');
  refused(() => applyEdit(list, 'C-001', '', context), 'comment-text', 'A comment needs a text');
});

test('removing returns the comment and shortens the list', () => {
  const list = [made()];
  assert.equal(removeComment(list, 'C-001').id, 'C-001');
  assert.equal(list.length, 0);
  refused(() => removeComment(list, 'C-001'), 'comment-missing', 'No comment C-001');
});

test('old done comments and the cleaning advice', () => {
  const now = Date.UTC(2026, 11, 18);
  const done = (on) => ({ id: 'C-001', status: 'done', createdOn: '2026-01-01', history: [{ on, status: 'done' }] });
  assert.equal(doneOn(done('2026-11-01')), '2026-11-01');
  assert.equal(oldDone([done('2026-11-01'), done('2026-12-10')], 30, now).length, 1);
  assert.equal(cleaningAdvice([done('2026-12-10')], now), '');
  assert.equal(cleaningAdvice([done('2026-11-01')], now), '1 comment(s) done, 1 done more than 30 days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner\'s OK).');
});

test('describe gives one block an agent can act on', () => {
  const comment = { ...made({ anchor: { selector: '.a', marker: 'M1', text: 'Hi' } }), state: 'default' };
  assert.equal(describe(comment), 'C-001 [open] /pages/home/?state=default&lang=en\n  element: .a\n  section M1\n  text: "Hi"\n  comment: Fix this');
});
