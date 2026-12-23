// The cut of a text that never leaves half an emoji (DT-72).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cut } from '../../dist/toolkit/lib/core/cut.js';

test('a text is cut to the units given; a pair is kept whole or left out', () => {
  assert.deepEqual([cut('abc', 2), cut('ab', 5), cut('a\u{1F600}', 2), cut('a\u{1F600}', 3), cut('a\uD83D'), cut('a\u{1F600}b'), cut('', 0)], ['ab', 'ab', 'a', 'a\u{1F600}', 'a', 'a\u{1F600}b', '']);
});
