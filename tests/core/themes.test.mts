// Rules of the themes (toolkit/tools/core/themes.mts): exact literals observed from 0.1.x, except the values
// holding `$`, written as typed since DT-30, and the writing of CSS since DT-66 (plan 2026-12-22, section 2.7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as t from '../../dist/toolkit/tools/core/themes.mjs';
import { refused } from './helpers/refused.mts';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

const sheetOf = (text: string, theme = 'base', path = 'ui/tokens/tokens.css') => ({ path, theme, text });
const names = (text: string, theme?: string) => t.declarations(sheetOf(text, theme));
const shared = (text: string, theme: string, name: string, value: string) => t.setSharedToken(sheetOf(text, theme), name, value);
const spaced = (text: string, name: string, value: string, theme = 'base') => t.setSpaceToken(sheetOf(text, theme), name, value);
const copy = (id: string, title: unknown, base: string, source?: string, from?: string) => (source === undefined ? t.newThemeSheet(id, title, sheetOf(base)) : t.newThemeSheet(id, title, sheetOf(base), sheetOf(source, from)));

test('declarations are the custom properties of the theme rules, in order, without the spaces around', () => {
  assert.deepEqual(names(':root {\n  --a: 1px;\n  --b : red ;\n  color: blue;\n}'), [{ name: '--a', value: '1px' }, { name: '--b', value: 'red' }]);
  assert.deepEqual(names(':root { --a: 1; }'), [{ name: '--a', value: '1' }]);
  assert.deepEqual(names('--a: 1;\n'), []);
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
  const config = { themes: [{ id: 'dark' }], spaces: [{ id: 'client' }] } as DesignConfig;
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
  assert.equal(shared(':root {\n  --a: 1;\n}\n', 'base', '--a', ' 2 '), ':root {\n  --a: 2;\n}\n');
  assert.equal(shared(":root[data-theme='d'] {\n  --a: 1;\n}\n", 'd', '--b', '3'), ":root[data-theme='d'] {\n  --a: 1;\n  --b: 3;\n}\n");
  assert.equal(shared(":root[data-theme='d'] {\r\n  --a: 1;\r\n}\r\n", 'd', '--b', '3'), ":root[data-theme='d'] {\r\n  --a: 1;\r\n  --b: 3;\r\n}\r\n");
  refused(() => shared(':root {\n}\n', 'base', '--b', '3'), 'token-missing', 'No token --b in the :root rule of tokens.css: add it or move it there first', { name: '--b' });
});

test('a non-string value is a TypeError exactly where 0.1.x trimmed it (when it writes), not before', () => {
  // @ts-expect-error: a value that is a number
  assert.throws(() => shared(':root {\n  --a: 1;\n}\n', 'base', '--a', 12), { name: 'TypeError', message: 'value.trim is not a function' });
  // @ts-expect-error: a value that is a number
  assert.throws(() => shared(":root[data-theme='d'] {\n}\n", 'd', '--a', 12), { name: 'TypeError', message: 'value.trim is not a function' });
  // @ts-expect-error: a value that is a number
  refused(() => shared(':root {\n}\n', 'base', '--b', 12), 'token-missing', 'No token --b in the :root rule of tokens.css: add it or move it there first', { name: '--b' });
});

test('a value holding the patterns of String.replace is written as typed, changed or added, shared or of a space', () => {
  for (const value of ['$&', '$`', "$'", '$1', '$$']) {
    const sheet = ':root {\n  --a: 1;\n}\n';
    const changed = `:root {\n  --a: ${value};\n}\n`;
    const added = `:root {\n  --a: 1;\n  --b: ${value};\n}\n`;
    const themed = ":root[data-theme='d'] {\n  --a: 1;\n}\n";
    assert.equal(shared(sheet, 'base', '--a', value), changed, value);
    assert.equal(shared(themed, 'd', '--b', value), `:root[data-theme='d'] {\n  --a: 1;\n  --b: ${value};\n}\n`, value);
    assert.equal(spaced(sheet, '--a', value), changed, value);
    assert.equal(spaced(sheet, '--b', value), added, value);
  }
});

