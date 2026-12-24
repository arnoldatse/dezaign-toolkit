// The tokens of a stylesheet as the screens read them (lib/core/tokens).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTokens } from '../../dist/toolkit/lib/core/tokens.js';
import { declarationsOf, rulesIn } from '../../dist/toolkit/tools/core/css-reader.mjs';

const values = (css: string) => parseTokens(css).flatMap((group) => group.tokens.map(({ name, value }) => [name, value]));
const groupNames = (css: string) => parseTokens(css).map((group) => group.name);

test('a last declaration without a semicolon is read, before a brace or at the end of the text', () => {
  assert.deepEqual(values(':root {\n  --a: 1px;\n  --b: 2px\n}\n'), [['--a', '1px'], ['--b', '2px']]);
  assert.deepEqual(values(':root { --a: 1px; --b: var(--a) }'), [['--a', '1px'], ['--b', 'var(--a)']]);
  assert.deepEqual(values(':root {\n  --a: 1px'), [['--a', '1px']]);
});

test('an empty value is kept; what is no custom property is left out', () => {
  assert.deepEqual(values(':root {\n  --a: ;\n  --b:;\n  color: red;\n  --c:}'), [['--a', ''], ['--b', ''], ['--c', '']]);
});

test('the comments alone on their line group the tokens', () => {
  const css = '/*\n * A heading\n */\n:root {\n  /* Colors */\n  --a: red; /* why */\n  --b: blue /* why */;\r\n  /* Sizes */\r\n  --c: 1px;\n  /* off: --d: 2px; */\n}\n';
  assert.deepEqual(parseTokens(css), [
    { name: 'Colors', tokens: [{ name: '--a', value: 'red' }, { name: '--b', value: 'blue' }] },
    { name: 'Sizes', tokens: [{ name: '--c', value: '1px' }] },
    { name: 'off: --d: 2px;', tokens: [] },
  ]);
  assert.deepEqual(parseTokens(':root { --a: 1px }'), [{ name: 'Tokens', tokens: [{ name: '--a', value: '1px' }] }]);
  assert.deepEqual(groupNames('/* T */'), ['T']);
  assert.deepEqual(groupNames('  /* T */'), ['T']);
});

test('a comment on several lines, with a star, blank, not closed or not alone on its line is no title', () => {
  for (const comment of ['/* A\nB */', '/* A * B */', '/*   */', '/* abc', 'x; /* T */', '/* T */ x;', '/*\n*/ /* T */']) assert.deepEqual(groupNames(comment), [], comment);
});

test('a token belongs to the group its declaration starts in', () => {
  assert.deepEqual(parseTokens('/* Colors */\n--a: red\n/* Sizes */\n}'), [
    { name: 'Colors', tokens: [{ name: '--a', value: 'red' }] },
    { name: 'Sizes', tokens: [] },
  ]);
  assert.deepEqual(parseTokens('/* Colors */\n--a: red\n/* Sizes */\nblue;\n--b: 1'), [
    { name: 'Colors', tokens: [{ name: '--a', value: 'red  blue' }] },
    { name: 'Sizes', tokens: [{ name: '--b', value: '1' }] },
  ]);
  assert.deepEqual(parseTokens('--a: 1\n/* T */\n; --b: 2'), [
    { name: 'Tokens', tokens: [{ name: '--a', value: '1' }] },
    { name: 'T', tokens: [{ name: '--b', value: '2' }] },
  ]);
});

test('a semicolon or a brace in a quote or parentheses or after an escape ends nothing', () => {
  assert.deepEqual(values('--a: "a;}b"; --b: \'c\\\';d\'; --c: f(x;y}z); --d: a\\;b; --e: "x\\";y"; --f: 1'), [['--a', '"a;}b"'], ['--b', "'c\\';d'"], ['--c', 'f(x;y}z)'], ['--d', 'a\\;b'], ['--e', '"x\\";y"'], ['--f', '1']]);
});

test('an unquoted url holds comment marks and escaped parentheses; a quoted one is read as its quote', () => {
  for (const url of ['url(//x/*.png)', 'URL( //x/*.png)']) assert.deepEqual(values(`--a: ${url}; --b: 1; /* c */`), [['--a', url], ['--b', '1']]);
  assert.deepEqual(values('--a:url(a\\);b);--b:1'), [['--a', 'url(a\\);b)'], ['--b', '1']]);
  assert.deepEqual(values('--a: url("a)b;c"); --b: 1'), [['--a', 'url("a)b;c")'], ['--b', '1']]);
  assert.deepEqual(values('--a: url( ")" ); --b: 1'), [['--a', 'url( ")" )'], ['--b', '1']]);
});

