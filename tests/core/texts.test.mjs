// Rules of the texts (toolkit/tools/core/texts.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkKey, formsOf, checkValue, checkPlaceholders, serializeDictionary, usePattern, mayUseTexts } from '../../toolkit/tools/core/texts.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('a key has at least two dotted parts', () => {
  assert.equal(checkKey('home.title'), 'home.title');
  refused(() => checkKey('title'), 'text-key', 'Not a text key: title');
  refused(() => checkKey(undefined), 'text-key', 'Not a text key: undefined');
});

test('a key stands for itself, or for its plural forms, else it is unknown', () => {
  assert.deepEqual(formsOf('a.b', new Set(['a.b', 'a.b.one'])), ['a.b']);
  assert.deepEqual(formsOf('a.n', new Set(['a.n.other', 'a.n.one'])), ['a.n.one', 'a.n.other']);
  refused(() => formsOf('a.z', new Set(['a.b'])), 'text-unknown', 'Unknown text key: a.z');
});

test('a value is not empty, not over 2000 characters, without control characters', () => {
  assert.equal(checkValue('Hi'), 'Hi');
  const message = 'A text cannot be empty, longer than 2000 characters, or hold control characters';
  refused(() => checkValue('  '), 'text-value', message);
  refused(() => checkValue('x'.repeat(2001)), 'text-value', message);
  refused(() => checkValue('a\u0001b'), 'text-value', message);
});

test('placeholders: none unknown, none lost (a plural form may lose one)', () => {
  checkPlaceholders('a.b', 'Hi {name}', 'Hello {name}');
  checkPlaceholders('a.n.one', 'One item', '{count} items');
  refused(() => checkPlaceholders('a.b', 'Hi', 'Hello {name}'), 'text-placeholders', 'The placeholders must stay {name}');
  refused(() => checkPlaceholders('a.b', 'Hi {name} {x}', 'Hello {name}'), 'text-placeholders', 'The placeholders must stay {name} (unknown: {x})');
});

test('the dictionary is written with sorted keys and the file newline', () => {
  assert.equal(serializeDictionary({ 'b.k': '2' }, 'a.k', '1', '\r\n'), '{\r\n  "a.k": "1",\r\n  "b.k": "2"\r\n}\r\n');
});

test('a key is found as a whole name only, in pages and components', () => {
  assert.equal(usePattern('a.b').test('t("a.b")'), true);
  assert.equal(usePattern('a.b').test('a.bc'), false);
  assert.equal(usePattern('a.b').test('a.b.c'), false);
  assert.equal(mayUseTexts('pages/home/page.js'), true);
  assert.equal(mayUseTexts('client/components/x/x.html'), true);
  assert.equal(mayUseTexts('pages/home/page.css'), false);
  assert.equal(mayUseTexts('screenshots/pages/a.js'), false);
});
