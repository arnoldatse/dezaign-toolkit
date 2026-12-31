// The geometry of the two canvases (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cornerPoint, CORNERS, drawnBox, GRID, heldBy, markPlace, moveBox, nudged, offsetCopy, reordered, resizeBox, snap, spannedBox } from '../../dist/toolkit/lib/core/canvas-geometry.js';

const board = { width: 400, height: 300 };
const box = { x: 80, y: 40, w: 160, h: 80 };

test('the grid is 8', () => {
  assert.equal(GRID, 8);
});

test('the corners, in the order of their handles', () => {
  assert.deepEqual(CORNERS, ['nw', 'ne', 'sw', 'se']);
});

test('the point of each corner', () => {
  assert.deepEqual(CORNERS.map((corner) => cornerPoint(box, corner)), [{ x: 80, y: 40 }, { x: 240, y: 40 }, { x: 80, y: 120 }, { x: 240, y: 120 }]);
});

test('a value snaps to the nearest step, a half upwards', () => {
  assert.deepEqual([0, 3, 4, 11, 12, -4, -5].map(snap), [0, 0, 8, 8, 16, -0, -8]);
});

test('a moved box is snapped', () => {
  assert.deepEqual(moveBox(box, { x: 13, y: -13 }, board), { x: 96, y: 24 });
});

test('a moved box stays on the board, each side', () => {
  assert.deepEqual(moveBox(box, { x: -500, y: -500 }, board), { x: 0, y: 0 });
  assert.deepEqual(moveBox(box, { x: 500, y: 500 }, board), { x: 240, y: 220 });
});

test('each corner moves its two sides only', () => {
  const delta = { x: 16, y: 8 };
  assert.deepEqual(resizeBox(box, 'nw', delta, board), { x: 96, y: 48, w: 144, h: 72 });
  assert.deepEqual(resizeBox(box, 'ne', delta, board), { x: 80, y: 48, w: 176, h: 72 });
  assert.deepEqual(resizeBox(box, 'sw', delta, board), { x: 96, y: 40, w: 144, h: 88 });
  assert.deepEqual(resizeBox(box, 'se', delta, board), { x: 80, y: 40, w: 176, h: 88 });
});

test('a resized side is snapped', () => {
  assert.deepEqual(resizeBox(box, 'se', { x: 13, y: 3 }, board), { x: 80, y: 40, w: 176, h: 80 });
  assert.deepEqual(resizeBox(box, 'nw', { x: 13, y: 3 }, board), { x: 96, y: 40, w: 144, h: 80 });
});

test('a resized side stops at the board', () => {
  assert.deepEqual(resizeBox(box, 'nw', { x: -500, y: -500 }, board), { x: 0, y: 0, w: 240, h: 120 });
  assert.deepEqual(resizeBox(box, 'se', { x: 500, y: 500 }, board), { x: 80, y: 40, w: 320, h: 260 });
});

test('a resized box keeps one grid step', () => {
  assert.deepEqual(resizeBox(box, 'nw', { x: 500, y: 500 }, board), { x: 232, y: 112, w: 8, h: 8 });
  assert.deepEqual(resizeBox(box, 'se', { x: -500, y: -500 }, board), { x: 80, y: 40, w: 8, h: 8 });
});

// off the grid, as the arrow keys leave a box
const loose = { x: 83, y: 45, w: 158, h: 77 };

test('a box off the grid: the place it goes to is snapped, not the drag', () => {
  assert.deepEqual(moveBox(loose, { x: 13, y: -13 }, board), { x: 96, y: 32 });
  assert.deepEqual(resizeBox(loose, 'se', { x: 13, y: 3 }, board), { x: 83, y: 45, w: 173, h: 83 });
  assert.deepEqual(resizeBox(loose, 'nw', { x: 13, y: 3 }, board), { x: 96, y: 48, w: 145, h: 74 });
});

test('today: a box larger than the board, or shorter than a step against its side, goes past the board (DT-186)', () => {
  assert.deepEqual(moveBox({ x: 0, y: 0, w: 480, h: 360 }, { x: 0, y: 0 }, board), { x: -80, y: -60 });
  assert.deepEqual(resizeBox({ x: 396, y: 296, w: 4, h: 4 }, 'se', { x: 0, y: 0 }, board), { x: 396, y: 296, w: 8, h: 8 });
  assert.deepEqual(resizeBox({ x: 0, y: 0, w: 4, h: 4 }, 'nw', { x: 0, y: 0 }, board), { x: -4, y: -4, w: 8, h: 8 });
});

