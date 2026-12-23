// Rules of the helpers of paths and keys (toolkit/tools/core/tree.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inside, moved, newlineOf, sortedKeys, withoutMarkupComments } from '../../dist/toolkit/tools/core/tree.mjs';

test('inside: the folder itself or under it, not a sibling that starts with the same letters', () => {
  assert.deepEqual([inside('a', 'a'), inside('a/b', 'a'), inside('a/b/c', 'a/b'), inside('ab', 'a'), inside('b', 'a'), inside('a', 'a/b')], [true, true, true, false, false, false]);
});

test('moved: a path under the source follows it, another stays', () => {
  assert.equal(moved('a/b/c', 'a/b', 'x'), 'x/c');
  assert.equal(moved('a/b', 'a/b', 'x/y'), 'x/y');
  assert.equal(moved('z', 'a', 'x'), 'z');
});

test('sortedKeys: keys in alphabetical order, values kept', () => {
  const sorted = sortedKeys({ b: 1, a: 2, c: 3 });
  assert.deepEqual(Object.entries(sorted), [['a', 2], ['b', 1], ['c', 3]]);
});

test('newlineOf: CRLF when the text holds one (anywhere), else LF', () => {
  assert.deepEqual([newlineOf('a\r\nb'), newlineOf('a\nb\r\n'), newlineOf('a\nb'), newlineOf('a\rb'), newlineOf('')], ['\r\n', '\r\n', '\n', '\n', '\n']);
});

test('withoutMarkupComments: each closed comment goes, one that is not closed stays, in linear time', () => {
  assert.deepEqual(['a<!-- x -->b<!--\ny\n-->c', 'a<!-->x-->b', 'a<!-- open', 'a<!---->b<!-- c', ''].map(withoutMarkupComments), ['abc', 'ab', 'a<!-- open', 'ab<!-- c', '']);
  const open = '<!--'.repeat(100_000);
  const start = performance.now();
  assert.equal(withoutMarkupComments(open), open);
  assert.equal(performance.now() - start < 1000, true);
});
