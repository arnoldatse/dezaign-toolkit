// What the screens say of a review comment (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isInState, isOpen, numberOf, openCount, whereOf } from '../../dist/toolkit/lib/core/review-comment.js';

test('the number of a comment is its id without its prefix and leading zeros', () => {
  assert.equal(numberOf({ id: 'C-007' }), '7');
  assert.equal(numberOf({ id: 'C-010' }), '10');
  assert.equal(numberOf({ id: 'C-100' }), '100');
  assert.equal(numberOf({ id: 'C-101' }), '101');
  assert.equal(numberOf({ id: 'C-1234' }), '1234');
  assert.equal(numberOf({ id: 'C-000' }), '');
});

test('where an element is: the marker, the component and the tag it has', () => {
  assert.equal(whereOf({ marker: 'Header', component: 'button', tag: 'span' }), '[Header] · button · span');
  assert.equal(whereOf({ marker: '', component: '', tag: 'div' }), 'div');
  assert.equal(whereOf({ marker: '', component: '', tag: '' }), '');
});

test('a comment is open by its status only', () => {
  assert.equal(isOpen({ status: 'open' }), true);
  assert.equal(isOpen({ status: 'resolved' }), false);
  assert.equal(isOpen({ status: 'done' }), false);
});

test('the open comments of one page', () => {
  const comments = [
    { page: '/pages/a/', status: 'open' as const },
    { page: '/pages/a/', status: 'resolved' as const },
    { page: '/pages/a/', status: 'done' as const },
    { page: '/pages/b/', status: 'open' as const },
    { page: '/pages/a/', status: 'open' as const },
  ];
  assert.equal(openCount(comments, '/pages/a/'), 2);
  assert.equal(openCount(comments, '/pages/c/'), 0);
});

test('a comment is of its state, and of "default" when it names none', () => {
  assert.equal(isInState({ state: 'empty' }, 'empty'), true);
  assert.equal(isInState({ state: 'empty' }, 'default'), false);
  assert.equal(isInState({ state: '' }, 'default'), true);
  assert.equal(isInState({ state: '' }, 'empty'), false);
});
