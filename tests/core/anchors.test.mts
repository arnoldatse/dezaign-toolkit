// Rules of the anchors of the comments (toolkit/tools/core/anchors.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorPageUrl, anchorProblem, commentsToCheck, noElementError, comparableText } from '../../dist/toolkit/tools/core/anchors.mjs';
import { designError } from './helpers/refused.mts';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';

test('the text of an element is compared trimmed, with its runs of spaces made one; nothing is an empty text', () => {
  assert.equal(comparableText('  a \n\t b   c '), 'a b c');
  assert.deepEqual([comparableText(null), comparableText(undefined), comparableText(12)], ['', '', '12']);
});

test('the comments checked are the ones not done', () => {
  const comments = [{ id: 1, status: 'open' }, { id: 2, status: 'done' }, { id: 3, status: 'resolved' }, { id: 4 }] as unknown as Comment[]; // numeric ids and a missing status: only the status is read
  assert.deepEqual(commentsToCheck(comments), [{ id: 1, status: 'open' }, { id: 3, status: 'resolved' }, { id: 4 }]);
});

test('the page of a comment: its state and language, the toolbar off', () => {
  assert.equal(anchorPageUrl('http://localhost:4300', { page: '/pages/home/', state: 'empty', lang: 'fr' }), 'http://localhost:4300/pages/home/?state=empty&lang=fr&shot=1');
  assert.equal(anchorPageUrl('http://localhost:4300', { page: '/client/web/pages/home/' } as Comment), 'http://localhost:4300/client/web/pages/home/?state=default&lang=&shot=1');
  assert.equal(anchorPageUrl('http://localhost:4300', { page: '/spec/', state: '', lang: '' }), 'http://localhost:4300/spec/?state=default&lang=&shot=1');
});

test('an anchor: lost when nothing is found, changed when the text differs, else fine', () => {
  const comment = { id: 7, anchor: { text: 'Save  the file' } } as unknown as Comment; // a numeric id: only the text is read
  assert.deepEqual(anchorProblem(comment, null), { comment, problem: 'lost' });
  assert.deepEqual(anchorProblem(comment, { text: 'Save the\nfile' }), null);
  assert.deepEqual(anchorProblem(comment, { text: 'Save a file' }), { comment, problem: 'changed', now: 'Save a file' });
  const noText = { id: 8, anchor: {} } as unknown as Comment; // a numeric id and an anchor with no text
  assert.deepEqual(anchorProblem(noText, { text: 'anything' }), null);
  assert.deepEqual(anchorProblem({ id: 9, anchor: { text: '' } } as unknown as Comment /* a numeric id */, { text: 'anything' }), null);
});

test('a selector that matches nothing: the text of 0.1.x, with the state and language as they are', () => {
  designError(noElementError({ page: '/pages/home/', state: 'empty', lang: 'fr' }, '.card'), 'anchor-no-element', 'No element matches .card on /pages/home/?state=empty&lang=fr', { selector: '.card', page: '/pages/home/', state: 'empty', lang: 'fr' });
  designError(noElementError({ page: '/spec/' } as Comment, '#x'), 'anchor-no-element', 'No element matches #x on /spec/?state=undefined&lang=undefined', { selector: '#x', page: '/spec/', state: undefined, lang: undefined });
});

test('the page of a comment never leads to another site (DT-39)', () => {
  for (const page of ['//h/x', '/\\h/x', '/\t/h/x', '//', '///h']) assert.throws(() => anchorPageUrl('http://localhost:4300', { page } as Comment), { code: 'page-outside' }, page);
  assert.equal(anchorPageUrl('http://localhost:4300', { page: '/a//b' } as Comment), 'http://localhost:4300/a//b?state=default&lang=&shot=1');
});
