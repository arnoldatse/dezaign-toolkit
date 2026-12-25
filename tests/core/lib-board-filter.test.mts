// What the board shows: the space, the sections, the cards the filters leave (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardSections, filterCounts, inheritedSections, isFiltering, isShown, shownSpace } from '../../dist/toolkit/lib/core/board-filter.js';

const item = (kind: 'page' | 'component', id: string, folder: string, space = '') => ({ kind, id, folder, space });

test('the space asked when the design has it, else every space', () => {
  const spaces = [{ id: '' }, { id: 'client' }];
  assert.equal(shownSpace('client', spaces), 'client');
  assert.equal(shownSpace('', spaces), '');
  assert.equal(shownSpace('all', []), 'all');
  assert.equal(shownSpace('gone', spaces), 'all');
});

test('each filter counts on every item; open is the items with open comments', () => {
  const items = [{ status: 'draft', path: '/a/' }, { status: 'draft', path: '/b/' }, { status: 'validated', path: '/c/' }, { status: 'review', path: '/d/' }] as const;
  assert.deepEqual(filterCounts(items, (path) => (path === '/b/' ? 3 : 0)), { all: 4, draft: 2, review: 1, validated: 1, open: 1 });
});

test('a card by its status and by the text in its name', () => {
  const card = { status: 'draft', open: 0, name: 'home page' };
  assert.equal(isShown(card, 'all', ''), true);
  assert.equal(isShown(card, 'draft', 'me pa'), true);
  assert.equal(isShown(card, 'review', ''), false);
  assert.equal(isShown(card, 'all', 'Home'), false);
});

test('the filter "open" keeps the cards with an open comment, whatever their status', () => {
  assert.equal(isShown({ status: 'draft', open: 1, name: 'a' }, 'open', ''), true);
  assert.equal(isShown({ status: 'draft', open: 0, name: 'a' }, 'open', ''), false);
  assert.equal(isShown({ status: 'spec', open: 0, name: 'a' }, 'draft', ''), false);
  assert.equal(isShown({ status: 'review', open: 2, name: 'a' }, 'draft', ''), false);
});

test('filtering is a status filter or a search', () => {
  assert.equal(isFiltering('all', ''), false);
  assert.equal(isFiltering('draft', ''), true);
  assert.equal(isFiltering('all', 'a'), true);
});

test('the sections of a space: pages then components, the items without folder first, then by folder name', () => {
  const items = [item('component', 'button', ''), item('page', 'zed', 'z'), item('page', 'home', ''), item('page', 'ana', 'a'), item('page', 'other', '', 'client'), item('page', 'two', 'z')];
  assert.deepEqual(boardSections(items, ''), [
    { kind: 'page', folder: '', items: [item('page', 'home', '')] },
    { kind: 'page', folder: 'a', items: [item('page', 'ana', 'a')] },
    { kind: 'page', folder: 'z', items: [item('page', 'zed', 'z'), item('page', 'two', 'z')] },
    { kind: 'component', folder: '', items: [item('component', 'button', '')] },
  ]);
  assert.deepEqual(boardSections(items, 'gone'), []);
});

test('the folders are in the order of their names, not of their character codes', () => {
  const items = [item('page', 'two', 'B'), item('page', 'one', 'a')];
  assert.deepEqual(boardSections(items, ''), [
    { kind: 'page', folder: 'a', items: [item('page', 'one', 'a')] },
    { kind: 'page', folder: 'B', items: [item('page', 'two', 'B')] },
  ]);
});

test('the inherited components, level by level from the shared one, marked, the items given unchanged', () => {
  const items = [item('component', 'button', ''), item('page', 'home', ''), item('component', 'card', '', 'client/web'), item('component', 'menu', '', 'other')];
  assert.deepEqual(inheritedSections(items, 'client/web'), [
    { space: '', items: [{ ...item('component', 'button', ''), inherited: true }] },
    { space: 'client', items: [] },
  ]);
  assert.deepEqual(items[0], item('component', 'button', ''));
  assert.deepEqual(inheritedSections(items, ''), []);
});
