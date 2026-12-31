// The ViewModel of the diagram editor: what it does otherwise than the wireframes (tests/app/lib-wireframes.test.mts has
// what the two share).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ListShapesUseCase } from '../../dist/toolkit/lib/app/architecture/use-cases.js';
import { ArchitectureViewModel } from '../../dist/toolkit/lib/app/architecture/view-model.js';
import type { DiagramRow, ListedShape, NewDiagram } from '../../dist/toolkit/lib/app/architecture/ports.js';
import type { Diagram, DiagramNode } from '../../dist/toolkit/lib/core/diagram.js';
import { FakeDocuments, FakeShapes } from './helpers/canvas-fakes.mts';
import { canvasWorld } from './helpers/canvas-world.mts';
import { UnreachableError } from '../../dist/toolkit/lib/app/shared/errors.js';

const shape = (id: string, more: Partial<ListedShape> = {}): ListedShape => ({ id, label: id, title: id, viewBox: '0 0 160 80', text: 'inside', fit: 'stretch', zone: false, note: false, inner: '', source: 'toolkit', ...more });
const node = (id: string, more: Partial<DiagramNode> = {}): DiagramNode => ({ id, shape: 'rect', x: 80, y: 80, w: 160, h: 80, label: '', note: '', color: 'default', ...more });
const drawing = (): Diagram => ({
  id: 'main', title: 'Main', note: '', width: 800, height: 600, updated: '2026-12-01',
  nodes: [node('n1', { shape: 'zone', x: 40, y: 40, w: 400, h: 300 }), node('n2'), node('n3', { x: 480, y: 80 })],
  links: [{ id: 'l1', from: 'n2', to: 'n3', label: '', note: '', style: 'solid', arrow: 'end' }],
});

const rowOf = ({ id, title, updated }: Diagram): DiagramRow => ({ id, title, nodes: 0, links: 0, notes: 0, updated });

function build(diagram: Diagram) {
  const world = canvasWorld<Diagram, NewDiagram, DiagramRow>(rowOf);
  world.repository.add(diagram);
  const shapes = new FakeShapes(world.log);
  shapes.shapes = [shape('rect'), shape('zone', { zone: true }), shape('user', { viewBox: '0 0 63 65', text: 'below' })];
  const documents = new FakeDocuments(world.log);
  const model = new ArchitectureViewModel({ ...world.dependencies, questions: world.questions, address: world.address, listShapes: new ListShapesUseCase(shapes), documents });
  return { ...world, model, shapes, documents };
}

async function screen(diagram = drawing()) {
  const world = build(diagram);
  const { model } = world;
  await model.load();
  await model.open(diagram.id);
  const parts: (readonly string[])[] = [];
  let drawn = 0;
  model.redraw.on((asked) => void parts.push([...asked]));
  model.drawn.on(() => void (drawn += 1));
  const loaded = world.log.splice(0);
  return { ...world, parts, loaded, drawnTimes: () => drawn };
}

function undoSteps(model: ArchitectureViewModel) {
  let steps = 0;
  for (; model.canUndo; steps += 1) model.undo();
  return steps;
}

const CHANGED = ['canvas', 'inspector', 'bar'];
const at = (x: number, y: number) => ({ x, y });
const press = (x: number, y: number, more: { corner?: 'se'; node?: string; link?: string } = {}) => ({ point: at(x, y), corner: more.corner ?? null, node: more.node ?? null, link: more.link ?? null });
const nowhere = () => null;
const boxOf = (model: ArchitectureViewModel, id: string) => {
  const { x, y, w, h } = model.node(id)!;
  return { x, y, w, h };
};
function select(model: ArchitectureViewModel, more: { node?: string; link?: string }) {
  model.start(press(0, 0, more));
  model.end(nowhere);
}

test('the shapes are read, then the list; an opened diagram closes the documents', async () => {
  const { model, loaded } = await screen();
  assert.deepEqual(loaded, [['shapes'], ['list at start'], ['read', 'main'], ['address', 'main'], ['documents closed']]);
  assert.deepEqual([[...model.shapes.keys()], model.rows.map((row) => row.id)], [['rect', 'zone', 'user'], ['main']]);
});