test('only the declaration of the token is changed or removed, its start kept as written (not a comment, not a longer name)', () => {
  const sheet = ':root {\n  /* --a: 0; */\n  --x--a: 0;\n\t--a :1;\n  --b: 2;\n}\n';
  const changed = ':root {\n  /* --a: 0; */\n  --x--a: 0;\n\t--a :9;\n  --b: 2;\n}\n';
  assert.equal(shared(sheet, 'base', '--a', '9'), changed);
  assert.equal(spaced(sheet, '--a', '9'), changed);
  assert.equal(spaced(sheet, '--a', ''), ':root {\n  /* --a: 0; */\n  --x--a: 0;\n  --b: 2;\n}\n');
});

test('a last token without its semicolon is changed, removed or copied alone: what follows stays', () => {
  const sheet = ':root {\n  --a: 1\n}\n.x {\n  color: red;\n}\n';
  assert.equal(shared(sheet, 'base', '--a', '2'), ':root {\n  --a: 2;\n}\n.x {\n  color: red;\n}\n');
  assert.equal(spaced(sheet, '--a', ''), ':root {\n}\n.x {\n  color: red;\n}\n');
  assert.deepEqual(names(sheet), [{ name: '--a', value: '1' }]);
  assert.equal(copy('d', 'D', sheet), "/* Theme \"D\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='d'] {\n  --a: 1;\n}\n");
});

test('a token also written in a comment over several lines: the declaration changes, not the comment', () => {
  const sheet = ':root {\n  /* old:\n  --a: 0;\n  */\n  --a: 1;\n}\n';
  assert.equal(shared(sheet, 'base', '--a', '2'), ':root {\n  /* old:\n  --a: 0;\n  */\n  --a: 2;\n}\n');
  assert.deepEqual(names(sheet), [{ name: '--a', value: '1' }]);
});

test('a new token goes into the theme rule, not into a last @media block; with a final comment it is added too', () => {
  const media = ":root[data-theme='d'] {\n  --a: 1;\n}\n@media print {\n  :root { --a: 2; }\n}\n";
  assert.equal(shared(media, 'd', '--b', '3'), ":root[data-theme='d'] {\n  --a: 1;\n  --b: 3;\n}\n@media print {\n  :root { --a: 2; }\n}\n");
  assert.equal(shared(":root[data-theme='d'] {\n}\n/* end */\n", 'd', '--b', '3'), ":root[data-theme='d'] {\n  --b: 3;\n}\n/* end */\n");
  refused(() => shared('@media print {\n  :root { --a: 2; }\n}\n', 'base', '--a', '3'), 'token-missing', 'No token --a in the :root rule of tokens.css: add it or move it there first', { name: '--a' });
});

test('the theme rule: any quoting, after :root or html or alone, inside a selector list; the last one that holds the token', () => {
  for (const selector of ["[ data-theme='d' ]", ':root/**/[data-theme=d]', "[t='('], [data-theme='d']", "[title=\")\"], [data-theme='d']", ".a\\(, [data-theme='d']", "[data-theme='d']", '[data-theme="d"]', '[data-theme=d]', 'html[data-theme = "d"]', ':root[data-theme="d"]', ".x, [data-theme='d']"]) {
    const sheet = `:root { --a: 0; }\n${selector} { --a: 1; }\n`;
    assert.equal(shared(sheet, 'd', '--a', '2'), `:root { --a: 0; }\n${selector} { --a: 2; }\n`, selector);
  }
  assert.equal(shared(':root { --a: 0; }\nhtml { --a: 1; }\n.x { --a: 2; }\n', 'base', '--a', '3'), ':root { --a: 0; }\nhtml { --a: 3; }\n.x { --a: 2; }\n');
  assert.deepEqual(names("[data-theme='e'] { --a: 1; }\n[ data-theme='d' ] { --c: 3; }", 'd'), [{ name: '--c', value: '3' }]);
});

test('no rule of the theme: its tokens are looked for in every rule, a new one gets the theme rule at the end', () => {
  const sheet = '.x {\n  --a: 1;\n}\n';
  assert.equal(shared(sheet, 'base', '--a', '2'), '.x {\n  --a: 2;\n}\n');
  assert.equal(shared(sheet, 'd', '--b', '3'), ".x {\n  --a: 1;\n}\n\n:root[data-theme='d'] {\n  --b: 3;\n}\n");
  assert.equal(spaced(sheet, '--b', '3'), '.x {\n  --a: 1;\n}\n\n:root {\n  --b: 3;\n}\n');
});

