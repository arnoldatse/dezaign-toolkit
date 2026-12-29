// The floating toolbar: its ViewModel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ListCommentsUseCase } from '../../dist/toolkit/lib/app/comments/use-cases.js';
import type { ModeTools } from '../../dist/toolkit/lib/app/toolbar/ports.js';
import { ToolbarViewModel } from '../../dist/toolkit/lib/app/toolbar/view-model.js';
import type { ToolbarContext } from '../../dist/toolkit/lib/app/toolbar/view-model.js';
import type { Mode } from '../../dist/toolkit/lib/core/toolbar-mode.js';
import { DRAFT } from './helpers/comment-repository-contract.mts';
import { FakeCommentRepository, FakePreferences, FakeTabMemory } from './helpers/front-fakes.mts';

function toolbar(context: Partial<ToolbarContext> = {}) {
  const preferences = new FakePreferences();
  const tab = new FakeTabMemory();
  const comments = new FakeCommentRepository();
  const log: unknown[] = [];
  // the tools load when the test releases them
  const waiting: (() => void)[] = [];
  let held = false;
  const tools: ModeTools = {
    load(mode: Mode) {
      if (mode === 'preview') return null;
      const on = (value: boolean) => log.push([mode, value]);
      return held ? new Promise<typeof on>((done) => waiting.push(() => done(on))) : Promise.resolve(on);
    },
  };
  const model = new ToolbarViewModel({ path: '/pages/home/', topWindow: true, embedded: false, collapsedAsked: false, ...context },
    { preferences, tab, comments: new ListCommentsUseCase(comments), tools });
  model.chosen.on(() => log.push(['chosen', model.mode, tab.mode()]));
  model.changed.on(({ share }) => log.push(['changed', model.mode, share]));
  model.collapsedChanged.on(() => log.push(['collapsed', model.collapsed]));
  return { model, tools, preferences, tab, comments, log, waiting, hold: () => (held = true), release: () => waiting.splice(0).forEach((go) => go()) };
}

const HREF = 'http://localhost/pages/home/?lang=en&edit=1&measure=1&comment-mode=1';

test('a mode stops the one before, then is said, kept for the tab, started and drawn', async () => {
  const { model, log, tab } = toolbar();
  await model.setMode('edit');
  await model.setMode('measure', { share: false });
  await model.setMode('preview');
  assert.deepEqual(log, [
    ['chosen', 'edit', null], ['edit', true], ['changed', 'edit', true],
    ['edit', false], ['chosen', 'measure', 'edit'], ['measure', true], ['changed', 'measure', false],
    ['measure', false], ['chosen', 'preview', 'measure'], ['changed', 'preview', true],
  ]);
  assert.equal(tab.mode(), 'preview');
});

test('the mode already on, or a name that is no mode, does nothing', async () => {
  const { model, log } = toolbar();
  await model.setMode('preview');
  await model.setMode('draw');
  assert.deepEqual([log, model.mode], [[], 'preview']);
});

test('in a frame the tab does not keep the mode', async () => {
  const { model, tab } = toolbar({ topWindow: false });
  await model.setMode('edit');
  assert.deepEqual([model.mode, tab.mode()], ['edit', null]);
});

test('today: two changes asked at once are not put in a row (DT-163)', async () => {
  const { model, log, hold, release } = toolbar();
  await model.setMode('edit');
  log.length = 0;
  hold();
  const first = model.setMode('measure');
  const second = model.setMode('comment');
  // both stop the mode before them: edit twice
  release();
  await new Promise(setImmediate);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(log.filter((entry) => (entry as unknown[])[0] === 'edit'), [['edit', false], ['edit', false]]);
  assert.equal(model.mode, 'comment');
});

test('the start takes the mode of the address, else the one of the tab', async () => {
  const asked = toolbar();
  asked.tab.setMode('measure');
  await asked.model.start(new URLSearchParams('?mode=comment'));
  assert.equal(asked.model.mode, 'comment');
  const kept = toolbar();
  kept.tab.setMode('measure');
  await kept.model.start(new URLSearchParams(''));
  assert.equal(kept.model.mode, 'measure');
});

