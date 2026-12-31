// The ViewModel of the wireframe editor, with what it shares with the diagrams (the list, the save, Undo, the zoom).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RefusedError, UnreachableError } from '../../dist/toolkit/lib/app/shared/errors.js';
import { WireframesViewModel } from '../../dist/toolkit/lib/app/wireframes/view-model.js';
import type { NewWireframe, WireframeRow } from '../../dist/toolkit/lib/app/wireframes/ports.js';
import type { Wireframe, WireframeElement } from '../../dist/toolkit/lib/core/wireframe.js';
import { canvasWorld } from './helpers/canvas-world.mts';
import { FakePreferences } from './helpers/front-fakes.mts';

const element = (id: string, more: Partial<WireframeElement> = {}): WireframeElement => ({ id, type: 'box', x: 80, y: 80, w: 160, h: 80, text: '', note: '', ...more });
const drawing = (id = 'login', elements = [element('e1')]): Wireframe => ({ id, title: 'Login', page: null, width: 800, height: 600, note: '', elements, updated: '2026-12-01' });
const ids = (model: WireframesViewModel) => model.drawing!.elements.map((item) => item.id);
const boxOf = (model: WireframesViewModel, id = 'e1') => {
  const { x, y, w, h } = model.drawing!.elements.find((item) => item.id === id)!;
  return { x, y, w, h };
};

const rowOf = ({ id, title, page, width, height, updated }: Wireframe): WireframeRow => ({ id, title, page, width, height, elements: 0, notes: 0, updated });
const world = () => canvasWorld<Wireframe, NewWireframe, WireframeRow>(rowOf);

async function screen({ elements = [element('e1')], platform = undefined as 'mobile' | undefined, open = true, preferences = new FakePreferences(), updated = '2026-12-01', folder = '' } = {}) {
  const here = world();
  here.repository.add({ ...drawing('login', elements), updated });
  if (folder) await here.folders.create('wireframes', '', folder);
  const model = new WireframesViewModel({ ...here.dependencies, config: { ...(platform ? { platform } : {}), pages: [{ id: 'sign-up', status: 'draft' }] }, preferences });
  await model.load();
  if (open) await model.open('login');
  const parts: (readonly string[])[] = [];
  let drawn = 0;
  model.redraw.on((asked) => void parts.push([...asked]));
  model.drawn.on(() => void (drawn += 1));
  here.log.length = 0;
  return { ...here, model, preferences, parts, drawnTimes: () => drawn };
}

// how many times Undo can go back, taking each step
function undoSteps(model: WireframesViewModel) {
  let steps = 0;
  for (; model.canUndo; steps += 1) model.undo();
  return steps;
}

const ALL = ['side', 'bar', 'canvas', 'inspector'];
const CHANGED = ['canvas', 'inspector', 'bar'];
const at = (x: number, y: number) => ({ x, y });
const press = (x: number, y: number, more: { corner?: 'nw' | 'se'; id?: string } = {}) => ({ point: at(x, y), corner: more.corner ?? null, id: more.id ?? null });

/** Selects e1 by a press with no move. */
function select(model: WireframesViewModel, id = 'e1') {
  model.start(press(100, 100, { id }));
  model.end();
}

test('the screen reads the list, then its folders, then opens: nothing selected, the address names the drawing', async () => {
  const here = world();
  here.repository.add(drawing());
  await here.folders.create('wireframes', '', 'mobile');
  const model = new WireframesViewModel({ ...here.dependencies, config: { pages: [] }, preferences: new FakePreferences() });
  await model.load();
  assert.deepEqual([model.rows.map((row) => row.id), model.folders, here.log], [['login'], ['mobile'], [['list at start']]]);
  const seen: unknown[] = [];
  model.redraw.on((parts) => void seen.push([parts, model.drawing?.id, model.selection, model.dirty]));
  assert.equal(await model.open('login'), true);
  assert.deepEqual(seen, [[ALL, 'login', null, false]]);
  assert.deepEqual(here.log.slice(1), [['read', 'login'], ['address', 'login']]);
});

test('another drawing opens with nothing selected, and "Fit" on again', async () => {
  const { model, repository } = await screen();
  repository.add(drawing('other'));
  select(model);
  model.zoomBy(1, { width: 800, height: 600 });
  assert.equal(model.selection, 'e1');
  await model.open('other');
  assert.deepEqual([model.selection, model.fitTo(() => ({ width: 464, height: 2000 }))], [null, 0.5]);
});