test('open asks for the diagram then for the document, and says whether it opened', async () => {
  const { model, documents, questions, log } = await screen();
  model.setDrawing('note', 'x');
  documents.changed = true;
  assert.equal(model.unsaved, true);
  questions.leave = false;
  assert.equal(await model.open(null), false);
  assert.deepEqual(log, [['confirm leave']]);
  questions.leave = true;
  questions.leaveDocument = false;
  log.length = 0;
  assert.equal(await model.open(null), false);
  assert.deepEqual(log, [['confirm leave'], ['confirm leave document']]);
  questions.leaveDocument = true;
  assert.equal(await model.open(null), true);
});

test('a changed document alone is a loss on leaving the page', async () => {
  const { model, documents } = await screen();
  assert.equal(model.unsaved, false);
  documents.changed = true;
  assert.deepEqual([model.unsaved, model.dirty], [true, false]);
});

test('a diagram with no date is dated by a change and by a field left; a date is kept', async () => {
  for (const act of [(model: ArchitectureViewModel) => model.setDrawing('note', 'x'), (model: ArchitectureViewModel) => model.settle()]) {
    const { model, today } = await screen({ ...drawing(), updated: '' });
    today.date = '2031-05-04';
    act(model);
    assert.equal(model.drawing?.updated, '2031-05-04');
  }
  const { model, today } = await screen();
  today.date = '2031-05-04';
  model.setDrawing('note', 'x');
  assert.equal(model.drawing?.updated, '2026-12-01');
});

test('a diagram with no change is left for a document without asking', async () => {
  const { model, log } = await screen();
  assert.equal(await model.leaveForDocument(), true);
  assert.deepEqual(log, [['address hidden']]);
});

test('the folders listed are those of the diagrams; a refused save says so', async () => {
  const world = build(drawing());
  await world.folders.create('diagrams', '', 'back');
  await world.folders.create('wireframes', '', 'mobile');
  await world.model.load();
  assert.deepEqual(world.model.folders, ['back']);
  await world.model.open('main');
  world.repository.server = 'refusing';
  await world.model.save();
  assert.deepEqual(world.notifier.notices, [{ key: 'arch.not-saved', params: { error: 'No.' }, tone: 'danger' }]);
});

test('shapes that cannot be reached reject the load, and the list is not read', async () => {
  const { model, shapes, log } = build(drawing());
  shapes.server = 'down';
  await assert.rejects(model.load(), UnreachableError);
  assert.deepEqual(log, [['shapes']]);
});

test('a node of a shape that is not in the catalog is selected, moved and changed', async () => {
  const { model } = await screen({ ...drawing(), nodes: [node('n2', { shape: 'gone' })], links: [] });
  model.start(press(100, 100, { node: 'n2' }));
  model.moveTo(at(116, 100));
  model.end(nowhere);
  model.setSelected('label', 'x');
  assert.deepEqual([model.node('n2')?.x, model.node('n2')?.label], [96, 'x']);
});

test('a press with no move adds no step, and the pointer moving with no press draws nothing', async () => {
  const { model, parts } = await screen();
  assert.equal(model.moveTo(at(10, 10)), null);
  assert.deepEqual(parts, []);
  select(model, { node: 'n2' });
  assert.equal(model.canUndo, false);
});

test('a press draws the canvas and the inspector, a move the canvas, its release the bar and the inspector', async () => {
  const { model, parts } = await screen();
  model.start(press(100, 100, { node: 'n2' }));
  assert.deepEqual(parts.splice(0), [['canvas', 'inspector']]);
  model.moveTo(at(120, 100));
  assert.deepEqual(parts.splice(0), [['canvas']]);
  model.end(nowhere);
  assert.deepEqual(parts, [['bar', 'inspector']]);
});