test('line endings are kept in a file that mixes them, and a token added to a CRLF space sheet is CRLF', () => {
  assert.equal(shared(':root {\r\n  --a: 1;\n  --b: 2;\r\n}\n', 'base', '--b', '3'), ':root {\r\n  --a: 1;\n  --b: 3;\r\n}\n');
  assert.equal(spaced(':root {\r\n  --a: 1;\r\n}\r\n', '--b', '2'), ':root {\r\n  --a: 1;\r\n  --b: 2;\r\n}\r\n');
});

test('a token in two rules is removed from both', () => {
  assert.equal(spaced(':root {\n  --a: 1;\n  --a: 2;\n}\nhtml {\n  --a: 3;\n  --b: 4;\n}\n', '--a', ''), ':root {\n}\nhtml {\n  --b: 4;\n}\n');
});

test('a damaged sheet is refused by every rule that reads it, with its path', () => {
  const damaged = ':root {\n  --a: calc(1px;\n}\n';
  const error: [string, string, Record<string, unknown>] = ['css-unreadable', 'ui/tokens/tokens.css cannot be edited safely: a parenthesis or a square bracket is not closed (line 2). Correct the file first', { path: 'ui/tokens/tokens.css', problem: 'parenthesis', line: 2 }];
  refused(() => names(damaged), ...error);
  refused(() => shared(damaged, 'base', '--a', '2'), ...error);
  refused(() => spaced(damaged, '--a', '2'), ...error);
  refused(() => spaced(damaged, '--a', ''), ...error);
  refused(() => t.checkTokenInChain([sheetOf(':root { --a: 1; }'), sheetOf(damaged)], '--a', 'client'), ...error);
  refused(() => copy('d', 'D', damaged), ...error);
  refused(() => copy('d', 'D', ':root {}', damaged, 'dark'), ...error);
});

test('a token value that would swallow what follows is refused', () => {
  for (const value of ['calc(1px', "'", 'red /* x']) refused(() => t.checkValue(value), 'token-value', `Not an acceptable value: ${value}`, { value });
});

test('a space token needs a token of the chain', () => {
  t.checkTokenInChain([sheetOf(':root {\n  --a: 1;\n}')], '--a', 'client');
  t.checkTokenInChain([sheetOf(''), sheetOf(':root {\n  --a: 1;\n}')], '--a', 'client');
  refused(() => t.checkTokenInChain([sheetOf('')], '--a', 'client'), 'token-not-in-chain', 'No token --a in the :root rules of the tokens of client: add it or move it to the :root rule of a tokens.css first', { name: '--a', space: 'client' });
  refused(() => t.checkTokenInChain([sheetOf(':root {\n  --b: 1;\n}')], '--a', 'client'), 'token-not-in-chain', 'No token --a in the :root rules of the tokens of client: add it or move it to the :root rule of a tokens.css first', { name: '--a', space: 'client' });
});

test('a space stylesheet starts empty, gets its own value, changes it, or loses it', () => {
  const sheet = t.newSpaceSheet('client', 'base');
  const head = '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n';
  assert.equal(sheet, `${head}:root {\n}\n`);
  assert.equal(t.newSpaceSheet('client', 'dark'), "/* The values of the space client in the theme dark: they replace the inherited ones. Edited on the themes page. */\n:root[data-theme='dark'] {\n}\n");
  const set = spaced(sheet, '--a', '2');
  assert.equal(set, `${head}:root {\n  --a: 2;\n}\n`);
  assert.equal(spaced(set, '--a', '3'), `${head}:root {\n  --a: 3;\n}\n`);
  assert.equal(spaced(set, '--a', ''), sheet);
  assert.equal(spaced(sheet, '--a', ''), sheet);
  assert.equal(spaced(`${head}:root {\r\n  --a: 2;\r\n}\r\n`, '--a', ''), `${head}:root {\r\n}\r\n`);
});

