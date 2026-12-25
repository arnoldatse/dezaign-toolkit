// The board: its ViewModel on fakes of its ports, with the real move of a space.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { BoardQuestions } from '../../dist/toolkit/lib/app/board/ports.js';
import { BoardViewModel } from '../../dist/toolkit/lib/app/board/view-model.js';
import { MoveEntryUseCase } from '../../dist/toolkit/lib/app/spaces/use-cases.js';
import type { DesignItem } from '../../dist/toolkit/lib/core/design-items.js';
import type { ReviewComment } from '../../dist/toolkit/lib/core/review-comment.js';
import type { View } from '../../dist/toolkit/lib/core/view-zoom.js';
import { FakeNotifier, FakeSpaceRepository, FakeTabMemory } from './helpers/front-fakes.mts';

const item = (kind: DesignItem['kind'], id: string, space: string, status: DesignItem['status'], folder = ''): DesignItem =>
  ({ kind, id, title: id, status, folder, space, path: `/${kind}s/${id}/` });

const items = [
  item('page', 'home', '', 'draft'),
  item('component', 'card', '', 'review'),
  item('page', 'orders', 'client', 'review', 'sales'),
  item('page', 'start', 'client', 'validated'),
  item('component', 'badge', 'client', 'validated'),
];
const spaces = [{ id: '', title: 'Shared', files: {} }, { id: 'client', title: 'Client', files: {} }];
const specs = [{ space: 'client', title: 'Client spec', path: '/spec/?space=client' }];
const comment = (page: string, status: ReviewComment['status']) => ({ page, status }) as unknown as ReviewComment; // only what the counts read
const comments = [comment('/pages/home/', 'open'), comment('/pages/home/', 'open'), comment('/pages/start/', 'done'), comment('/components/card/', 'open')];

const CANVAS = { width: 200, height: 100 };

function board({ askedSpace = null as string | null, design = { items, spaces, specs, comments }, tab = new FakeTabMemory() } = {}) {
  const repository = new FakeSpaceRepository();
  repository.spaces.set('client', { title: 'Client', spec: false });
  repository.entries.set('pages/home', '');
  const asked: string[][] = [];
  const answer = { space: null as string | null };
  const questions: BoardQuestions = {
    askSpace: async (name, from) => {
      asked.push([name, from]);
      return answer.space;
    },
  };
  const notifier = new FakeNotifier();
  const model = new BoardViewModel({ session: design, askedSpace }, {
    moveEntry: new MoveEntryUseCase(repository),
    questions,
    wording: { movedNote: (key, space, n) => `${key} ${space} ${n}` },
    tab,
    notifier,
  });
  const events: unknown[][] = [];
  model.spaceChanged.on(() => events.push(['space', model.space, tab.boardSpace()]));
  const probe = { status: 'draft', open: 0, name: 'home page' };
  model.filtered.on(() => events.push(['filtered', model.filter, model.isFiltering(), model.shows(probe)]));
  // what is kept is read when the signal comes: the view is drawn before it is kept
  model.viewChanged.on((view) => events.push(['view', { ...view }, tab.boardView()]));
  model.dragging.on((pointer) => events.push(['dragging', pointer]));
  model.moved.on(() => events.push(['moved', tab.spaceNote()]));
  return { model, repository, asked, answer, notifier, tab, events };
}

/** A board whose tab kept this view. */
function viewed(view: View) {
  const tab = new FakeTabMemory();
  tab.setBoardView(view);
  const made = board({ tab });
  made.model.restoreView();
  const last = () => made.events.at(-1)?.[1];
  return { ...made, last };
}

test('the space shown: the one asked, else the one the tab kept, else all; an unknown one is all', () => {
  const tab = new FakeTabMemory();
  assert.equal(board({ tab }).model.space, 'all');
  tab.setBoardSpace('');
  assert.equal(board({ tab }).model.space, '');
  tab.setBoardSpace('client');
  assert.equal(board({ tab }).model.space, 'client');
  assert.equal(board({ tab, askedSpace: '' }).model.space, '');
  assert.equal(board({ tab, askedSpace: 'gone' }).model.space, 'all');
  assert.equal(tab.boardSpace(), 'client');
});

