// The place of the moved toolbar (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrowMove, KEY_STEP, LARGE_KEY_STEP, menuShift, MOVE_DISTANCE, PLACE_MARGIN, placeInside } from '../../dist/toolkit/lib/core/toolbar-place.js';

const box = { width: 200, height: 40 };
const view = { width: 1000, height: 600 };

test('the distances', () => {
  assert.deepEqual([PLACE_MARGIN, MOVE_DISTANCE, KEY_STEP, LARGE_KEY_STEP], [8, 4, 16, 64]);
});

test('a place inside the view is kept, rounded', () => {
  assert.deepEqual(placeInside(100.4, 50.6, box, view), { left: 100, top: 51, upper: true });
});

test('a place outside comes back inside the margin, on each side', () => {
  assert.deepEqual(placeInside(-30, -30, box, view), { left: 8, top: 8, upper: true });
  assert.deepEqual(placeInside(5000, 5000, box, view), { left: 792, top: 552, upper: false });
});

test('a box larger than the view starts at the margin', () => {
  assert.deepEqual(placeInside(100, 100, { width: 1200, height: 700 }, view), { left: 8, top: 8, upper: false });
});

test('upper when the middle of the box is above that of the view', () => {
  assert.equal(placeInside(20, 279, box, view).upper, true);
  assert.equal(placeInside(20, 280, box, view).upper, false);
});

test('a menu is moved inside the view', () => {
  assert.equal(menuShift({ left: -12, right: 200 }, 400), 20);
  assert.equal(menuShift({ left: 300, right: 410 }, 400), -18);
  assert.equal(menuShift({ left: -2, right: 395 }, 400), 7);
  assert.equal(menuShift({ left: 20, right: 300 }, 400), 0);
});

test('the arrow keys move by a step, farther with Shift', () => {
  assert.deepEqual(arrowMove('ArrowLeft', false), [-16, 0]);
  assert.deepEqual(arrowMove('ArrowRight', true), [64, 0]);
  assert.deepEqual(arrowMove('ArrowUp', false), [0, -16]);
  assert.deepEqual(arrowMove('ArrowDown', true), [0, 64]);
  assert.equal(arrowMove('Home', false), undefined);
  assert.equal(arrowMove('constructor', false), undefined);
});
