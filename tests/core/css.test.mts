// The CSS value that edits accept (toolkit/tools/core/css.mts): one to 300 characters, none of ; { } < > \, and every
// quote, comment and bracket closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCssValue } from '../../dist/toolkit/tools/core/css.mjs';

test('the limits and the refused characters', () => {
  assert.deepEqual([isCssValue('x'), isCssValue('x'.repeat(300)), isCssValue('x'.repeat(301)), isCssValue('')], [true, true, false, false]);
  for (const bad of [';', '{', '}', '<', '>', '\\']) assert.equal(isCssValue(`a${bad}b`), false, bad);
});

test('a value is acceptable only when it also closes what it opens', () => {
  assert.equal(isCssValue('calc(1px + 2px)'), true);
  for (const value of ['calc(1px', '/* x', '#url(/*)']) assert.equal(isCssValue(value), false, value);
});

test('a value with a NUL is refused', () => {
  for (const value of ['a\u0000b', '\u0000url(/*)']) assert.equal(isCssValue(value), false, value);
});