const changes = (model: ArchitectureViewModel, count: number) => {
  for (let n = 1; n <= count; n += 1) model.setDrawing('note', `n${n}`);
};
for (const [name, count, after, steps] of [
  ['101 changes keep 100 steps', 101, () => {}, 100],
  ['a text typed after 100 changes drops no step', 100, (model: ArchitectureViewModel) => void model.type('drawing', 'title', 'T', true), 101],
  ['a move after 100 changes drops no step', 100, (model: ArchitectureViewModel) => {
    model.start(press(100, 100, { node: 'n2' }));
    model.moveTo(at(200, 200));
    model.end(nowhere);
  }, 101],
  ['a resize after 100 changes drops no step', 100, (model: ArchitectureViewModel) => {
    select(model, { node: 'n2' });
    model.start(press(240, 160, { corner: 'se' }));
    model.moveTo(at(300, 300));
    model.end(nowhere);
  }, 101],
] as const) {
  test(name, async () => {
    const { model } = await screen();
    changes(model, count);
    after(model);
    assert.equal(undoSteps(model), steps);
  });
}

for (const [name, corner, expected] of [['a move', undefined, { x: 112, y: 112, w: 160, h: 80 }], ['a resize by a handle', 'se', { x: 80, y: 80, w: 192, h: 112 }]] as const) {
  test(`${name} is measured from the press, and taken back in one step`, async () => {
    const { model } = await screen();
    select(model, { node: 'n2' });
    model.start(corner ? press(240, 160, { corner }) : press(240, 160, { node: 'n2' }));
    model.moveTo(at(256, 176));
    model.moveTo(at(272, 192));
    model.end(nowhere);
    assert.deepEqual(boxOf(model, 'n2'), expected);
    model.undo();
    assert.deepEqual([boxOf(model, 'n2'), model.canUndo], [{ x: 80, y: 80, w: 160, h: 80 }, false]);
  });
}

test('a node that is no zone moves alone, even over a smaller one', async () => {
  const { model } = await screen({ ...drawing(), nodes: [node('n4', { x: 40, y: 40, w: 400, h: 300 }), node('n5', { w: 40, h: 40 })], links: [] });
  model.start(press(50, 50, { node: 'n4' }));
  model.moveTo(at(66, 50));
  model.end(nowhere);
  assert.deepEqual([model.node('n4')?.x, model.node('n5')?.x], [56, 80]);
});

test('a document takes the board: the diagram is left, the address hidden, the list drawn', async () => {
  const { model, questions, log, parts } = await screen();
  model.setDrawing('note', 'x');
  questions.leave = false;
  parts.length = 0;
  assert.equal(await model.leaveForDocument(), false);
  assert.deepEqual([model.drawing?.id, parts], ['main', []]);
  questions.leave = true;
  log.length = 0;
  assert.equal(await model.leaveForDocument(), true);
  assert.deepEqual([model.drawing, model.dirty, log, parts], [null, false, [['confirm leave'], ['address hidden']], [['side']]]);
});

test('"Fit" goes no further than 1.25, and leaves the board of a document alone', async () => {
  const { model, documents, parts } = await screen();
  assert.equal(model.fitTo(() => ({ width: 5000, height: 5000 })), 1.25);
  documents.opened = true;
  model.areaChanged();
  assert.deepEqual(parts, []);
  documents.opened = false;
  model.areaChanged();
  assert.deepEqual(parts, [['canvas', 'bar']]);
});

test('typing draws the canvas and the bar only', async () => {
  const { model, parts } = await screen();
  select(model, { node: 'n2' });
  parts.length = 0;
  model.type('selection', 'label', 'API', true);
  assert.deepEqual([model.node('n2')?.label, parts], ['API', [['canvas', 'bar']]]);
});

test('after create the open diagram is taken as saved: nothing is asked for it', async () => {
  const { model, questions, log } = await screen();
  model.setDrawing('note', 'x');
  questions.name = { title: 'Pay', folder: 'backend', slug: 'pay' };
  await model.create();
  assert.deepEqual(log, [
    ['ask new', [], ''],
    ['create', { id: 'backend/pay', title: 'Pay', width: 1280, height: 800, note: '', nodes: [], links: [] }],
    ['list'],
    ['read', 'backend/pay'],
    ['address', 'backend/pay'],
    ['documents closed'],
  ]);
  assert.deepEqual(model.rows.map((row) => row.id), ['main', 'backend/pay']);
});