test('a new theme copies the base values, overridden by its source, and names itself by its title (else its id)', () => {
  const base = ':root {\n  --a: 1;\n  --b: 2;\n}';
  const themed = ":root[data-theme='dark'] {\n  --a: 9;\n}";
  assert.equal(copy('dark', 'Dark', base), "/* Theme \"Dark\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='dark'] {\n  --a: 1;\n  --b: 2;\n}\n");
  assert.equal(copy('x', '', ':root {\n  --a: 1;\n}', themed, 'dark'), "/* Theme \"x\", copied from dark. Edited on the themes page (/themes/). */\n:root[data-theme='x'] {\n  --a: 9;\n}\n");
  assert.equal(copy('y', 'a */ b', ':root {\n  --a: 1;\n}'), "/* Theme \"a  b\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='y'] {\n  --a: 1;\n}\n");
});

test('a title cannot close the header comment, and copied values keep their content with LF line endings', () => {
  assert.equal(copy('y', 'a **// b *//*/ c', ':root {\r\n  --a: 1\r\n    2;\r\n  --e:;\r\n}'), "/* Theme \"a  b  c\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='y'] {\n  --a: 1\n    2;\n  --e: ;\n}\n");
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
  assert.deepEqual(names(':root {/* --c: 3; */\n  --d:4px;}'), [{ name: '--d', value: '4px' }]);
});

test('a comma in a selector list splits only outside strings, escapes, brackets and parentheses', () => {
  assert.deepEqual(names(':not(a, :root, b) { --b: 2; }\n:root { --c: 3; }', 'base'), [{ name: '--c', value: '3' }]);
  assert.deepEqual(names(':is(a, b), :root { --b: 2; }\n.x { --c: 3; }', 'base'), [{ name: '--b', value: '2' }]);
  assert.deepEqual(names('[title=")"], :root { --b: 2; }\n.x { --c: 3; }', 'base'), [{ name: '--b', value: '2' }]);
  assert.equal(spaced('[title="a, :root, b"] { --b: 2; }\n', '--c', '3'), '[title="a, :root, b"] { --b: 2; }\n\n:root {\n  --c: 3;\n}\n');
  assert.equal(shared(':root { --a: 1; }\n[x="a,:root,b"] { --a: 2; }', 'base', '--a', '9'), ':root { --a: 9; }\n[x="a,:root,b"] { --a: 2; }');
  assert.equal(shared('.w\\(x, :root { --a: 1 }\n.b { --a: 3 }', 'base', '--a', '2'), '.w\\(x, :root { --a: 2; }\n.b { --a: 3 }');
});

test('the theme selector is whole: not a descendant, not after a class', () => {
  const others = ".x[data-theme='d'] { --x: 1; }\n[data-theme='d'] .c { --y: 1; }\n";
  assert.deepEqual(names(`${others}[data-theme='d'] { --a: 1; }`, 'd'), [{ name: '--a', value: '1' }]);
  assert.equal(shared("[data-theme='d'] .c { --y: 1; }\n", 'd', '--b', '2'), "[data-theme='d'] .c { --y: 1; }\n\n:root[data-theme='d'] {\n  --b: 2;\n}\n");
});

test('an at-rule with declarations holds no token; which rule receives or loses one', () => {
  refused(() => shared('@font-face { --a: 1; }', 'base', '--a', '2'), 'token-missing', 'No token --a in the :root rule of tokens.css: add it or move it there first', { name: '--a' });
  assert.equal(spaced(':root { --a: 1; }\nhtml { --b: 1; }', '--c', '2'), ':root { --a: 1; }\nhtml { --b: 1; --c: 2; }');
  assert.equal(spaced(':root { --a: 1; }\n.x { --a: 2; }', '--a', ''), ':root { }\n.x { --a: 2; }');
  assert.equal(spaced('.x { --a: 2; }', '--a', ''), '.x { }');
});

test('a selector with no block is not the theme rule: nothing is added after it', () => {
  refused(() => spaced('.x {}\n:root', '--a', '2'), 'css-unreadable', 'ui/tokens/tokens.css cannot be edited safely: the last statement has no end (line 2). Correct the file first', { path: 'ui/tokens/tokens.css', problem: 'unfinished', line: 2 });
});

