// Rules of the themes (toolkit/tools/core/themes.mts): exact literals observed from 0.1.x, except the values
// holding `$`, written as typed since DT-30.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as t from '../../dist/toolkit/tools/core/themes.mjs';
import { refused } from './helpers/refused.mjs';

test('declarations are read in order, trimmed, only custom properties at the start of a line', () => {
  assert.deepEqual(t.declarations(':root {\n  --a: 1px;\n  --b : red ;\n  color: blue;\n}'), [{ name: '--a', value: '1px' }, { name: '--b', value: 'red' }]);
  assert.deepEqual(t.declarations(':root { --a: 1; }'), []);
});

test('names, values and ids are checked', () => {
  t.checkName('--a-b');
  for (const name of ['a', '--', '-a', undefined]) refused(() => t.checkName(name), 'token-name', `Not a token name: ${name}`, { name });
  assert.deepEqual([t.checkValue(' red '), t.checkValue('', true), t.checkValue(undefined, true), t.checkValue('x'.repeat(300)).length], ['red', '', '', 300]);
  refused(() => t.checkValue(''), 'token-value', 'Not an acceptable value: ', { value: '' });
  refused(() => t.checkValue('a;b'), 'token-value', 'Not an acceptable value: a;b', { value: 'a;b' });
  refused(() => t.checkValue('x'.repeat(301), true), 'token-value', `Not an acceptable value: ${'x'.repeat(301)}`, { value: 'x'.repeat(301) });
  t.checkThemeId('dark-2');
  t.checkThemeId(`a${'b'.repeat(40)}`);
  const message = 'A theme id is lowercase letters, digits and dashes';
  for (const id of ['Dark', '2dark', `a${'b'.repeat(41)}`, '', undefined]) refused(() => t.checkThemeId(id), 'theme-id', message);
});

test('themes and spaces must be listed, a new theme must be new, with or without the optional lists', () => {
  const config = { themes: [{ id: 'dark' }], spaces: [{ id: 'client' }] };
  t.knownTheme(config, 'base');
  t.knownTheme(config, 'dark');
  refused(() => t.knownTheme(config, 'x'), 'theme-unknown', 'No theme x', { theme: 'x' });
  refused(() => t.knownTheme({}, 'x'), 'theme-unknown', 'No theme x', { theme: 'x' });
  t.checkNewTheme({}, 'dark');
  refused(() => t.checkNewTheme(config, 'dark'), 'theme-exists', 'The theme dark exists', { id: 'dark' });
  refused(() => t.checkNewTheme(config, 'base'), 'theme-exists', 'The theme base exists', { id: 'base' });
  t.checkListedSpace(config, 'client');
  refused(() => t.checkListedSpace(config, 'admin'), 'space-unknown', 'No space admin', { space: 'admin' });
  refused(() => t.checkListedSpace({}, 'admin'), 'space-unknown', 'No space admin', { space: 'admin' });
});

test('a shared token is changed, added to a theme (with the newline of the file), refused in the base when missing', () => {
  assert.equal(t.setSharedToken(':root {\n  --a: 1;\n}\n', 'base', '--a', ' 2 '), ':root {\n  --a: 2;\n}\n');
  assert.equal(t.setSharedToken(":root[data-theme='d'] {\n  --a: 1;\n}\n", 'd', '--b', '3'), ":root[data-theme='d'] {\n  --a: 1;\n  --b: 3;\n}\n");
  assert.equal(t.setSharedToken(":root[data-theme='d'] {\r\n  --a: 1;\r\n}\r\n", 'd', '--b', '3'), ":root[data-theme='d'] {\r\n  --a: 1;\r\n  --b: 3;\r\n}\r\n");
  refused(() => t.setSharedToken(':root {\n}\n', 'base', '--b', '3'), 'token-missing', 'No token --b in tokens.css: add it there first', { name: '--b' });
});

test('a non-string value is a TypeError exactly where 0.1.x trimmed it (when it writes), not before', () => {
  assert.throws(() => t.setSharedToken(':root {\n  --a: 1;\n}\n', 'base', '--a', 12), { name: 'TypeError', message: 'value.trim is not a function' });
  assert.throws(() => t.setSharedToken(":root[data-theme='d'] {\n}\n", 'd', '--a', 12), { name: 'TypeError', message: 'value.trim is not a function' });
  refused(() => t.setSharedToken(':root {\n}\n', 'base', '--b', 12), 'token-missing', 'No token --b in tokens.css: add it there first', { name: '--b' });
});

test('a value holding the patterns of String.replace is written as typed, changed or added, shared or of a space', () => {
  for (const value of ['$&', '$`', "$'", '$1', '$$']) {
    const sheet = ':root {\n  --a: 1;\n}\n';
    const changed = `:root {\n  --a: ${value};\n}\n`;
    const added = `:root {\n  --a: 1;\n  --b: ${value};\n}\n`;
    assert.equal(t.setSharedToken(sheet, 'base', '--a', value), changed, value);
    assert.equal(t.setSharedToken(sheet, 'd', '--b', value), added, value);
    assert.equal(t.setSpaceToken(sheet, '--a', value), changed, value);
    assert.equal(t.setSpaceToken(sheet, '--b', value), added, value);
  }
});