test('no drawing: none is read and none is named', async () => {
  const { model, log } = await screen();
  assert.equal(await model.open(null), true);
  assert.deepEqual([model.drawing, model.dirty, log], [null, false, [['address', null]]]);
});

test('a drawing with changes is left only when the person says so', async () => {
  const { model, questions, log } = await screen();
  model.setDrawing('title', 'Other');
  questions.leave = false;
  assert.equal(await model.open(null), false);
  assert.deepEqual([model.drawing?.title, log], ['Other', [['confirm leave']]]);
  questions.leave = true;
  assert.equal(await model.open('login'), true);
  assert.deepEqual([model.drawing?.title, model.dirty, model.canUndo, model.unsaved], ['Login', false, false, false]);
});

test('a drawing with no date is dated by a change and by a field left; a date is kept', async () => {
  for (const act of [(model: WireframesViewModel) => model.setDrawing('note', 'x'), (model: WireframesViewModel) => model.settle()]) {
    const { model, today } = await screen({ updated: '' });
    today.date = '2031-05-04';
    act(model);
    assert.equal(model.drawing?.updated, '2031-05-04');
  }
  const { model, today } = await screen();
  today.date = '2031-05-04';
  model.setDrawing('note', 'x');
  assert.equal(model.drawing?.updated, '2026-12-01');
});

test('a change can be taken back and made again, and marks the drawing unsaved', async () => {
  const { model, parts } = await screen();
  model.change((each) => void (each.note = 'Hello'));
  assert.deepEqual([model.drawing?.note, model.dirty, model.unsaved, model.canUndo, parts.at(-1)], ['Hello', true, true, true, CHANGED]);
  model.undo();
  assert.deepEqual([model.drawing?.note, model.dirty, model.canRedo, parts.at(-1)], ['', false, true, ALL]);
  model.redo();
  assert.deepEqual([model.drawing?.note, model.canRedo], ['Hello', false]);
});

test('Undo with nothing to take back draws nothing', async () => {
  const { model, parts } = await screen();
  model.undo();
  model.redo();
  assert.deepEqual(parts, []);
});

test('Undo empties a selection it takes away', async () => {
  const { model } = await screen();
  select(model);
  model.duplicate();
  assert.equal(model.selection, 'e2');
  model.undo();
  assert.equal(model.selection, null);
});

test('today: a change that takes the selected element away keeps it selected', async () => {
  const { model } = await screen();
  select(model);
  model.change((each) => void (each.elements = []));
  assert.equal(model.selection, 'e1');
});

test('a save writes, reads the list, then says the files', async () => {
  const { model, repository, log, notifier } = await screen();
  repository.add(drawing('other'));
  model.setDrawing('note', 'x');
  // the server writes a drawing with no title under its id
  model.drawing!.title = '';
  const seen: unknown[] = [];
  model.written.on(() => void seen.push([model.drawing?.title, model.rows.map((row) => [row.id, row.title]), model.dirty, notifier.notices.length]));
  await model.save();
  assert.deepEqual(seen, [['login', [['login', 'login'], ['other', 'Login']], false, 0]]);
  assert.deepEqual(log, [['save', 'login'], ['list']]);
  assert.deepEqual(notifier.notices, [{ key: 'wireframes.saved', params: { files: 'wireframes/login.json, wireframes/login.svg' } }]);
});

test('a refused save says why and keeps the drawing unsaved; an unreachable one says nothing', async () => {
  const { model, repository, notifier } = await screen();
  model.setDrawing('title', 'Other');
  repository.server = 'refusing';
  await model.save();
  assert.deepEqual([notifier.notices, model.dirty], [[{ key: 'wireframes.not-saved', params: { error: 'No.' }, tone: 'danger' }], true]);
  repository.server = 'down';
  await assert.rejects(model.save(), UnreachableError);
  assert.equal(notifier.notices.length, 1);
});

test('a save with no drawing asks nothing', async () => {
  const { model, log } = await screen({ open: false });
  await model.save();
  assert.deepEqual(log, []);
});

test('today: what is changed while a save is on its way is lost', async () => {
  const { model, repository } = await screen();
  repository.duringSave = () => void (model.drawing!.note = 'late');
  await model.save();
  assert.deepEqual([model.drawing?.note, model.dirty], ['', false]);
});

