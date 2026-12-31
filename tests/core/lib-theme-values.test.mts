// The values of a theme as the themes screen reads them (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { choiceList, fullHex, isColor, ownTokens, pickerChoices, shownValue, themeFile } from '../../dist/toolkit/lib/core/theme-values.js';

test('a color is # with three or six hexadecimal digits', () => {
  for (const value of ['#abc', '#ABC', '#09afAF', '#000000']) assert.equal(isColor(value), true, value);
  for (const value of ['#ab', '#abcd', '#abcde', '#abcdef0', '#ggg', 'abc', ' #abc', '#abc ', 'red', '']) assert.equal(isColor(value), false, value);
});

test('#rgb is doubled, a value of another length is left', () => {
  assert.equal(fullHex('#a1F'), '#aa11FF');
  assert.equal(fullHex('#a1b2c3'), '#a1b2c3');
  assert.equal(fullHex('red'), 'red');
  assert.equal(fullHex('#abcd'), '#abcd');
  // the length alone is looked at: isColor is asked first
  assert.equal(fullHex('blue'), '#lluuee');
});

test('the file of a theme in a space', () => {
  assert.equal(themeFile('', 'base'), 'tokens/tokens.css');
  assert.equal(themeFile('client/web', 'base'), 'client/web/tokens/tokens.css');
  assert.equal(themeFile('', 'dark'), 'tokens/themes/dark.css');
  assert.equal(themeFile('client/web', 'dark'), 'client/web/tokens/themes/dark.css');
});

const tokens = [{ name: '--a' }, { name: '--b', from: 'client' }, { name: '--c', from: 'client/web' }];
const level = (space: string, values: [string, string][]) => ({ space, values: new Map(values) });
const read = (result: ReturnType<typeof ownTokens>) => [[...result.own], [...result.mine]];

test('the base theme: mine are the tokens the space gives, none in the shared one, the levels not read', () => {
  const levels = [level('', [['--a', '1']])];
  assert.deepEqual(read(ownTokens('base', 'client', tokens, levels)), [[], ['--b']]);
  assert.deepEqual(read(ownTokens('base', 'client/web', tokens, levels)), [[], ['--c']]);
  assert.deepEqual(read(ownTokens('base', '', [...tokens, { name: '--d', from: '' }], levels)), [[], []]);
});

test('another theme: a lower level wins, mine are the names of the space itself', () => {
  const levels = [level('', [['--a', '1'], ['--b', '2']]), level('client', [['--b', '3']]), level('client/web', [['--c', '4']])];
  assert.deepEqual(read(ownTokens('dark', 'client/web', tokens, levels)), [[['--a', '1'], ['--b', '3'], ['--c', '4']], ['--c']]);
  assert.deepEqual(read(ownTokens('dark', 'client', tokens, levels.slice(0, 2))), [[['--a', '1'], ['--b', '3']], ['--b']]);
  assert.deepEqual(read(ownTokens('dark', '', tokens, levels.slice(0, 1))), [[['--a', '1'], ['--b', '2']], []]);
});

test('the value shown is the own one, even empty, else the one read', () => {
  const own = new Map([['--a', '2'], ['--b', '']]);
  assert.deepEqual(['--a', '--b', '--c'].map((name) => shownValue(own, { name, value: '1' })), ['2', '', '1']);
});

test('the list of a field: a color value or a color name, else the sizes', () => {
  for (const name of ['--gray-1', '--blue-1', '--red-1', '--green-1', '--white', '--black', '--text-color']) assert.equal(choiceList(name, 'var(--x)'), 'colors', name);
  assert.equal(choiceList('--space-1', '#fff'), 'colors');
  for (const name of ['--space-1', '--a-gray', '--yellow-1', '--Color']) assert.equal(choiceList(name, '4px'), 'sizes', name);
});

const token = (name: string, value: string) => ({ name, value });

test('the choices: the primitives of the first such group by value, then the size tokens of every group', () => {
  const groups = [
    { name: 'Semantic', tokens: [token('--space-2', '8px'), token('--radius-1', '2px'), token('--text', '#000'), token('--my-space-1', '1px')] },
    { name: 'Color PRIMITIVES', tokens: [token('--ink', '#111'), token('--unit', '4px'), token('--font-size-1', '12px'), token('--unit', '#222')] },
    { name: 'Other primitives', tokens: [token('--lost', '#333')] },
  ];
  assert.deepEqual(pickerChoices(groups, new Map([['--radius-1', '3px'], ['--unit', '5px']])), {
    colors: [token('--ink', '#111')],
    sizes: [token('--unit', '5px'), token('--font-size-1', '12px'), token('--unit', '5px'), token('--space-2', '8px'), token('--radius-1', '3px'), token('--font-size-1', '12px')],
  });
  // the value of a name is that of its first token, and a value of the theme can turn a size into a color
  assert.deepEqual(pickerChoices(groups.slice(1, 2), new Map()).sizes.map((choice) => choice.value), ['4px', '12px', '4px', '12px']);
  assert.deepEqual(pickerChoices(groups.slice(1, 2), new Map([['--unit', '#abc']])).colors.map((choice) => choice.name), ['--ink', '--unit', '--unit']);
  assert.deepEqual(pickerChoices(groups.slice(0, 1), new Map()), { colors: [], sizes: [token('--space-2', '8px'), token('--radius-1', '2px')] });
});