test('a name that only ends in url is no url', () => {
  for (const name of ['myurl', 'my-url', 'my_url']) assert.deepEqual(values(`--a: ${name}(/*)*/); --b: 1`), [['--a', `${name}( )`], ['--b', '1']]);
});

test('today: a name ending in url after a letter outside ASCII is read as url, and its comment mark kept (DT-126)', () => {
  assert.deepEqual(values('--a: éurl(/*)*/); --b: 1'), [['--a', 'éurl(/*)*/)'], ['--b', '1']]);
  // the same after an ASCII letter is a name like another: what follows the parenthesis is a comment
  assert.deepEqual(values('--a: xurl(/*)*/); --b: 1'), [['--a', 'xurl( )'], ['--b', '1']]);
});

test('single quotes end with their line, and keep a parenthesis inside a url', () => {
  assert.deepEqual(values("--a: 'x\n; --b: 1; --c: 'z'"), [['--a', "'x"], ['--b', '1'], ['--c', "'z'"]]);
  assert.deepEqual(values("--a: url('a)b;c'); --b: 1"), [['--a', "url('a)b;c')"], ['--b', '1']]);
});

test('a second colon does not make a custom property forgotten', () => {
  assert.deepEqual(values('--a: b:c {d;e}; --f: 1'), [['--a', 'b:c {d;e}'], ['--f', '1']]);
});

test('square brackets and braces belong to the value of a custom property; a selector is no token', () => {
  assert.deepEqual(values('--a:{b:c;d:e};--b:[x;y];--c:({;});--d:{ {x} ;};--e:1'), [['--a', '{b:c;d:e}'], ['--b', '[x;y]'], ['--c', '({;})'], ['--d', '{ {x} ;}'], ['--e', '1']]);
  assert.deepEqual(values(':root { --a: 1 }\na:hover { --b: 2 }\n@media (min-width: 1px) { :root { --c: 3 } }'), [['--a', '1'], ['--b', '2'], ['--c', '3']]);
});

test('what is not closed takes the rest, a quote its line, and a closer with no opening one counts for nothing', () => {
  assert.deepEqual(values('--a:1; /* x; --b:2'), [['--a', '1']]);
  for (const end of ['\n', '\r', '\f']) assert.deepEqual(values(`--a: "x${end}; --b: 1; --c: "z"`), [['--a', '"x'], ['--b', '1'], ['--c', '"z"']]);
  assert.deepEqual(values('--a: ); --b: f(x;y); --c: ]}'), [['--a', ')'], ['--b', 'f(x;y)'], ['--c', ']']]);
  assert.deepEqual(values('--a: f(x]; y); --b: 1'), [['--a', 'f(x]; y)'], ['--b', '1']]);
});

test('a value on several lines is one line; a comment in it separates two words', () => {
  assert.deepEqual(values('--shadow: 0 0 1px red,\n    0 0 2px blue;\r\n--b: x/**/y'), [['--shadow', '0 0 1px red, 0 0 2px blue'], ['--b', 'x y']]);
});

test('a valid stylesheet is read as the reader of the server reads it', () => {
  const sheets = [
    ':root { --a: 1px; --b: ; --c:; color: red; --d: 2 }',
    ':root{--a:[x;y];--b:{x:1;y:2};--c:url(a\\)b;c);--d:f(x;y)}',
    ':root { --a: ); --b: f(x;y); --c: "a;}b"; --d: url(data:image/svg+xml;utf8,<svg/>) }',
    ':root { --a : a\\;b; --b: var(--a, calc(1px + 2px)) !important }\nhtml { --c: #fff }',
  ];
  for (const text of sheets) {
    const sheet = { path: 'tokens.css', text };
    const expected = rulesIn(sheet).flatMap((rule) => declarationsOf(sheet, rule))
      .filter(({ name }) => name.startsWith('--'))
      .map(({ name, item }) => [name, text.slice(item.valueStart, item.end)]);
    assert.deepEqual(values(text), expected, text);
  }
});

test('long inputs are read in a time that grows with their length', () => {
  const inputs = [
    '/* a */'.repeat(40_000),
    `/*${' '.repeat(100_000)}*x*/`,
    `--a: x${' '.repeat(200_000)}y`,
    `${' '.repeat(200_000)}x`,
    `--a: ${'{}'.repeat(100_000)}`,
    `--a: url(${' '.repeat(200_000)}"`,
  ];
  for (const text of inputs) {
    const started = performance.now();
    parseTokens(text);
    assert.equal(performance.now() - started < 2000, true, text.slice(0, 20));
  }
});