test('a new drawing takes a free id, the size of the platform and the page of its name; the open one is dropped', async () => {
  const { model, questions, log } = await screen({ folder: 'web' });
  model.setDrawing('title', 'Unsaved');
  questions.name = { title: 'Sign up', folder: 'web', slug: 'sign-up' };
  await model.create();
  assert.deepEqual(log, [
    ['ask new', ['web'], ''],
    ['create', { id: 'web/sign-up', title: 'Sign up', page: 'sign-up', width: 1440, height: 900, note: '', elements: [] }],
    ['list'],
    ['read', 'web/sign-up'],
    ['address', 'web/sign-up'],
  ]);
  assert.deepEqual(model.rows.map((row) => row.id), ['login', 'web/sign-up']);
});

test('today: the open drawing is dropped as soon as the new one is made, before it is read', async () => {
  const { model, repository, questions } = await screen();
  model.setDrawing('note', 'unsaved');
  questions.name = { title: 'A', folder: '', slug: 'a' };
  repository.read = async () => {
    throw new UnreachableError('fetch failed');
  };
  await assert.rejects(model.create(), UnreachableError);
  assert.deepEqual([model.drawing, model.dirty], [null, false]);
});

test('a mobile design makes a phone screen, in the folder asked; a taken id gets a number', async () => {
  const { model, questions, log } = await screen({ platform: 'mobile' });
  questions.name = { title: 'Login', folder: '', slug: 'login' };
  await model.create('mobile');
  assert.deepEqual(log[0], ['ask new', [], 'mobile']);
  assert.deepEqual(log[1], ['create', { id: 'login-2', title: 'Login', page: null, width: 375, height: 812, note: '', elements: [] }]);
});

test('the folder offered is the one of the open drawing; a cancelled or refused creation changes nothing', async () => {
  const { model, repository, questions, log, notifier } = await screen();
  repository.add(drawing('web/home'));
  await model.open('web/home');
  log.length = 0;
  await model.create();
  assert.deepEqual(log, [['ask new', [], 'web']]);
  questions.name = { title: 'A', folder: 'web', slug: 'a' };
  repository.server = 'refusing';
  await model.create();
  assert.deepEqual([model.drawing?.id, notifier.notices.at(-1)?.key, log.at(-1)?.[0]], ['web/home', 'wireframes.not-saved', 'create']);
});

test('a move saves first, moves, opens the new id and says where', async () => {
  const { model, log, notifier } = await screen();
  model.setDrawing('note', 'x');
  await model.move(' Web / Login ');
  assert.deepEqual(model.rows.map((row) => row.id), ['web/login']);
  assert.deepEqual(log, [['save', 'login'], ['list'], ['move', 'login', 'web/login'], ['list'], ['read', 'web/login'], ['address', 'web/login']]);
  assert.deepEqual(notifier.notices.at(-1), { key: 'docs.moved', params: { path: 'ui/wireframes/web/login' }, tone: 'info' });
});

test('a move to the same place, to no id, or refused, opens nothing', async () => {
  const { model, repository, log, notifier } = await screen();
  await model.move('login');
  await model.move('///');
  assert.deepEqual(log, []);
  repository.server = 'refusing';
  await model.move('other');
  assert.deepEqual([model.drawing?.id, log, notifier.notices.at(-1)?.key], ['login', [['move', 'login', 'other']], 'wireframes.not-saved']);
});

test('today: a move goes on after a refused save, and what was not saved is lost without asking', async () => {
  const { model, repository, log, notifier } = await screen();
  model.setDrawing('note', 'unsaved');
  repository.save = async () => {
    throw new RefusedError('No.');
  };
  await model.move('other');
  assert.deepEqual(log, [['move', 'login', 'other'], ['list'], ['read', 'other'], ['address', 'other']]);
  assert.deepEqual([model.drawing?.note, model.dirty], ['', false]);
  assert.deepEqual(notifier.notices.map((notice) => notice.key), ['wireframes.not-saved', 'docs.moved']);
});

test('the drawing removed is the one the question named, even when another one opened meanwhile', async () => {
  const { model, repository, questions, log } = await screen();
  repository.add(drawing('other'));
  questions.duringConfirmDelete = () => model.open('other');
  await model.remove();
  assert.deepEqual(log.slice(0, 4), [['confirm delete', 'login'], ['read', 'other'], ['address', 'other'], ['remove', 'login']]);
  assert.deepEqual([...repository.drawings.keys()], ['other']);
});