const usual = [240, 160] as const;
const from = { x: 80, y: 80 };

test('a click, or a drag shorter than two steps both ways, gives the usual size', () => {
  assert.deepEqual(drawnBox(from, from, { minimum: 8, usual }), { x: 80, y: 80, w: 240, h: 160 });
  assert.deepEqual(drawnBox(from, { x: 88, y: 88 }, { minimum: 8, usual }), { x: 80, y: 80, w: 240, h: 160 });
});

test('two steps on one side are a drawing: the other side gets the minimum', () => {
  assert.deepEqual(drawnBox(from, { x: 96, y: 80 }, { minimum: 8, usual }), { x: 80, y: 80, w: 16, h: 8 });
  assert.deepEqual(drawnBox(from, { x: 80, y: 96 }, { minimum: 16, usual }), { x: 80, y: 80, w: 16, h: 16 });
});

test('the click is measured to the snapped end of the drag', () => {
  assert.deepEqual(drawnBox(from, { x: 91, y: 91 }, { minimum: 8, usual }), { x: 80, y: 80, w: 240, h: 160 });
  assert.deepEqual(drawnBox(from, { x: 92, y: 80 }, { minimum: 8, usual }), { x: 80, y: 80, w: 16, h: 8 });
  assert.deepEqual(drawnBox(from, { x: 80, y: 92 }, { minimum: 16, usual }), { x: 80, y: 80, w: 16, h: 16 });
});

test('a drag spans the box between its ends, the last one snapped, whatever its direction', () => {
  assert.deepEqual(spannedBox(from, { x: 123, y: 101 }), { x: 80, y: 80, w: 40, h: 24 });
  assert.deepEqual(spannedBox(from, { x: 37, y: 43 }), { x: 40, y: 40, w: 40, h: 40 });
  assert.deepEqual(spannedBox(from, { x: 83, y: 81 }), { x: 80, y: 80, w: 0, h: 0 });
});

test('the end of a drag is snapped, and a drag up and left starts the box at its end', () => {
  assert.deepEqual(drawnBox(from, { x: 37, y: 43 }, { minimum: 8, usual }), { x: 40, y: 40, w: 40, h: 40 });
});

test('a click snapped back from a short drag starts the box at the smaller point', () => {
  assert.deepEqual(drawnBox(from, { x: 71, y: 71 }, { minimum: 8, usual }), { x: 72, y: 72, w: 240, h: 160 });
});

test('a zone holds the nodes inside it, edges included, never itself', () => {
  const zone = { id: 'z', x: 80, y: 80, w: 160, h: 80 };
  const nodes = [
    zone,
    { id: 'whole', x: 80, y: 80, w: 160, h: 80 },
    { id: 'left', x: 72, y: 80, w: 8, h: 8 },
    { id: 'top', x: 80, y: 72, w: 8, h: 8 },
    { id: 'right', x: 240, y: 80, w: 8, h: 8 },
    { id: 'bottom', x: 80, y: 160, w: 8, h: 8 },
    { id: 'inside', x: 96, y: 96, w: 8, h: 8 },
  ];
  assert.deepEqual(heldBy(zone, nodes).map((node) => node.id), ['whole', 'inside']);
});

test('an item is drawn above the others, or under them, in a new list', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(reordered(items, items[1]!, 'front').map((item) => item.id), ['a', 'c', 'b']);
  assert.deepEqual(reordered(items, items[1]!, 'back').map((item) => item.id), ['b', 'a', 'c']);
  assert.deepEqual(items.map((item) => item.id), ['a', 'b', 'c']);
});

test('an arrow key moves by one unit, or by a grid step', () => {
  assert.deepEqual(nudged({ x: 10, y: 20 }, [-1, 0], false), { x: 9, y: 20 });
  assert.deepEqual(nudged({ x: 10, y: 20 }, [0, 1], true), { x: 10, y: 28 });
});

test('a copy takes another id and is put further, its other fields and their order kept', () => {
  const item = { id: 'a', x: 1, y: 2, note: 'n' };
  assert.equal(JSON.stringify(offsetCopy(item, 'b', 16)), '{"id":"b","x":17,"y":18,"note":"n"}');
  assert.equal(item.x, 1);
});

test('the number of a note is held 10 inside the right and top sides of the board, and nowhere else', () => {
  assert.deepEqual(markPlace(400, 390, 10), { x: 390, y: 10 });
  assert.deepEqual(markPlace(400, 391, 9), { x: 390, y: 10 });
  assert.deepEqual(markPlace(400, 0, 500), { x: 0, y: 500 });
});
