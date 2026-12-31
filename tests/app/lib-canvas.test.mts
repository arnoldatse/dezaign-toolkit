// Undo and Redo of the canvases, and the fakes of their repositories.
import test from 'node:test';
import assert from 'node:assert/strict';
import { History } from '../../dist/toolkit/lib/app/shared/canvas/history.js';
import { FakeCanvasRepository, FakeShapes } from './helpers/canvas-fakes.mts';
import { canvasRepositoryContract } from './helpers/canvas-repository-contract.mts';
import { shapeRepositoryContract } from './helpers/shape-repository-contract.mts';
import type { Server } from './helpers/front-fakes.mts';

type Named = { id: string; title: string };

canvasRepositoryContract('the fake drawings', async () => {
  const of = (server: Server) => {
    const repository = new FakeCanvasRepository<Named, Named, { id: string }>(({ id }) => ({ id }));
    repository.add({ id: 'kept', title: 'Kept' });
    repository.server = server;
    return repository;
  };
  return { repository: of('up'), kept: { id: 'kept', title: 'Kept' }, made: { id: 'made', title: 'Made' }, refusing: of('refusing'), unreachable: of('down'), unreadable: of('unreadable') };
});

shapeRepositoryContract('the fake shapes', async () => {
  const of = (server: Server) => Object.assign(new FakeShapes(), { server, shapes: [{ id: 'rect' }] });
  return { repository: of('up'), listed: ['rect'], refusing: of('refusing'), unreachable: of('down'), unreadable: of('unreadable') };
});

// every state Undo goes back through, the oldest one last
function undone(history: History) {
  const states: string[] = [];
  for (let state = history.undo('now'); state !== null; state = history.undo('now')) states.push(state);
  return states;
}

const filled = (count: number, add: (history: History, state: string) => void) => {
  const history = new History();
  for (let n = 1; n <= count; n += 1) add(history, `s${n}`);
  return history;
};

for (const [count, kept, oldest] of [[100, 100, 's1'], [101, 100, 's2']] as const) {
  test(`${count} changes keep ${kept} steps`, () => {
    const states = undone(filled(count, (history, state) => history.record(state)));
    assert.deepEqual([states.length, states.at(-1), states[0]], [kept, oldest, `s${count}`]);
  });
}

for (const count of [100, 101]) {
  test(`today: ${count} gestures are all kept`, () => {
    const states = undone(filled(count, (history, state) => history.recordGesture(state)));
    assert.deepEqual([states.length, states.at(-1)], [count, 's1']);
  });
}

test('today: a change after 150 gestures drops one step, not fifty', () => {
  const history = filled(150, (each, state) => each.recordGesture(state));
  history.record('change');
  const states = undone(history);
  assert.deepEqual([states.length, states.at(-1), states[0]], [150, 's2', 'change']);
});

test('Undo and Redo give the states back, and keep the current one for the way back', () => {
  const history = new History();
  assert.deepEqual([history.canUndo, history.canRedo, history.undo('a'), history.redo('a')], [false, false, null, null]);
  history.record('a');
  assert.deepEqual([history.canUndo, history.canRedo], [true, false]);
  assert.equal(history.undo('b'), 'a');
  assert.deepEqual([history.canUndo, history.canRedo], [false, true]);
  assert.equal(history.redo('a'), 'b');
  assert.deepEqual([history.canUndo, history.canRedo], [true, false]);
});

for (const add of ['record', 'recordGesture'] as const) {
  test(`${add} empties Redo`, () => {
    const history = new History();
    history.record('a');
    history.undo('b');
    history[add]('c');
    assert.deepEqual([history.canRedo, history.canUndo], [false, true]);
  });
}

test('clear forgets both ways', () => {
  const history = new History();
  history.record('a');
  history.record('b');
  history.undo('c');
  history.clear();
  assert.deepEqual([history.canUndo, history.canRedo], [false, false]);
});