test('only the line that starts with the token is changed or removed, its start kept as written (not a comment, not a longer name)', () => {
  const sheet = ':root {\n  /* --a: 0; */\n  --x--a: 0;\n\t--a :1;\n  --b: 2;\n}\n';
  const changed = ':root {\n  /* --a: 0; */\n  --x--a: 0;\n\t--a :9;\n  --b: 2;\n}\n';
  assert.equal(t.setSharedToken(sheet, 'base', '--a', '9'), changed);
  assert.equal(t.setSpaceToken(sheet, '--a', '9'), changed);
  assert.equal(t.setSpaceToken(sheet, '--a', ''), ':root {\n  /* --a: 0; */\n  --x--a: 0;\n  --b: 2;\n}\n');
});

test('a space token needs a token of the chain', () => {
  t.checkTokenInChain([':root {\n  --a: 1;\n}'], '--a', 'client');
  t.checkTokenInChain(['', ':root {\n  --a: 1;\n}'], '--a', 'client');
  refused(() => t.checkTokenInChain([''], '--a', 'client'), 'token-not-in-chain', 'No token --a in the tokens of client: add it in a tokens.css first', { name: '--a', space: 'client' });
  refused(() => t.checkTokenInChain([':root {\n  --b: 1;\n}'], '--a', 'client'), 'token-not-in-chain', 'No token --a in the tokens of client: add it in a tokens.css first', { name: '--a', space: 'client' });
});

test('a space stylesheet starts empty, gets its own value, changes it, or loses it', () => {
  const sheet = t.newSpaceSheet('client', 'base');
  const head = '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n';
  assert.equal(sheet, `${head}:root {\n}\n`);
  assert.equal(t.newSpaceSheet('client', 'dark'), "/* The values of the space client in the theme dark: they replace the inherited ones. Edited on the themes page. */\n:root[data-theme='dark'] {\n}\n");
  const set = t.setSpaceToken(sheet, '--a', '2');
  assert.equal(set, `${head}:root {\n  --a: 2;\n}\n`);
  assert.equal(t.setSpaceToken(set, '--a', '3'), `${head}:root {\n  --a: 3;\n}\n`);
  assert.equal(t.setSpaceToken(set, '--a', ''), sheet);
  assert.equal(t.setSpaceToken(sheet, '--a', ''), sheet);
  assert.equal(t.setSpaceToken(`${head}:root {\r\n  --a: 2;\r\n}\r\n`, '--a', ''), `${head}:root {\r}\r\n`); // quirk of 0.1.x, kept: removing eats the line's \n
});

test('a new theme copies the base values, overridden by its source, and names itself by its title (else its id)', () => {
  const base = ':root {\n  --a: 1;\n  --b: 2;\n}';
  assert.equal(t.newThemeSheet('dark', 'Dark', 'base', base, ''), "/* Theme \"Dark\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='dark'] {\n  --a: 1;\n  --b: 2;\n}\n");
  assert.equal(t.newThemeSheet('x', '', 'dark', ':root {\n  --a: 1;\n}', ':root {\n  --a: 9;\n}'), "/* Theme \"x\", copied from dark. Edited on the themes page (/themes/). */\n:root[data-theme='x'] {\n  --a: 9;\n}\n");
  assert.equal(t.newThemeSheet('y', 'a */ b', 'base', ':root {\n  --a: 1;\n}', ''), "/* Theme \"a  b\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='y'] {\n  --a: 1;\n}\n");
  assert.equal(t.newThemeSheet('z', 'Z', 'base', ':root {\n  --a: 1;\n}', ':root {\n  --a: 9;\n}'), "/* Theme \"Z\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='z'] {\n  --a: 1;\n}\n");
});

test('addTheme lists the theme with its title cut at 60 characters (the id when none) and returns the title as given', () => {
  const config = { themes: [{ id: 'dark', title: 'Dark' }] };
  assert.deepEqual(t.addTheme(config, 'sea', 'x'.repeat(61)), { id: 'sea', title: 'x'.repeat(61) });
  assert.deepEqual(t.addTheme(config, 'sky', 'y'.repeat(60)), { id: 'sky', title: 'y'.repeat(60) });
  assert.deepEqual(t.addTheme(config, 'sun', ''), { id: 'sun', title: 'sun' });
  assert.deepEqual(config.themes, [{ id: 'dark', title: 'Dark' }, { id: 'sea', title: 'x'.repeat(60) }, { id: 'sky', title: 'y'.repeat(60) }, { id: 'sun', title: 'sun' }]);
  const empty = {};
  assert.deepEqual(t.addTheme(empty, 'dark', undefined), { id: 'dark', title: 'dark' });
  assert.deepEqual(empty, { themes: [{ id: 'dark', title: 'dark' }] });
});

test('a declaration with no space after its colon is read', () => {
  assert.deepEqual(t.declarations('/* --c: 3; */\n  --d:4px;'), [{ name: '--d', value: '4px' }]);
});