test('a copied value keeps an escaped space, and every line break becomes LF', () => {
  const head = "/* Theme \"d\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='d'] {\n";
  assert.equal(copy('d', '', ':root { --a: x\\ ; }'), `${head}  --a: x\\ ;\n}\n`);
  assert.equal(copy('d', '', ':root { --a: 1\r\n2\r\n3; }'), `${head}  --a: 1\n2\n3;\n}\n`);
});

test('a token name that is not a text is refused', () => {
  refused(() => t.checkName(['--a']), 'token-name', 'Not a token name: --a', { name: ['--a'] });
});

test('a missing ; before the next token: it is neither changed, removed nor copied', () => {
  const error: [string, string, Record<string, unknown>] = ['css-unreadable', 'ui/tokens/tokens.css cannot be edited safely: a semicolon is missing before the next declaration (line 2). Correct the file first', { path: 'ui/tokens/tokens.css', problem: 'semicolon', line: 2 }];
  for (const eol of ['\n', '\r\n']) {
    const sheet = [':root {', '  --a: 1', '  --b: 2;', '  --c: a:b;', '}'].join(eol);
    refused(() => shared(sheet, 'base', '--a', '9'), ...error);
    refused(() => spaced(sheet, '--a', ''), ...error);
    refused(() => copy('d', 'D', sheet), ...error);
    refused(() => copy('d', 'D', ':root {}', sheet, 'dark'), ...error);
    assert.equal(shared(sheet, 'base', '--c', '9'), sheet.replace('a:b', '9'));
  }
});

// decision D1: the rules inside @layer are the theme's own rules too
const LAYERED = '@layer reset, tokens;\n@layer tokens {\n  @layer deep {\n    :root {\n      --deep: 1;\n    }\n  }\n  :root { --a: 1; }\n  @media print { :root { --print: 1; } }\n  @supports (a: b) { :root { --sup: 1; } }\n  @container (a) { :root { --cont: 1; } }\n}\n@media screen { :root { --screen: 1; } }\n';

test('tokens inside @layer, nested ones too, are read, copied and part of the chain; those in @media are not', () => {
  assert.deepEqual(names(LAYERED, 'base'), [{ name: '--deep', value: '1' }, { name: '--a', value: '1' }]);
  assert.equal(copy('d', 'D', LAYERED), "/* Theme \"D\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='d'] {\n  --deep: 1;\n  --a: 1;\n}\n");
  t.checkTokenInChain([sheetOf(LAYERED)], '--deep', 'client');
  for (const name of ['--print', '--screen', '--sup', '--cont']) {
    refused(() => t.checkTokenInChain([sheetOf(LAYERED)], name, 'client'), 'token-not-in-chain', `No token ${name} in the :root rules of the tokens of client: add it or move it to the :root rule of a tokens.css first`, { name, space: 'client' });
  }
});

test('a token inside a layer is changed and removed there', () => {
  assert.equal(shared(LAYERED, 'base', '--deep', '2'), LAYERED.replace('--deep: 1', '--deep: 2'));
  assert.equal(spaced(LAYERED, '--deep', ''), LAYERED.replace('      --deep: 1;\n', ''));
  assert.equal(spaced(LAYERED, '--a', ''), LAYERED.replace('{ --a: 1; }', '{ }'));
});

test('the same token in and out of a layer: the unlayered one wins, is changed and is copied; both are removed', () => {
  const sheet = ':root { --a: out; }\n@layer t {\n  :root { --a: in; }\n}\n';
  assert.equal(shared(sheet, 'base', '--a', '2'), ':root { --a: 2; }\n@layer t {\n  :root { --a: in; }\n}\n');
  assert.equal(copy('d', 'D', sheet), "/* Theme \"D\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='d'] {\n  --a: out;\n}\n");
  assert.equal(spaced(sheet, '--a', ''), ':root { }\n@layer t {\n  :root { }\n}\n');
});

test('two layers with the same token: the last in the file is the one used', () => {
  const sheet = '@layer b, a;\n@layer a { :root { --x: 1; } }\n@layer b { :root { --x: 2; } }\n';
  assert.equal(shared(sheet, 'base', '--x', '3'), sheet.replace('--x: 2', '--x: 3'));
});

