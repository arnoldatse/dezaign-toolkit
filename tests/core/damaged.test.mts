// A damaged text (U+FFFD: what was read is not UTF-8) never replaces a saved one that is not damaged (DT-72).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNotDamaged, isDamaged } from '../../dist/toolkit/tools/core/damaged.mjs';
import { refused } from './helpers/refused.mts';

test('a text is damaged when it holds U+FFFD anywhere', () => {
  assert.deepEqual(['\uFFFD', 'a\uFFFDb', 'é ? \u{1F600}', ''].map(isDamaged), [true, true, false, false]);
});

test('a damaged text is refused over a value that is not damaged, an empty one included', () => {
  for (const current of ['Été', '', 42]) {
    refused(() => checkNotDamaged('documents/a.md', 'x\uFFFD', current), 'text-damaged', 'The new text for documents/a.md holds damaged characters (U+FFFD) and the saved one does not: reload the page, then make your changes again', { path: 'documents/a.md' });
  }
});

test('it passes where there is no value to replace, where the value holds the character already, and when the new text is sound', () => {
  assert.doesNotThrow(() => {
    checkNotDamaged('a', '\uFFFD', null);
    checkNotDamaged('a', '\uFFFD', undefined);
    checkNotDamaged('a', '\uFFFD', '\uFFFD old');
    checkNotDamaged('a', 'sound', '\uFFFD');
  });
});