test('the counts are those of the whole design, whatever the space shown', () => {
  const { model } = board({ askedSpace: 'client' });
  assert.deepEqual(model.counts(), { all: 5, draft: 1, review: 2, validated: 2, open: 2 });
  assert.deepEqual([model.openCount('/pages/home/'), model.openCount('/pages/start/')], [2, 0]);
});

test('every space has a block with its sections and its spec; a space shown alone also gets what it inherits', () => {
  const all = board().model.blocks();
  assert.deepEqual(all.map((block) => [block.space.id, block.sections.map((section) => [section.kind, section.folder, section.items.map((one) => one.id)]), block.spec?.title, block.inherited]), [
    ['', [['page', '', ['home']], ['component', '', ['card']]], undefined, []],
    ['client', [['page', '', ['start']], ['page', 'sales', ['orders']], ['component', '', ['badge']]], 'Client spec', []],
  ]);
  const alone = board({ askedSpace: 'client' }).model.blocks();
  assert.deepEqual(alone.map((block) => [block.space.id, block.inherited.map((level) => [level.space, level.items.map((one) => [one.id, one.inherited])])]), [['client', [['', [['card', true]]]]]]);
  assert.deepEqual(board({ askedSpace: '' }).model.blocks().map((block) => [block.space.id, block.inherited]), [['', []]]);
});

test('several spaces: the shared one and at least another', () => {
  assert.equal(board().model.hasSeveralSpaces(), true);
  assert.equal(board({ design: { items, spaces: [spaces[0]!], specs, comments } }).model.hasSeveralSpaces(), false);
});

test('the board is empty without page, component and space', () => {
  assert.equal(board().model.isEmpty(), false);
  assert.equal(board({ design: { items: [], spaces, specs, comments } }).model.isEmpty(), false);
  assert.equal(board({ design: { items: [], spaces: [spaces[0]!], specs, comments } }).model.isEmpty(), true);
  assert.equal(board({ design: { items, spaces: [spaces[0]!], specs, comments } }).model.isEmpty(), false);
});

test('a filter and the search keep the cards that have both, until they are reset', () => {
  const { model, events } = board();
  const card = { status: 'draft', open: 0, name: 'home page' };
  assert.deepEqual([model.filter, model.isFiltering(), model.shows(card)], ['all', false, true]);
  model.chooseFilter('review');
  assert.deepEqual([model.filter, model.isFiltering(), model.shows(card), model.shows({ ...card, status: 'review' })], ['review', true, false, true]);
  model.search('orders');
  assert.equal(model.shows({ ...card, status: 'review' }), false);
  model.resetFilters();
  assert.deepEqual([model.filter, model.isFiltering(), model.shows(card)], ['all', false, true]);
  model.search('page');
  assert.deepEqual([model.isFiltering(), model.shows(card)], [true, true]);
  model.search('orders');
  model.resetFilters();
  assert.deepEqual(events, [
    ['filtered', 'review', true, false],
    ['filtered', 'review', true, false],
    ['filtered', 'all', false, true],
    ['filtered', 'all', true, true],
    ['filtered', 'all', true, false],
    ['filtered', 'all', false, true],
  ]);
});

test('a space chosen is kept for the tab, then drawn', () => {
  const { model, events } = board();
  model.chooseSpace('client');
  assert.deepEqual(events, [['space', 'client', 'client']]);
});

test('the view the tab kept comes back when its zoom is a number, and is shown then kept', () => {
  const { model, events, tab } = viewed({ x: 10, y: 20, zoom: 0.5 });
  model.showView();
  assert.deepEqual(events, [['view', { x: 10, y: 20, zoom: 0.5 }, { x: 10, y: 20, zoom: 0.5 }]]);
  assert.deepEqual(tab.boardView(), { x: 10, y: 20, zoom: 0.5 });
  const fresh = board();
  fresh.model.restoreView();
  fresh.model.showView();
  assert.deepEqual(fresh.events, [['view', { x: 0, y: 0, zoom: 1 }, null]]);
  assert.deepEqual(fresh.tab.boardView(), { x: 0, y: 0, zoom: 1 });
});