test('the address says the mode, without the older names; a dialog over a page leaves it', async () => {
  const { model } = toolbar();
  assert.equal(model.addressOf(`${HREF}&mode=edit`), 'http://localhost/pages/home/?lang=en');
  await model.setMode('edit');
  assert.equal(model.addressOf(HREF), 'http://localhost/pages/home/?lang=en&mode=edit');
  assert.equal(toolbar({ embedded: true }).model.addressOf(HREF), null);
});

test('a key acts for the mode shown, and not at all when the shortcuts are off', async () => {
  const { model, preferences } = toolbar();
  assert.equal(model.actionOf('Escape'), null);
  await model.setMode('edit');
  assert.deepEqual(model.actionOf('Escape'), { kind: 'mode', mode: 'preview' });
  preferences.setToolbarKeys(false);
  assert.equal(model.actionOf('m'), null);
});

test('the open comments of the page are counted, none when the server is out of reach', async () => {
  const { model, comments } = toolbar();
  await comments.add(DRAFT);
  await comments.add(DRAFT);
  await comments.add({ ...DRAFT, page: '/pages/other/' });
  await comments.setStatus('C-002', 'done', '');
  assert.equal(await model.openComments(), 1);
  comments.server = 'down';
  assert.equal(await model.openComments(), 0);
  comments.server = 'unreadable';
  await assert.rejects(model.openComments(), SyntaxError);
});

test('the position, and the collapsed toolbar: asked or kept, changed for this page only', () => {
  const { model, preferences, log } = toolbar();
  assert.equal(model.atTop(), false);
  preferences.setToolbarPosition('top');
  assert.equal(model.atTop(), true);
  assert.equal(model.collapsed, false);
  model.toggleCollapsed();
  // read after one change: the preference stays
  assert.equal(preferences.toolbarCollapsed(), false);
  model.toggleCollapsed();
  assert.deepEqual(log, [['collapsed', true], ['collapsed', false]]);
});

test('a toolbar collapsed by the address or the preference opens, the preference left as it is', () => {
  const asked = toolbar({ collapsedAsked: true });
  assert.equal(asked.model.collapsed, true);
  asked.model.toggleCollapsed();
  assert.deepEqual([asked.model.collapsed, asked.log], [false, [['collapsed', false]]]);
  const kept = toolbar();
  kept.preferences.setToolbarCollapsed(true);
  assert.equal(kept.model.collapsed, true);
  kept.model.toggleCollapsed();
  assert.deepEqual([kept.model.collapsed, kept.log, kept.preferences.toolbarCollapsed()], [false, [['collapsed', false]], true]);
});

test('the intro card shows on an open toolbar, out of a frame, until it is dismissed', () => {
  const { model, preferences } = toolbar();
  assert.equal(model.showsIntro(), true);
  model.dismissIntro();
  assert.deepEqual([model.showsIntro(), preferences.toolbarIntroSeen()], [false, true]);
  assert.equal(toolbar({ topWindow: false }).model.showsIntro(), false);
  assert.equal(toolbar({ collapsedAsked: true }).model.showsIntro(), false);
});

test('the menu keeps what was chosen and gives the address to load', () => {
  const { model, preferences } = toolbar();
  const href = 'http://localhost/pages/home/?lang=en&theme=dark';
  assert.equal(model.chooseState(href, 'empty'), `${href}&state=empty`);
  assert.equal(model.chooseDesignLanguage(href, 'fr'), 'http://localhost/pages/home/?lang=fr&theme=dark');
  assert.equal(model.chooseTheme(href, 'light'), 'http://localhost/pages/home/?lang=en');
  assert.equal(model.chooseToolkitLanguage(href, 'es'), href);
  assert.deepEqual([preferences.designLanguage(), preferences.previewTheme(), preferences.toolkitLanguage()], ['fr', 'light', 'es']);
});

test('a kept place is taken back when its two numbers are numbers', () => {
  const none = toolbar();
  assert.deepEqual([none.model.restorePlace(), none.model.wantedPlace], [false, null]);
  for (const place of [{ x: Number.NaN, y: 4 }, { x: 3, y: Number.POSITIVE_INFINITY }]) {
    const wrong = toolbar();
    wrong.preferences.setToolbarPlace(place);
    assert.deepEqual([wrong.model.restorePlace(), wrong.model.wantedPlace], [false, null]);
  }
  const kept = toolbar();
  kept.preferences.setToolbarPlace({ x: 3, y: 4 });
  assert.deepEqual([kept.model.restorePlace(), kept.model.wantedPlace], [true, { x: 3, y: 4 }]);
  const unreadable = toolbar();
  unreadable.preferences.unreadable = true;
  assert.throws(() => unreadable.model.restorePlace(), SyntaxError);
});