test('today: the open diagram stays, taken as saved, when the new one cannot be read', async () => {
  const { model, repository, questions } = await screen();
  model.setDrawing('note', 'unsaved');
  questions.name = { title: 'A', folder: '', slug: 'a' };
  repository.read = async () => {
    throw new UnreachableError('fetch failed');
  };
  await assert.rejects(model.create(), UnreachableError);
  assert.deepEqual([model.drawing?.id, model.drawing?.note, model.dirty], ['main', 'unsaved', false]);
});

test('the notices name the files of a diagram, where it moved and its deletion', async () => {
  const { model, notifier } = await screen();
  await model.save();
  await model.move('back/main');
  await model.remove();
  assert.deepEqual(notifier.notices, [
    { key: 'arch.saved', params: { files: 'architecture/diagrams/main.json, .svg' } },
    { key: 'docs.moved', params: { path: 'architecture/diagrams/back/main' }, tone: 'info' },
    { key: 'arch.deleted', tone: 'info' },
  ]);
});

test('a change that takes the selection away empties it', async () => {
  const { model } = await screen();
  select(model, { node: 'n3' });
  model.change((each) => void (each.nodes = each.nodes.filter((item) => item.id !== 'n3')));
  assert.equal(model.selection, null);
});

test('Ctrl D is always taken; a copy is 24 further, of a node only', async () => {
  const { model, parts } = await screen();
  assert.equal(model.takesDuplicateKey(), true);
  model.duplicate();
  select(model, { link: 'l1' });
  model.duplicate();
  assert.equal(model.canUndo, false);
  select(model, { node: 'n2' });
  parts.length = 0;
  model.duplicate();
  assert.deepEqual([model.selection, boxOf(model, 'n4'), parts], [{ kind: 'node', id: 'n4' }, { x: 104, y: 104, w: 160, h: 80 }, [CHANGED, ['canvas', 'inspector']]]);
});

test('a link is reversed, a node colored and put above or under', async () => {
  const { model } = await screen();
  select(model, { link: 'l1' });
  model.reverse();
  assert.deepEqual([model.link('l1')?.from, model.link('l1')?.to], ['n3', 'n2']);
  select(model, { node: 'n2' });
  model.setColor('red');
  model.reorder('front');
  assert.deepEqual([model.node('n2')?.color, model.drawing?.nodes.map((item) => item.id)], ['red', ['n1', 'n3', 'n2']]);
  model.reorder('back');
  assert.deepEqual(model.drawing?.nodes.map((item) => item.id), ['n2', 'n1', 'n3']);
});

test('with no selection nothing is reversed, ordered, colored, set or deleted', async () => {
  const { model, parts } = await screen();
  model.reverse();
  model.reorder('front');
  model.setColor('red');
  model.setSelected('label', 'x');
  model.deleteSelected();
  model.nudge([1, 0], false);
  assert.deepEqual([parts, model.canUndo, model.takesArrowKey()], [[], false, false]);
});

test('a link is deleted alone, a node with its links; a link does not move', async () => {
  const { model } = await screen();
  select(model, { link: 'l1' });
  assert.equal(model.takesArrowKey(), false);
  model.nudge([1, 0], false);
  assert.equal(model.canUndo, false);
  model.deleteSelected();
  assert.deepEqual([model.drawing?.links, model.drawing?.nodes.length, model.selection], [[], 3, null]);
  model.undo();
  select(model, { node: 'n2' });
  assert.equal(model.takesArrowKey(), true);
  model.nudge([0, 1], true);
  model.nudge([1, 0], false);
  assert.deepEqual([boxOf(model, 'n2').x, boxOf(model, 'n2').y], [81, 88]);
  model.deleteSelected();
  assert.deepEqual([model.drawing?.links, model.drawing?.nodes.map((item) => item.id)], [[], ['n1', 'n3']]);
});

test('the node a link goes to takes the link with it when it is deleted', async () => {
  const { model } = await screen();
  select(model, { node: 'n3' });
  model.deleteSelected();
  assert.deepEqual([model.drawing?.links, model.drawing?.nodes.map((item) => item.id)], [[], ['n1', 'n2']]);
});

test('a link that is no longer there is selected no more', async () => {
  const { model } = await screen();
  model.pickTool('link');
  model.start(press(100, 100, { node: 'n3' }));
  model.end(() => 'n2');
  assert.deepEqual(model.selection, { kind: 'link', id: 'l2' });
  model.undo();
  assert.deepEqual([model.link('l2'), model.selection], [null, null]);
});

