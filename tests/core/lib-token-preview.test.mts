// How the spec page shows a token (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { previewOf, shownValue } from '../../dist/toolkit/lib/core/token-preview.js';

test('a length that resolves to another text shows both', () => {
  assert.equal(shownValue('1rem', 'length', '16px', 'space'), '1rem = 16px');
  assert.equal(shownValue('1rem', 'length', '16px', undefined), '1rem = 16px');
});

test('else the value as written: same text, not a length, or a group of colors', () => {
  assert.equal(shownValue('16px', 'length', '16px', 'space'), '16px');
  assert.equal(shownValue('#000', 'color', '0px', 'shape'), '#000');
  assert.equal(shownValue('1rem', 'length', '16px', 'color'), '1rem');
});

test('a color and a space, whatever the name', () => {
  assert.deepEqual(previewOf('--any', 'color'), { kind: 'swatch', property: 'background' });
  assert.deepEqual(previewOf('--any', 'space'), { kind: 'bar', property: 'width' });
});

test('the samples of type and shape, by the start of the name', () => {
  assert.deepEqual(previewOf('--font-size-md', 'type'), { kind: 'sample', property: 'font-size' });
  assert.deepEqual(previewOf('--font-weight-bold', 'type'), { kind: 'sample', property: 'font-weight' });
  assert.deepEqual(previewOf('--font-family-base', 'type'), { kind: 'sample', property: 'font-family' });
  assert.deepEqual(previewOf('--radius-sm', 'shape'), { kind: 'shape', property: 'border-radius' });
  assert.deepEqual(previewOf('--shadow-sm', 'shape'), { kind: 'shape', property: 'box-shadow' });
});

test('no sample for another name or group', () => {
  assert.equal(previewOf('--line-height', 'type'), null);
  assert.equal(previewOf('--radius-sm', 'type'), null);
  assert.equal(previewOf('--font-size-md', 'shape'), null);
  assert.equal(previewOf('--font-weight-bold', 'shape'), null);
  assert.equal(previewOf('--font-family-base', 'shape'), null);
  assert.equal(previewOf('--shadow-sm', 'type'), null);
  assert.equal(previewOf('--border', 'shape'), null);
  assert.equal(previewOf('--radius-sm', undefined), null);
});
