// Rules of the themes (toolkit/tools/core/themes.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as t from '../../toolkit/tools/core/themes.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('declarations are read in order, trimmed', () => {
  assert.deepEqual(t.declarations(':root {\n  --a: 1px;\n  --b : red ;\n  color: blue;\n}'), [{ name: '--a', value: '1px' }, { name: '--b', value: 'red' }]);
});

test('names, values and ids are checked', () => {
  t.checkName('--a-b');
  refused(() => t.checkName('a'), 'token-name', 'Not a token name: a');
  assert.equal(t.checkValue(' red '), 'red');
  assert.equal(t.checkValue('', true), '');
  refused(() => t.checkValue(''), 'token-value', 'Not an acceptable value: ');
  refused(() => t.checkValue('a;b'), 'token-value', 'Not an acceptable value: a;b');
  t.checkThemeId('dark-2');
  refused(() => t.checkThemeId('Dark'), 'theme-id', 'A theme id is lowercase letters, digits and dashes');
});

test('themes and spaces must be known, a new theme must be new', () => {
  const config = { themes: [{ id: 'dark' }], spaces: [{ id: 'client' }] };
  t.knownTheme(config, 'base');
  t.knownTheme(config, 'dark');
  refused(() => t.knownTheme(config, 'x'), 'theme-unknown', 'No theme x');
  refused(() => t.checkNewTheme(config, 'dark'), 'theme-exists', 'The theme dark exists');
  refused(() => t.checkNewTheme(config, 'base'), 'theme-exists', 'The theme base exists');
  t.knownSpace(config, 'client');
  refused(() => t.knownSpace(config, 'admin'), 'space-unknown', 'No space admin');
});

test('a shared token is changed, added to a theme, or refused in the base when missing', () => {
  assert.equal(t.setSharedToken(':root {\n  --a: 1;\n}\n', 'base', '--a', '2'), ':root {\n  --a: 2;\n}\n');
  assert.equal(t.setSharedToken(":root[data-theme='d'] {\n  --a: 1;\n}\n", 'd', '--b', '3'), ":root[data-theme='d'] {\n  --a: 1;\n  --b: 3;\n}\n");
  refused(() => t.setSharedToken(':root {\n}\n', 'base', '--b', '3'), 'token-missing', 'No token --b in tokens.css: add it there first');
});

test('a space token needs a token of the chain, and is set or removed', () => {
  t.checkTokenInChain([':root {\n  --a: 1;\n}'], '--a', 'client');
  refused(() => t.checkTokenInChain([''], '--a', 'client'), 'token-not-in-chain', 'No token --a in the tokens of client: add it in a tokens.css first');
  const sheet = t.newSpaceSheet('client', 'base');
  assert.equal(sheet, '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n:root {\n}\n');
  const set = t.setSpaceToken(sheet, '--a', '2');
  assert.equal(set, '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n:root {\n  --a: 2;\n}\n');
  assert.equal(t.setSpaceToken(set, '--a', '3').includes('--a: 3;'), true);
  assert.equal(t.setSpaceToken(set, '--a', ''), sheet);
  assert.equal(t.newSpaceSheet('client', 'dark').includes(":root[data-theme='dark'] {"), true);
});

test('a new theme copies the base values, overridden by its source', () => {
  assert.equal(t.newThemeSheet('dark', 'Dark', 'base', ':root {\n  --a: 1;\n  --b: 2;\n}', ''),
    '/* Theme "Dark", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme=\'dark\'] {\n  --a: 1;\n  --b: 2;\n}\n');
  assert.equal(t.newThemeSheet('x', '', 'dark', ':root {\n  --a: 1;\n}', ':root {\n  --a: 9;\n}').includes('--a: 9;'), true);
});
