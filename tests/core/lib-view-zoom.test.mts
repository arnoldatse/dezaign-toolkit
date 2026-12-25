// The view of the board's canvas: its zoom around a point, its steps, fitting everything (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAG_DISTANCE, KEY_FACTOR, PAN_KEYS, WHEEL_FACTOR, ZOOM_KEYS, ZOOM_LIMITS, ZOOM_STEPS, fitView, nextStep, restoredView, wheelZoom, zoomAround, zoomLabel } from '../../dist/toolkit/lib/core/view-zoom.js';

test('the constants of the canvas, frozen', () => {
  assert.deepEqual(ZOOM_LIMITS, { min: 0.1, max: 4 });
  assert.deepEqual(ZOOM_STEPS, [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]);
  assert.deepEqual(PAN_KEYS, { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] });
  assert.deepEqual(ZOOM_KEYS, { in: ['+', '='], out: ['-'], fit: ['0'] });
  assert.equal(WHEEL_FACTOR, 1.1);
  assert.equal(KEY_FACTOR, 1.2);
  assert.equal(DRAG_DISTANCE, 5);
  for (const constant of [ZOOM_LIMITS, ZOOM_STEPS, PAN_KEYS, ...Object.values(PAN_KEYS), ZOOM_KEYS, ...Object.values(ZOOM_KEYS)]) assert.equal(Object.isFrozen(constant), true);
});

test('the view kept is taken when its zoom is a number, the same object', () => {
  const saved = { x: 5, y: 6, zoom: 2 };
  assert.equal(restoredView(saved), saved);
  assert.deepEqual(restoredView(null), { x: 0, y: 0, zoom: 1 });
  assert.deepEqual(restoredView({ x: 5, y: 6, zoom: NaN }), { x: 0, y: 0, zoom: 1 });
  assert.deepEqual(restoredView(JSON.parse('{"x":5,"y":6,"zoom":"2"}')), { x: 0, y: 0, zoom: 1 });
});

test('zooming keeps the point where it is, within the limits, without changing the view given', () => {
  const view = { x: 10, y: 20, zoom: 1 };
  assert.deepEqual(zoomAround(view, 2, 100, 50, ZOOM_LIMITS), { x: -80, y: -10, zoom: 2 });
  assert.deepEqual(zoomAround(view, 10, 100, 50, ZOOM_LIMITS), { x: -260, y: -70, zoom: 4 });
  assert.deepEqual(zoomAround(view, 0.01, 100, 50, ZOOM_LIMITS), { x: 91, y: 47, zoom: 0.1 });
  assert.deepEqual(view, { x: 10, y: 20, zoom: 1 });
});

test('zooming from a zoom other than 100 %', () => {
  assert.deepEqual(zoomAround({ x: 10, y: 20, zoom: 2 }, 1, 100, 50, ZOOM_LIMITS), { x: 55, y: 35, zoom: 1 });
  assert.equal(wheelZoom(2, -100), 2.2);
});

test('the next step above or below, the zoom itself at an end', () => {
  assert.equal(nextStep(ZOOM_STEPS, 1, 1), 1.5);
  assert.equal(nextStep(ZOOM_STEPS, 1, -1), 0.75);
  assert.equal(nextStep(ZOOM_STEPS, 4, 1), 4);
  assert.equal(nextStep(ZOOM_STEPS, 0.1, -1), 0.1);
});

test('a step within a thousandth of the zoom counts as the zoom', () => {
  assert.equal(nextStep(ZOOM_STEPS, 0.9995, 1), 1.5);
  assert.equal(nextStep(ZOOM_STEPS, 0.998, 1), 1);
  assert.equal(nextStep(ZOOM_STEPS, 1.0005, -1), 0.75);
  assert.equal(nextStep(ZOOM_STEPS, 1.002, -1), 1);
});

test('the wheel zooms in upwards, out otherwise', () => {
  assert.equal(wheelZoom(1, -100), 1.1);
  assert.equal(wheelZoom(1, 100), 0.9090909090909091);
  assert.equal(wheelZoom(1, 0), 0.9090909090909091);
});

test('fit centres the plane, never above 100 %', () => {
  assert.deepEqual(fitView({ width: 1032, height: 532 }, { width: 2000, height: 1000 }, 0.1), { x: 16, y: 16, zoom: 0.5 });
  assert.deepEqual(fitView({ width: 1032, height: 532 }, { width: 100, height: 100 }, 0.1), { x: 466, y: 16, zoom: 1 });
});

test('fit by the height when it is the narrower side', () => {
  assert.deepEqual(fitView({ width: 1032, height: 532 }, { width: 1000, height: 2000 }, 0.1), { x: 391, y: 16, zoom: 0.25 });
});

test('fit below the minimum holds the zoom, the plane placed for the zoom that would show all of it', () => {
  assert.deepEqual(fitView({ width: 1032, height: 532 }, { width: 20000, height: 1000 }, 0.1), { x: 16, y: 16, zoom: 0.1 });
});

test('a zoom is shown as a whole percentage', () => {
  assert.equal(zoomLabel(1), '100%');
  assert.equal(zoomLabel(0.125), '13%');
});
