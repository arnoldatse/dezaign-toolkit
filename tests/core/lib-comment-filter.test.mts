// The comments the comments screen lists, and their groups (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { commentLink, groupByPage, shownComments } from '../../dist/toolkit/lib/core/comment-filter.js';

const comment = (id: string, status: 'open' | 'resolved' | 'done', page: string, body: string, marker = '') =>
  ({ id, status, page, body, anchor: { selector: 'sel', marker, component: '', i18n: 'key.x', text: 'shown', tag: 'p' } });
const list = [
  comment('C-009', 'open', '/pages/a/', 'First'),
  comment('C-011', 'resolved', '/pages/b/', 'Second', 'Hero'),
  comment('C-010', 'done', '/pages/a/', 'Third'),
];
const titleOf = (page: string) => (page === '/pages/a/' ? 'Alpha Page' : 'Beta');
const ids = (status: string, query: string) => shownComments(list, status, query, titleOf).map((item) => item.id);

test('the comments of a status, the last id first, the list given unchanged', () => {
  assert.deepEqual(ids('all', ''), ['C-011', 'C-010', 'C-009']);
  assert.deepEqual(ids('open', ''), ['C-009']);
  assert.deepEqual(ids('resolved', ''), ['C-011']);
  assert.deepEqual(ids('done', ''), ['C-010']);
  assert.deepEqual(ids('other', ''), []);
  assert.deepEqual(list.map((item) => item.id), ['C-009', 'C-011', 'C-010']);
});

test('the comments listed are those given, not copies', () => {
  const [first, second, third] = shownComments(list, 'all', '', titleOf);
  assert.equal(first, list[1]);
  assert.equal(second, list[2]);
  assert.equal(third, list[0]);
});

test('the search reads the id, the text, the element and the page title, without case', () => {
  assert.deepEqual(ids('all', 'c-010'), ['C-010']);
  assert.deepEqual(ids('all', 'c-011 second'), ['C-011']);
  assert.deepEqual(ids('all', 'second'), ['C-011']);
  assert.deepEqual(ids('all', '[hero] · p'), ['C-011']);
  assert.deepEqual(ids('all', 'alpha page'), ['C-010', 'C-009']);
  assert.deepEqual(ids('open', 'second'), []);
  for (const query of ['sel', 'key.x', 'shown', '/pages/', 'Second']) assert.deepEqual(ids('all', query), [], query);
});

test('today: the ids are compared as texts, C-999 before C-1000 (DT-189)', () => {
  const two = [comment('C-999', 'open', '/p/', 'a'), comment('C-1000', 'open', '/p/', 'b')];
  assert.deepEqual(shownComments(two, 'all', '', titleOf).map((item) => item.id), ['C-999', 'C-1000']);
});

test('groups by page, in the order of their first comment', () => {
  assert.deepEqual(groupByPage(shownComments(list, 'all', '', titleOf)).map((group) => [group.page, group.comments.map((item) => item.id)]),
    [['/pages/b/', ['C-011']], ['/pages/a/', ['C-010', 'C-009']]]);
  const mixed = [comment('C-3', 'open', 'a', ''), comment('C-2', 'open', 'b', ''), comment('C-1', 'open', 'a', '')];
  assert.deepEqual(groupByPage(mixed).map((group) => [group.page, group.comments.map((item) => item.id)]), [['a', ['C-3', 'C-1']], ['b', ['C-2']]]);
  assert.deepEqual(groupByPage([]), []);
});

test('the address of the page of a comment, its state and language encoded', () => {
  assert.equal(commentLink({ id: 'C-007', page: '/client/pages/a/', state: 'a b&c', lang: 'fr#' }), '/client/pages/a/?state=a%20b%26c&lang=fr%23&comment=C-007&mode=comment');
});
