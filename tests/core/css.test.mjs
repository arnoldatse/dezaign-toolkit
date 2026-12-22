// The CSS value that edits accept (toolkit/tools/core/css.mts): one to 300 characters, none of ; { } < > \
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSS_VALUE } from '../../dist/toolkit/tools/core/css.mjs';

test('the limits and the refused characters', () => {
  assert.deepEqual([CSS_VALUE.test('x'), CSS_VALUE.test('x'.repeat(300)), CSS_VALUE.test('x'.repeat(301)), CSS_VALUE.test('')], [true, true, false, false]);
  for (const bad of [';', '{', '}', '<', '>', '\\']) assert.equal(CSS_VALUE.test(`a${bad}b`), false, bad);
});
