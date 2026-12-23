// Rules of the texts (toolkit/tools/core/texts.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkKey, formsOf, checkValue, checkPlaceholders, serializeDictionary, usePattern, mayUseTexts } from '../../dist/toolkit/tools/core/texts.mjs';
import { refused } from './helpers/refused.mts';

test('a key has at least two dotted parts of word characters', () => {
  assert.equal(checkKey('home.title'), 'home.title');
  assert.equal(checkKey('a-b.c_d.e'), 'a-b.c_d.e');
  refused(() => checkKey('title'), 'text-key', 'Not a text key: title', { key: 'title' });
  refused(() => checkKey(undefined), 'text-key', 'Not a text key: undefined', { key: undefined });
  refused(() => checkKey('a..b'), 'text-key', 'Not a text key: a..b', { key: 'a..b' });
});

test('a key stands for itself, or for its plural forms in order, else it is unknown', () => {
  assert.deepEqual(formsOf('a.b', new Set(['a.b', 'a.b.one'])), ['a.b']);
  assert.deepEqual(formsOf('a.n', new Set(['a.n.other', 'a.n.one', 'a.n.zero', 'a.n.x'])), ['a.n.zero', 'a.n.one', 'a.n.other']);
  refused(() => formsOf('a.z', new Set(['a.b'])), 'text-unknown', 'Unknown text key: a.z', { key: 'a.z' });
});

test('a value is kept as written; not empty, at most 2000 characters, no control character but tab and newline', () => {
  const message = 'A text cannot be empty, longer than 2000 characters, or hold control characters';
  assert.equal(checkValue(' Hi '), ' Hi ');
  assert.equal(checkValue('x'.repeat(2000)).length, 2000);
  assert.equal(checkValue('a\tb\nc'), 'a\tb\nc');
  for (const bad of ['  ', '', undefined, 'x'.repeat(2001), 'a\u0000b', 'a\u0008b', 'a\u000bb', 'a\u001fb', 'a\rb']) refused(() => checkValue(bad), 'text-value', message);
});

test('placeholders: none unknown, none lost, except that a plural form may lose them', () => {
  checkPlaceholders('a.b', 'Hi {name}', 'Hello {name}');
  checkPlaceholders('a.b', 'No placeholder', undefined);
  checkPlaceholders('a.n.one', 'One item', '{count} items');
  checkPlaceholders('a.b', '{b} {a}', '{a} {b}');
  refused(() => checkPlaceholders('a.b', 'Hi', 'Hello {name}'), 'text-placeholders', 'The placeholders must stay {name}', { expected: ['name'], unknown: [] });
  refused(() => checkPlaceholders('a.b', 'Hi {name} {x}', 'Hello {name}'), 'text-placeholders', 'The placeholders must stay {name} (unknown: {x})', { expected: ['name'], unknown: ['x'] });
  refused(() => checkPlaceholders('a.b', 'Hi', 'Hello {b} {a}'), 'text-placeholders', 'The placeholders must stay {a}, {b}', { expected: ['a', 'b'], unknown: [] });
  refused(() => checkPlaceholders('a.b', 'Hi {x}', undefined), 'text-placeholders', 'The placeholders must stay {} (unknown: {x})', { expected: [], unknown: ['x'] });
  refused(() => checkPlaceholders('a.n.other', '{x} items', '{count} items'), 'text-placeholders', 'The placeholders must stay {count} (unknown: {x})', { expected: ['count'], unknown: ['x'] });
});

test('the dictionary is written with sorted keys, the new value in place of an old one, and the file newline', () => {
  assert.equal(serializeDictionary({ 'b.k': '2' }, 'a.k', '1', '\r\n'), '{\r\n  "a.k": "1",\r\n  "b.k": "2"\r\n}\r\n');
  assert.equal(serializeDictionary({ 'a.k': 'old', 'b.k': '2' }, 'a.k', 'new', '\n'), '{\n  "a.k": "new",\n  "b.k": "2"\n}\n');
  assert.equal(serializeDictionary({}, 'a.k', '1', '\n'), '{\n  "a.k": "1"\n}\n');
});

test('a key is found as a whole name only', () => {
  const found = (key: string, source: string) => usePattern(key).test(source);
  assert.deepEqual([found('a.b', 't("a.b")'), found('a.b', 'a.b'), found('a.b', 'a.bc'), found('a.b', 'a.b.c'), found('a.b', 'axb'), found('a.b', 'x.a.b'), found('a.b', '-a.b'), found('a.b', 'a.b-c'), found('a.b', 'a.b.')], [true, true, false, false, false, false, false, false, true]);
});

test('only the scripts and markup of pages and components may use texts', () => {
  assert.deepEqual(['pages/home/page.js', 'client/components/x/x.html', 'pages/home/page.css', 'screenshots/pages/a.js', 'lib/x.js', 'components/x/x.js'].map(mayUseTexts), [true, true, false, false, false, true]);
  assert.deepEqual(['components/x/x.ts', 'client/pages/home/data.ts', 'lib/x.ts', 'screenshots/pages/a.ts', 'i18n/en.ts', 'components/x/x.d.ts'].map(mayUseTexts), [true, true, false, false, false, false]);
});

test('an array of one key is not a key (DT-51)', () => {
  refused(() => checkKey(['a.b']), 'text-key', 'Not a text key: a.b', { key: ['a.b'] });
});