test('a zone takes along what it holds; another node goes alone', async () => {
  const { model } = await screen();
  model.start(press(50, 50, { node: 'n1' }));
  model.moveTo(at(66, 66));
  model.end(nowhere);
  assert.deepEqual(['n1', 'n2', 'n3'].map((id) => [model.node(id)!.x, model.node(id)!.y]), [[56, 56], [96, 96], [480, 80]]);
  model.start(press(0, 0, { node: 'n2' }));
  model.moveTo(at(8, 0));
  model.end(nowhere);
  assert.deepEqual([model.node('n1')!.x, model.node('n2')!.x], [56, 104]);
  model.undo();
  assert.equal(model.node('n2')!.x, 96);
});

test('a handle resizes the selected node, not under a selected link', async () => {
  const { model } = await screen();
  select(model, { node: 'n2' });
  model.start(press(240, 160, { corner: 'se' }));
  model.moveTo(at(256, 176));
  model.end(nowhere);
  assert.deepEqual(boxOf(model, 'n2'), { x: 80, y: 80, w: 176, h: 96 });
  select(model, { link: 'l1' });
  model.start(press(240, 160, { corner: 'se' }));
  assert.equal(model.selection, null);
});

test('a shape is drawn at least two grid steps, and Select comes back', async () => {
  const { model, parts, drawnTimes } = await screen();
  model.pickTool('shape:rect');
  parts.length = 0;
  model.start(press(100, 400));
  assert.deepEqual(model.moveTo(at(160, 401)), { kind: 'draft', box: { x: 104, y: 400, w: 56, h: 0 } });
  model.end(nowhere);
  assert.deepEqual([parts, drawnTimes()], [[CHANGED], 1]);
  assert.deepEqual([boxOf(model, 'n4'), model.node('n4')?.shape, model.selection, model.tool], [{ x: 104, y: 400, w: 56, h: 16 }, 'rect', { kind: 'node', id: 'n4' }, 'select']);
});

test('a click gives the size of the viewBox, on the grid, with room for a label below', async () => {
  const { model } = await screen();
  for (const [tool, id, size] of [['shape:rect', 'n4', [160, 80]], ['shape:user', 'n5', [64, 96]]] as const) {
    model.pickTool(tool);
    model.start(press(400, 400));
    model.end(nowhere);
    assert.deepEqual([boxOf(model, id).w, boxOf(model, id).h], size);
  }
});

test('the Link tool links the node pressed to the node released on', async () => {
  const { model, parts, drawnTimes } = await screen();
  model.pickTool('link');
  model.start(press(100, 100, { node: 'n3' }));
  assert.deepEqual(model.moveTo(at(10, 20)), { kind: 'link', from: { x: 560, y: 120 }, to: { x: 10, y: 20 } });
  parts.length = 0;
  model.end(() => 'n2');
  assert.deepEqual([model.link('l2'), model.selection, model.tool, parts, drawnTimes()], [{ id: 'l2', from: 'n3', to: 'n2', label: '', note: '', style: 'solid', arrow: 'end' }, { kind: 'link', id: 'l2' }, 'link', [CHANGED], 1]);
});

test('a link to nothing or to itself is not made; nothing is pressed off a node', async () => {
  const { model, parts } = await screen();
  model.pickTool('link');
  parts.length = 0;
  for (const to of [null, 'n2']) {
    model.start(press(100, 100, { node: 'n2' }));
    model.end(() => to);
  }
  model.start(press(100, 100));
  model.end(() => assert.fail('no link is being drawn'));
  assert.deepEqual([model.drawing?.links.length, parts], [1, [['canvas'], ['canvas']]]);
});

test('a gesture goes on from the press to the release, not after a press on nothing', async () => {
  const { model } = await screen();
  assert.equal(model.gesturing, false);
  model.start(press(100, 100, { node: 'n2' }));
  assert.equal(model.gesturing, true);
  model.end(() => null);
  assert.equal(model.gesturing, false);
  model.start(press(700, 500));
  assert.equal(model.gesturing, false);
});