test('a delete asks, then opens the first drawing left, its changes dropped without asking', async () => {
  const { model, repository, questions, log, notifier } = await screen();
  repository.add(drawing('other'));
  model.setDrawing('note', 'x');
  questions.remove = false;
  await model.remove();
  assert.deepEqual(log, [['confirm delete', 'login']]);
  questions.remove = true;
  log.length = 0;
  await model.remove();
  assert.deepEqual(log, [['confirm delete', 'login'], ['remove', 'login'], ['list'], ['read', 'other'], ['address', 'other']]);
  assert.deepEqual([model.rows.map((row) => row.id), notifier.notices], [['other'], [{ key: 'wireframes.deleted', tone: 'info' }]]);
});

test('today: a refused delete is announced as done', async () => {
  const { model, repository, notifier } = await screen();
  repository.server = 'refusing';
  await model.remove();
  assert.equal(notifier.notices.at(-1)?.key, 'wireframes.deleted');
});

test('before a move of the folders, only the open drawing with changes is saved', async () => {
  const { model, log } = await screen();
  await model.beforeMove('login');
  model.setDrawing('note', 'x');
  await model.beforeMove('other');
  assert.deepEqual(log, []);
  await model.beforeMove('login');
  assert.deepEqual(log, [['save', 'login'], ['list']]);
});

test('a change of the folders reads the lists again and follows the open drawing', async () => {
  const { model, repository, folders, log, parts } = await screen();
  await folders.create('wireframes', '', 'web');
  await model.foldersChanged({});
  assert.deepEqual([log, parts, model.folders], [[['list']], [['side']], ['web']]);
  log.length = 0;
  repository.add(drawing('web/login'));
  model.setDrawing('note', 'x');
  await model.foldersChanged({ from: 'login', to: 'web/login' });
  assert.deepEqual(model.rows.map((row) => row.id), ['login', 'web/login']);
  assert.deepEqual(log, [['list'], ['read', 'web/login'], ['address', 'web/login']]);
});

test('folders made elsewhere draw the list again, once', async () => {
  const { model, folders, parts } = await screen();
  await model.refreshFolders();
  await folders.create('wireframes', '', 'web');
  await model.refreshFolders();
  await model.refreshFolders();
  assert.deepEqual(parts, [['side']]);
});

test('"Fit" goes no further than 1.5, holds 0.1 and follows the area until a zoom is chosen', async () => {
  const { model, parts } = await screen();
  assert.equal(model.fitTo(() => ({ width: 5000, height: 5000 })), 1.5);
  assert.equal(model.fitTo(() => ({ width: 464, height: 2000 })), 0.5);
  assert.equal(model.fitTo(() => ({ width: 2000, height: 364 })), 0.5);
  assert.equal(model.fitTo(() => ({ width: 10, height: 10 })), 0.1);
  model.fitTo(() => ({ width: 864, height: 664 }));
  model.areaChanged();
  assert.deepEqual(parts, [['canvas', 'bar']]);
  parts.length = 0;
  model.zoomBy(1, { width: 864, height: 664 });
  assert.equal(model.zoom, 1.25);
  model.zoomBy(-1, { width: 864, height: 664 });
  assert.equal(model.zoom, 1);
  assert.equal(model.fitTo(() => ({ width: 464, height: 2000 })), 1);
  parts.length = 0;
  model.areaChanged();
  assert.deepEqual(parts, []);
  model.zoomBy(0, { width: 464, height: 2000 });
  assert.deepEqual([model.zoom, parts], [0.5, [['bar', 'canvas']]]);
});

test('the zoom buttons hold the limits 4 and 0.1', async () => {
  const { model } = await screen();
  for (let n = 0; n < 20; n += 1) model.zoomBy(1, { width: 800, height: 600 });
  assert.equal(model.zoom, 4);
  for (let n = 0; n < 30; n += 1) model.zoomBy(-1, { width: 800, height: 600 });
  assert.equal(model.zoom, 0.1);
});