test('a kept view that cannot be read fails when it is restored, not before', () => {
  const tab = new FakeTabMemory();
  tab.unreadable = true;
  const { model } = board({ tab });
  assert.throws(() => model.restoreView(), new SyntaxError('Unexpected token'));
});

test('the zoom buttons go one step up or down from the centre of the canvas, and 0 shows the whole plane', () => {
  const { model, last, events, tab } = viewed({ x: 10, y: 20, zoom: 0.5 });
  model.zoomButton(1, CANVAS, CANVAS);
  assert.deepEqual(last(), { x: -35, y: 5, zoom: 0.75 });
  assert.deepEqual([events.length, tab.boardView()], [1, { x: -35, y: 5, zoom: 0.75 }]);
  model.zoomButton(-1, CANVAS, CANVAS);
  assert.deepEqual(last(), { x: 10, y: 20, zoom: 0.5 });
  model.zoomButton(0, { width: 1032, height: 800 }, { width: 2000, height: 1000 });
  assert.deepEqual(last(), { x: 16, y: 16, zoom: 0.5 });
});

// a view computed with floating numbers, to 6 decimals (+ 0: no negative zero)
const rounded = (view: unknown) => Object.fromEntries(Object.entries(view as View).map(([name, value]) => [name, Number(value.toFixed(6)) + 0]));

test('the wheel zooms at the pointer, and scrolls sideways with Shift', () => {
  const { model, last, events, tab } = viewed({ x: 10, y: 20, zoom: 2 });
  model.wheel(-5, false, 110, 70);
  assert.deepEqual(rounded(last()), { x: 0, y: 15, zoom: 2.2 });
  model.wheel(5, false, 110, 70);
  assert.deepEqual(rounded(last()), { x: 10, y: 20, zoom: 2 });
  model.wheel(7, true, 100, 100);
  assert.deepEqual(rounded(last()), { x: 3, y: 20, zoom: 2 });
  assert.deepEqual([events.length, rounded(tab.boardView())], [3, { x: 3, y: 20, zoom: 2 }]);
});

test('a kept view without y stays without y after a scroll with Shift', () => {
  const { model, last } = viewed({ x: 10, zoom: 2 } as View);
  model.wheel(7, true, 100, 100);
  assert.deepEqual(last(), { x: 3, zoom: 2 });
});

test('the arrows move the view, + = and - zoom it, 0 fits it, any other key does nothing', () => {
  const { model, last, events, tab } = viewed({ x: 10, y: 20, zoom: 2 });
  model.pressKey('ArrowLeft', CANVAS, CANVAS);
  model.pressKey('ArrowUp', CANVAS, CANVAS);
  assert.deepEqual(last(), { x: 50, y: 60, zoom: 2 });
  assert.deepEqual([events.length, tab.boardView()], [2, { x: 50, y: 60, zoom: 2 }]);
  events.length = 0;
  model.pressKey('a', CANVAS, CANVAS);
  assert.deepEqual(events, []);
  model.pressKey('+', CANVAS, CANVAS);
  assert.deepEqual(last(), { x: 40, y: 62, zoom: 2.4 });
  model.pressKey('-', CANVAS, CANVAS);
  assert.deepEqual(last(), { x: 50, y: 60, zoom: 2 });
  model.pressKey('=', CANVAS, CANVAS);
  assert.deepEqual(last(), { x: 40, y: 62, zoom: 2.4 });
  model.pressKey('0', { width: 1032, height: 800 }, { width: 2000, height: 1000 });
  assert.deepEqual([events.length, last(), tab.boardView()], [4, { x: 16, y: 16, zoom: 0.5 }, { x: 16, y: 16, zoom: 0.5 }]);
});

