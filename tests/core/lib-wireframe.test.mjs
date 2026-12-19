// Characterization of toolkit/lib/core/wireframe.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, numbered, renderSvg, strokeToElement, readingOrder, TYPES } from '../../toolkit/lib/core/wireframe.js';

const base = { id: 'home', title: 'Home', width: 375, height: 812, elements: [{ type: 'button', x: 10, y: 20, w: 100, h: 40, text: 'Go', note: 'Starts' }] };

test('normalize fills defaults and clamps', () => {
  const wf = normalize({ ...base, updated: '2026-01-02' });
  assert.equal(wf.id, 'home');
  assert.equal(wf.elements[0].id, 'e1');
  assert.equal(wf.updated, '2026-01-02');
  const big = normalize({ id: 'a', width: 1, height: 1, elements: [{ type: 'box', x: 9999, y: 9999, w: 9999, h: 9999 }] });
  assert.equal(big.width, 240);
  assert.ok(big.elements[0].x + big.elements[0].w <= big.width);
});

test('normalize rejects bad input', () => {
  assert.throws(() => normalize(null));
  assert.throws(() => normalize({ id: 'Bad Id' }));
  assert.throws(() => normalize({ id: 'a', elements: [{ type: 'nope' }] }), /Unknown element type/);
  assert.throws(() => normalize({ id: 'a', elements: [{ type: 'sketch', points: [[1, 1]] }] }), /at least two points/);
});

test('duplicate element ids are renumbered', () => {
  const wf = normalize({ id: 'a', elements: [{ type: 'box', id: 'e1' }, { type: 'box', id: 'e1' }] });
  assert.deepEqual(wf.elements.map((e) => e.id), ['e1', 'e2']);
});

test('renders an SVG and numbers the notes', () => {
  const wf = normalize(base);
  assert.match(renderSvg(wf), /^<svg/);
  assert.deepEqual(numbered(wf), [{ number: 1, element: { id: 'e1', type: 'button', x: 10, y: 20, w: 100, h: 40, text: 'Go', note: 'Starts' } }]);
  assert.equal(TYPES.length, 11);
  assert.deepEqual(readingOrder([{ x: 5, y: 0 }, { x: 1, y: 0 }]).map((e) => e.x), [1, 5]);
});

test('strokeToElement recognises a box and a line, or keeps a sketch', () => {
  const closed = [[0, 0], [100, 0], [100, 60], [0, 60], [0, 0]];
  assert.deepEqual(strokeToElement(closed, { recognise: true }), { type: 'box', x: 0, y: 0, w: 104, h: 64 });
  assert.deepEqual(strokeToElement([[0, 0], [100, 2]], { recognise: true }), { type: 'line', x: 0, y: -4, w: 104, h: 8 });
  assert.deepEqual(strokeToElement([[0, 0], [100, 2]]), { type: 'sketch', x: 0, y: 0, w: 104, h: 6, points: [[0, 0], [962, 333]] });
});