test('with no drawing open: the zoom stays, nothing is drawn or typed, a new one is asked at the root', async () => {
  const { model, questions, parts, log } = await screen({ open: false });
  assert.equal(model.fitTo(() => ({ width: 5000, height: 5000 })), 1);
  model.areaChanged();
  model.type('drawing', 'title', 'x', true);
  assert.deepEqual([parts, model.canUndo], [[], false]);
  questions.name = { title: 'A', folder: '', slug: 'a' };
  await model.create();
  assert.deepEqual(log[0], ['ask new', [], '']);
  assert.equal(model.drawing?.id, 'a');
});

test('a tool is picked; Escape goes back to Select with nothing selected', async () => {
  const { model, parts } = await screen();
  select(model);
  parts.length = 0;
  model.pickTool('box');
  model.escape();
  assert.deepEqual([model.tool, model.selection, parts], ['select', null, [['bar', 'canvas'], ALL]]);
});

test('a text typed is one step of Undo, a gesture, and draws the canvas, the bar and the list', async () => {
  const { model, parts } = await screen();
  select(model);
  parts.length = 0;
  model.type('selection', 'text', 'a', true);
  model.type('selection', 'text', 'ab', false);
  assert.deepEqual([model.current()?.text, parts], ['ab', [['canvas', 'bar', 'side'], ['canvas', 'bar', 'side']]]);
  model.undo();
  assert.deepEqual([model.current()?.text, model.canUndo], ['', false]);
});

test('a typed page is trimmed, a blank one is none; nothing is typed with no selection', async () => {
  const { model } = await screen();
  model.type('selection', 'text', 'a', true);
  assert.equal(model.canUndo, false);
  model.type('drawing', 'page', ' home ', true);
  assert.equal(model.drawing?.page, 'home');
  model.type('drawing', 'page', '  ', false);
  assert.equal(model.drawing?.page, null);
});

test('leaving a typed field cleans the drawing and draws the list, the bar and the canvas', async () => {
  const { model, parts } = await screen();
  model.type('drawing', 'title', 'x'.repeat(130), true);
  parts.length = 0;
  model.settle();
  assert.deepEqual([model.drawing?.title.length, parts], [120, [['side', 'bar', 'canvas']]]);
});

test('the fields of the element and of the screen are set and held on the board', async () => {
  const { model } = await screen();
  select(model);
  model.setType('button');
  model.setSelected('x', 9000);
  assert.deepEqual([model.drawing?.elements[0]?.type, boxOf(model).x], ['button', 640]);
  model.setSize('phone');
  assert.deepEqual([model.drawing?.width, model.drawing?.height], [375, 812]);
  model.setSize('custom');
  assert.equal(model.drawing?.width, 375);
  model.setDrawing('width', 1000);
  assert.equal(model.drawing?.width, 1000);
});

test('the order, the copy 16 further, the delete', async () => {
  const { model, parts } = await screen({ elements: [element('e1'), element('e2'), element('e3')] });
  select(model, 'e2');
  model.reorder('front');
  assert.deepEqual(ids(model), ['e1', 'e3', 'e2']);
  model.reorder('back');
  assert.deepEqual(ids(model), ['e2', 'e1', 'e3']);
  parts.length = 0;
  model.duplicate();
  assert.deepEqual([model.selection, boxOf(model, 'e4'), parts], ['e4', { x: 96, y: 96, w: 160, h: 80 }, [CHANGED, ['canvas', 'inspector']]]);
  model.deleteSelected();
  assert.deepEqual([model.selection, ids(model)], [null, ['e2', 'e1', 'e3']]);
});

test('with no selection the arrows, the delete and the copy do nothing, and Ctrl D is the browser\'s', async () => {
  const { model, parts } = await screen();
  assert.deepEqual([model.takesDuplicateKey(), model.takesArrowKey()], [false, false]);
  model.nudge([1, 0], false);
  model.deleteSelected();
  model.duplicate();
  model.reorder('front');
  assert.deepEqual([parts, model.canUndo], [[], false]);
  select(model);
  assert.deepEqual([model.takesDuplicateKey(), model.takesArrowKey()], [true, true]);
});

test('a field set with no selection draws nothing, adds no step and keeps Redo', async () => {
  const { model, parts } = await screen();
  model.setDrawing('note', 'x');
  model.undo();
  parts.length = 0;
  model.setSelected('text', 'a');
  assert.deepEqual([parts, model.canUndo, model.canRedo], [[], false, true]);
});