test('a place is saved and forgotten', () => {
  const { model, preferences } = toolbar();
  model.keepPlace({ left: 592, top: 8 });
  assert.deepEqual([model.wantedPlace, preferences.toolbarPlace()], [{ x: 592, y: 8 }, { x: 592, y: 8 }]);
  model.resetPlace();
  assert.deepEqual([model.wantedPlace, preferences.toolbarPlace()], [null, null]);
});

test('a drag moves once it went far enough, with the same pointer, and eats the click that follows', () => {
  const { model } = toolbar();
  const start = () => model.startDrag({ pointer: 1, x: 100, y: 200, left: 90, top: 180 });
  assert.equal(model.dragTo(1, 500, 500), null);
  assert.equal(model.endDrag(1), null);
  start();
  assert.equal(model.dragTo(2, 500, 500), null);
  assert.equal(model.dragTo(1, 103, 200), null);
  assert.deepEqual(model.dragTo(1, 104, 200), { x: 94, y: 180, started: true });
  assert.deepEqual(model.dragTo(1, 101, 201), { x: 91, y: 181, started: false });
  assert.equal(model.endDrag(2), null);
  assert.deepEqual(model.endDrag(1), { moved: true });
  assert.deepEqual([model.takeDragClick(), model.takeDragClick()], [true, false]);
  start();
  assert.deepEqual(model.endDrag(1), { moved: false });
  assert.equal(model.takeDragClick(), false);
  start();
  model.dragTo(1, 200, 200);
  model.endDrag(1);
  model.forgetDrag();
  assert.equal(model.takeDragClick(), false);
  start();
  model.dragTo(1, 200, 200);
  model.endDrag(1);
  start();
  assert.equal(model.takeDragClick(), false);
});

test('the distance of a drag counts both ways at once', () => {
  const { model } = toolbar();
  const from = () => model.startDrag({ pointer: 1, x: 100, y: 200, left: 90, top: 180 });
  from();
  assert.equal(model.dragTo(1, 100, 203), null);
  assert.deepEqual(model.dragTo(1, 100, 204), { x: 90, y: 184, started: true });
  from();
  // neither 3 across nor 3 down is far enough alone
  assert.deepEqual(model.dragTo(1, 103, 203), { x: 93, y: 183, started: true });
});

test('today: a tool that cannot be loaded leaves its mode chosen, not drawn, and asking it again does nothing', async () => {
  const { model, tools, log, tab } = toolbar();
  tools.load = (mode) => (mode === 'preview' ? null : Promise.reject(new TypeError('not loaded')));
  await assert.rejects(model.setMode('edit'), TypeError);
  await model.setMode('edit');
  assert.deepEqual([log, model.mode, tab.mode()], [[['chosen', 'edit', null]], 'edit', 'edit']);
});

test('the page is named by its page or component, a spec by its key, anything else by its path', () => {
  const config: Parameters<ToolbarViewModel['describePage']>[0] = { pages: [{ id: 'home', title: 'Home', status: 'draft', validatedOn: null }, { id: 'bare', status: 'draft', validatedOn: null }], components: [{ id: 'button', title: 'Button', status: 'draft', validatedOn: null }] };
  const of = (path: string) => toolbar({ path }).model.describePage(config);
  assert.deepEqual(of('/pages/home/'), { kind: 'page', name: 'Home', nameKey: null });
  assert.deepEqual(of('/pages/bare/'), { kind: 'page', name: undefined, nameKey: null });
  assert.deepEqual(of('/components/button/demo.html'), { kind: 'component', name: 'button', nameKey: null });
  assert.deepEqual(of('/client/spec/'), { kind: 'page', name: undefined, nameKey: 'board.spec-card' });
  assert.deepEqual(of('/pages/nope/'), { kind: 'page', name: '/pages/nope/', nameKey: null });
});
