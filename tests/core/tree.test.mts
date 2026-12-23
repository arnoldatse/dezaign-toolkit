// Rules of the helpers of paths and keys (toolkit/tools/core/tree.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designError } from './helpers/refused.mts';
import type { DesignError } from '../../dist/toolkit/tools/core/errors.mjs';
import { inside, moved, newlineOf, parsedJson, sortedKeys, withoutMarkupComments } from '../../dist/toolkit/tools/core/tree.mjs';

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

test('parsedJson: the value of a JSON text', () => {
  assert.deepEqual(parsedJson('a.json', '{"a":[1,"b"],"c":null}'), { a: [1, 'b'], c: null });
  assert.equal(parsedJson('a.json', 'null'), null);
});

test('parsedJson: a text that is not JSON is `file-not-json`, with the path given and nothing of the text', () => {
  const damaged = [
    ['design.json', '{"delivery":{"repository":"https://ana:s3cr3t@git.exa'],
    ['package.json', '{"repository": s3cr3t@git.example.test}'],
  ] as [string, string][];
  assert.equal(damaged.length, 2);
  for (const [path, text] of damaged) {
    assert.throws(() => parsedJson(path, text), (error) => {
      designError(error, 'file-not-json', `${path} is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.`, { path });
      assert.equal(`${(error as DesignError).message} ${JSON.stringify((error as DesignError).params)}`.includes('s3cr3t'), false);
      assert.equal((error as Error).cause instanceof SyntaxError, true);
      return true;
    });
  }
});

test('parsedJson: a failure that is not a SyntaxError is thrown as it is', () => {
  const failure = new RangeError('no text');
  const text = { toString: () => { throw failure; } };
  // @ts-expect-error: a text that is an object whose conversion fails
  assert.throws(() => parsedJson('a.json', text), (error) => error === failure);
});