test('an arrow moves by 1, or by a grid step', async () => {
  const { model } = await screen();
  select(model);
  model.nudge([1, 0], false);
  model.nudge([0, -1], true);
  assert.deepEqual(boxOf(model), { x: 81, y: 72, w: 160, h: 80 });
});

test('a press selects, a move drags the element by the grid, the release is one step of Undo', async () => {
  const { model, parts } = await screen();
  model.start(press(100, 100, { id: 'e1' }));
  assert.deepEqual([model.selection, parts], ['e1', [['canvas', 'inspector']]]);
  parts.length = 0;
  assert.equal(model.moveTo(at(117, 101)), null);
  assert.deepEqual([boxOf(model), parts, model.canUndo], [{ x: 96, y: 80, w: 160, h: 80 }, [['canvas']], false]);
  model.end();
  assert.deepEqual([model.canUndo, parts.at(-1)], [true, ['bar', 'inspector']]);
  model.undo();
  assert.equal(boxOf(model).x, 80);
});

test('a press with no move adds no step; a press on nothing empties the selection', async () => {
  const { model } = await screen();
  select(model);
  assert.equal(model.canUndo, false);
  model.start(press(500, 500));
  assert.equal(model.selection, null);
  assert.equal(model.moveTo(at(600, 600)), null);
  model.end();
});

for (const [name, corner, expected] of [['a move', undefined, { x: 112, y: 112, w: 160, h: 80 }], ['a resize by a handle', 'se', { x: 80, y: 80, w: 192, h: 112 }]] as const) {
  test(`${name} is measured from the press, and taken back in one step`, async () => {
    const { model } = await screen();
    select(model);
    model.start(corner ? press(240, 160, { corner }) : press(240, 160, { id: 'e1' }));
    model.moveTo(at(256, 176));
    model.moveTo(at(272, 192));
    model.end();
    assert.deepEqual(boxOf(model), expected);
    model.undo();
    assert.deepEqual([boxOf(model), model.canUndo], [{ x: 80, y: 80, w: 160, h: 80 }, false]);
  });
}

test('a handle with no selection is a press on nothing', async () => {
  const { model } = await screen();
  model.start(press(240, 160, { corner: 'se' }));
  assert.deepEqual([model.moveTo(at(300, 300)), model.canUndo], [null, false]);
});

test('a drawing tool draws its box, at least one grid step, then gives back Select', async () => {
  const { model, parts } = await screen();
  model.pickTool('button');
  parts.length = 0;
  const seen: unknown[] = [];
  model.drawn.on(() => void seen.push([model.selection, model.tool, parts.length]));
  model.start(press(401, 399));
  assert.deepEqual(model.moveTo(at(440, 403)), { kind: 'draft', box: { x: 400, y: 400, w: 40, h: 0 } });
  model.end();
  assert.deepEqual(seen, [['e2', 'select', 1]]);
  assert.deepEqual([boxOf(model, 'e2'), model.current()?.type, parts], [{ x: 400, y: 400, w: 40, h: 8 }, 'button', [CHANGED]]);
});

test('a click with a drawing tool gives the usual size', async () => {
  const { model } = await screen();
  model.pickTool('button');
  model.start(press(400, 400));
  model.end();
  assert.deepEqual(boxOf(model, 'e2'), { x: 400, y: 400, w: 120, h: 40 });
});

test('the pen keeps the points 1.5 pixels apart, held on the board, and stays', async () => {
  const { model, parts, drawnTimes } = await screen();
  model.pickTool('pen');
  model.setRecognise(false);
  parts.length = 0;
  model.start(press(100, 100));
  assert.equal(model.moveTo(at(101.4, 100)), null);
  assert.deepEqual(model.moveTo(at(101.5, 100)), { kind: 'ink', points: [[100, 100], [101.5, 100]] });
  assert.deepEqual(model.moveTo(at(900, 700)), { kind: 'ink', points: [[100, 100], [101.5, 100], [800, 600]] });
  assert.deepEqual(model.moveTo(at(-10, -10)), { kind: 'ink', points: [[100, 100], [101.5, 100], [800, 600], [0, 0]] });
  model.end();
  assert.deepEqual([model.drawing?.elements[1]?.type, model.selection, model.tool, parts.at(-1), drawnTimes()], ['sketch', 'e2', 'pen', ALL, 0]);
});

