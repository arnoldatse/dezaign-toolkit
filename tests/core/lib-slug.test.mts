// The slug of the folders, the spaces and the themes (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { slug } from '../../dist/toolkit/lib/core/slug.js';

test('lower case, every run of other characters one dash, none at the ends', () => {
  assert.equal(slug('  My New  Space! '), 'my-new-space');
  assert.equal(slug('a_b/c.d'), 'a-b-c-d');
  assert.equal(slug('--Version 2--'), 'version-2');
});

test('accents are removed, composed or decomposed', () => {
  assert.equal(slug('\u00c9t\u00e9 Fran\u00e7ais'), 'ete-francais');
  assert.equal(slug('E\u0301te\u0301 c\u0327a'), 'ete-ca');
});

test('both ends of the range of the combining marks are removed, the character after it is not', () => {
  assert.equal(slug('a\u0300b\u036fc'), 'abc');
  assert.equal(slug('a\u0370b'), 'a-b');
});

test('it may be empty', () => {
  assert.equal(slug(''), '');
  assert.equal(slug('!!!'), '');
  assert.equal(slug('\u65e5\u672c'), '');
});