test('a new token never goes into a layered rule: with only layered rules, a top-level one is added', () => {
  const sheet = "@layer t {\n  [data-theme='d'] { --a: 1; }\n}\n";
  assert.equal(shared(sheet, 'd', '--b', '2'), `${sheet}\n:root[data-theme='d'] {\n  --b: 2;\n}\n`);
});

test('with an own rule in a layer, the other top-level rules are not looked into', () => {
  const sheet = '@layer t { :root { --a: 1; } }\n.x { --b: 2; }\n';
  assert.deepEqual(names(sheet, 'base'), [{ name: '--a', value: '1' }]);
});

test('an empty token without its ; is neither changed, removed nor copied', () => {
  const error: [string, string, Record<string, unknown>] = ['css-unreadable', 'ui/tokens/tokens.css cannot be edited safely: a semicolon is missing before the next declaration (line 2). Correct the file first', { path: 'ui/tokens/tokens.css', problem: 'semicolon', line: 2 }];
  for (const eol of ['\n', '\r\n']) {
    const sheet = [':root {', '  --a:', '  --b: 2;', '}'].join(eol);
    refused(() => shared(sheet, 'base', '--a', '9'), ...error);
    refused(() => spaced(sheet, '--a', ''), ...error);
    refused(() => copy('d', 'D', sheet), ...error);
  }
});

test('a token value with a NUL is refused', () => {
  for (const value of ['\u0000url(/*)', 'a\u0000url(/*)']) refused(() => t.checkValue(value), 'token-value', `Not an acceptable value: ${value}`, { value });
});

test('@layer in any case is read; a layered rule of another selector is not a fallback, nor is another at-rule', () => {
  assert.deepEqual(names('@LAYER t { :root { --a: 1; } }', 'base'), [{ name: '--a', value: '1' }]);
  assert.deepEqual(names('@layer t { .x { --a: 1; } }', 'base'), []);
  assert.deepEqual(names('@layer-x { :root { --a: 1; } }', 'base'), []);
});

test('a theme file design.json does not list is refused with its id and path', () => {
  const error = t.themeFileExistsError('night', 'ui/tokens/themes/night.css');
  assert.deepEqual({ code: error.code, message: error.message, params: error.params }, { code: 'theme-file-exists', message: 'The file ui/tokens/themes/night.css exists and design.json does not list its theme: list it there, rename the file or delete it', params: { id: 'night', path: 'ui/tokens/themes/night.css' } });
});

// decision D4: with a rule of its own, a theme's tokens are only those of its own rules
const LOCAL = ':root {\n  --a: 1;\n}\nbody {\n  --font: serif;\n}\n';

test('a token declared in another rule than :root is not changed in the base: the refusal says where it is expected', () => {
  refused(() => shared(LOCAL, 'base', '--font', 'mono'), 'token-missing', 'No token --font in the :root rule of tokens.css: add it or move it there first', { name: '--font' });
});

test('a token declared in another rule than :root is not copied into a new theme', () => {
  assert.equal(copy('d', 'D', LOCAL), "/* Theme \"D\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='d'] {\n  --a: 1;\n}\n");
});

test('a token declared in another rule than :root is not one of the chain of a space', () => {
  refused(() => t.checkTokenInChain([sheetOf(LOCAL)], '--font', 'client'), 'token-not-in-chain', 'No token --font in the :root rules of the tokens of client: add it or move it to the :root rule of a tokens.css first', { name: '--font', space: 'client' });
});

test('a theme with a local variable of a component leaves it as it is: the token goes into the theme rule', () => {
  const sheet = ":root[data-theme='d'] {\n  --a: 1;\n}\n.card {\n  --pad: 2px;\n}\n";
  const added = ":root[data-theme='d'] {\n  --a: 1;\n  --pad: 8px;\n}\n.card {\n  --pad: 2px;\n}\n";
  assert.equal(shared(sheet, 'd', '--pad', '8px'), added);
});

test('an array of one theme id is not an id (DT-51)', () => {
  refused(() => t.checkThemeId(['dark']), 'theme-id', 'A theme id is lowercase letters, digits and dashes');
});