test('the zoom stays between 10 % and 400 %', () => {
  const top = viewed({ x: 100, y: 50, zoom: 4 });
  top.model.pressKey('+', CANVAS, CANVAS);
  assert.deepEqual(top.last(), { x: 100, y: 50, zoom: 4 });
  const bottom = viewed({ x: 100, y: 50, zoom: 0.1 });
  bottom.model.pressKey('-', CANVAS, CANVAS);
  assert.deepEqual(bottom.last(), { x: 100, y: 50, zoom: 0.1 });
  bottom.model.zoomButton(0, { width: 1032, height: 532 }, { width: 20000, height: 1000 });
  assert.deepEqual(bottom.last(), { x: 16, y: 16, zoom: 0.1 });
});

test('a drag starts 5 px away from where it was pressed, moves the view, and its click is not one', () => {
  const { model, events, last } = viewed({ x: 10, y: 20, zoom: 2 });
  model.dragTo(500, 500);
  model.startDrag(100, 200, 7);
  model.dragTo(103, 203);
  assert.deepEqual([events, model.takeDragClick()], [[], false]);
  model.dragTo(103, 204);
  assert.deepEqual(events.map((event) => event.slice(0, 2)), [['dragging', 7], ['view', { x: 13, y: 24, zoom: 2 }]]);
  events.length = 0;
  model.dragTo(100, 201);
  assert.deepEqual(events.map((event) => event.slice(0, 2)), [['view', { x: 10, y: 21, zoom: 2 }]]);
  events.length = 0;
  model.endDrag();
  model.dragTo(300, 300);
  assert.deepEqual(events, [['dragging', null]]);
  assert.deepEqual([model.takeDragClick(), model.takeDragClick()], [true, false]);
  model.startDrag(100, 200, 8);
  model.dragTo(200, 200);
  model.startDrag(100, 200, 9);
  assert.equal(model.takeDragClick(), false);
  assert.deepEqual(last(), { x: 110, y: 21, zoom: 2 });
});

test('a card moved to another space is noted for the next drawing, then the screen is read again', async () => {
  const { model, repository, asked, answer, events, notifier } = board();
  answer.space = 'client';
  repository.moved = { texts: 3, kept: [] };
  await model.moveToSpace('pages', 'home', '');
  assert.deepEqual(asked, [['home', '']]);
  assert.deepEqual(repository.writes, [['moveEntry', { kind: 'pages', id: 'home', from: '', to: 'client' }]]);
  assert.deepEqual(events, [['moved', 'spaces.moved client 3']]);
  assert.deepEqual(notifier.notices, []);
});

test('a move not confirmed, or to the space it is in, writes nothing', async () => {
  const { model, repository, answer, events } = board();
  await model.moveToSpace('pages', 'home', '');
  answer.space = 'client';
  await model.moveToSpace('pages', 'home', 'client');
  assert.deepEqual([repository.writes, events], [[], []]);
});

test('a refused move is said; a server that cannot be reached or an answer that cannot be read reaches the caller', async () => {
  const { model, repository, answer, events, notifier, tab } = board();
  answer.space = 'client';
  repository.server = 'refusing';
  await model.moveToSpace('pages', 'home', '');
  assert.deepEqual(notifier.notices, [{ key: 'spaces.failed', params: { error: 'No.' }, tone: 'danger' }]);
  repository.server = 'down';
  await assert.rejects(model.moveToSpace('pages', 'home', ''), { message: 'fetch failed' });
  repository.server = 'unreadable';
  await assert.rejects(model.moveToSpace('pages', 'home', ''), new SyntaxError('Unexpected token'));
  assert.deepEqual([notifier.notices.length, events, tab.spaceNote()], [1, [], null]);
});

test('a card moves to the shared space too, from the space it is in', async () => {
  const { model, repository, asked, answer, events } = board();
  repository.entries.set('pages/orders', 'client');
  answer.space = '';
  repository.moved = { texts: 2, kept: ['title'] };
  await model.moveToSpace('pages', 'orders', 'client');
  assert.deepEqual(asked, [['orders', 'client']]);
  assert.deepEqual(repository.writes, [['moveEntry', { kind: 'pages', id: 'orders', from: 'client', to: '' }]]);
  assert.deepEqual(events, [['moved', 'spaces.kept  1']]);
});