test('the pen measures its 1.5 pixels on the screen: 3 units at half size', async () => {
  const { model } = await screen();
  assert.equal(model.fitTo(() => ({ width: 464, height: 2000 })), 0.5);
  model.pickTool('pen');
  model.start(press(100, 100));
  assert.equal(model.moveTo(at(102.9, 100)), null);
  assert.notEqual(model.moveTo(at(103, 100)), null);
});

test('a stroke of 4 is an element', async () => {
  const { model } = await screen();
  model.pickTool('pen');
  model.start(press(100, 100));
  model.moveTo(at(104, 100));
  model.end();
  assert.deepEqual(ids(model), ['e1', 'e2']);
});

test('a stroke under 4 both ways, or of one point, is nothing', async () => {
  const { model, parts } = await screen();
  model.pickTool('pen');
  parts.length = 0;
  model.start(press(100, 100));
  model.end();
  model.start(press(100, 100));
  model.moveTo(at(103.9, 103.9));
  model.end();
  assert.deepEqual([ids(model), model.canUndo, parts], [['e1'], false, [['canvas'], ['canvas']]]);
});

test('a recognising turned off is read at the start: a straight stroke stays a sketch', async () => {
  const preferences = new FakePreferences();
  preferences.setWireframeRecognise(false);
  const { model } = await screen({ preferences });
  assert.equal(model.recognise, false);
  model.pickTool('pen');
  model.start(press(100, 300));
  model.moveTo(at(300, 300));
  model.end();
  assert.equal(model.drawing?.elements[1]?.type, 'sketch');
});

test('recognising is read at the start and kept when changed; it makes a straight stroke a line', async () => {
  const { model, preferences } = await screen();
  assert.equal(model.recognise, true);
  model.pickTool('pen');
  model.start(press(100, 300));
  model.moveTo(at(300, 300));
  model.end();
  assert.equal(model.drawing?.elements[1]?.type, 'line');
  model.setRecognise(false);
  assert.deepEqual([model.recognise, preferences.wireframeRecognise()], [false, false]);
});

const changes = (model: WireframesViewModel, count: number) => {
  for (let n = 1; n <= count; n += 1) model.setDrawing('note', `n${n}`);
};
for (const [name, count, after, steps] of [
  ['101 changes keep 100 steps', 101, () => {}, 100],
  ['a text typed after 100 changes drops no step', 100, (model: WireframesViewModel) => void model.type('drawing', 'title', 'T', true), 101],
  ['a move after 100 changes drops no step', 100, (model: WireframesViewModel) => {
    model.start(press(100, 100, { id: 'e1' }));
    model.moveTo(at(200, 200));
    model.end();
  }, 101],
  ['a resize after 100 changes drops no step', 100, (model: WireframesViewModel) => {
    select(model);
    model.start(press(240, 160, { corner: 'se' }));
    model.moveTo(at(300, 300));
    model.end();
  }, 101],
] as const) {
  test(name, async () => {
    const { model } = await screen();
    changes(model, count);
    after(model);
    assert.equal(undoSteps(model), steps);
  });
}

test('the release with no press does nothing', async () => {
  const { model, parts } = await screen();
  model.end();
  assert.deepEqual(parts, []);
});

test('a refused read opens no drawing', async () => {
  const { model, repository } = await screen();
  repository.server = 'refusing';
  assert.equal(await model.open('login'), true);
  assert.equal(model.drawing, null);
});

test('a gesture goes on from the press to the release, not after a press on nothing', async () => {
  const { model } = await screen();
  assert.equal(model.gesturing, false);
  model.start(press(100, 100, { id: 'e1' }));
  assert.equal(model.gesturing, true);
  model.end();
  assert.equal(model.gesturing, false);
  model.start(press(500, 500));
  assert.equal(model.gesturing, false);
});

test('the area is measured only while "Fit" is on and a drawing is open', async () => {
  const { model } = await screen();
  let measured = 0;
  const area = () => {
    measured += 1;
    return { width: 464, height: 2000 };
  };
  model.fitTo(area);
  assert.equal(measured, 1);
  model.zoomBy(1, { width: 464, height: 2000 });
  model.fitTo(area);
  assert.equal(measured, 1);
  const { model: empty } = await screen({ open: false });
  empty.fitTo(area);
  assert.equal(measured, 1);
});
