// The reader of stylesheets (toolkit/tools/core/css-reader.mts): where each statement is, what is refused, and which values
// are self-contained.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyItems, checkEnded, declarationsIn, declarationsOf, isSelfContained, preludeOf, readItems, rulesIn, rulesWithin, selectorsOf } from '../../dist/toolkit/tools/core/css-reader.mjs';
import { refused } from './helpers/refused.mts';

// Each `!` below: the test builds or reads that element just above, so it is there.

const path = 'styles/a.css';
const sheet = (text: string) => ({ path, text });
const read = (text: string) => readItems(sheet(text));
const preludes = (text: string) => rulesIn(sheet(text)).map((rule) => preludeOf(sheet(text), rule));
const declarations = (text: string) => declarationsOf(sheet(text), rulesIn(sheet(text))[0]!).map(({ name, item }) => [name, text.slice(item.valueStart, item.end)]);

const WORDS = {
  comment: 'a comment is not closed',
  string: 'a quote is not closed on its line',
  parenthesis: 'a parenthesis or a square bracket is not closed',
  block: 'a brace is not closed',
  'stray-brace': 'a closing brace has no opening one',
};
const refusal = (problem: string, words: string, line: number): [string, string, Record<string, unknown>] => ['css-unreadable', `styles/a.css cannot be edited safely: ${words} (line ${line}). Correct the file first`, { path, problem, line }];

test('each problem is refused with the line where the unclosed thing opens', () => {
  const cases: [string, keyof typeof WORDS, number][] = [
    ['.a {}\n/* x\n\n', 'comment', 2],
    ['.a {\n  b: "x\n  ";\n}', 'string', 2],
    ["\r\n\r\n.a { b: 'x", 'string', 3],
    ['.a {\n  b: calc(1px\n  ;\n}', 'parenthesis', 2],
    ['.a {\n  b: calc(1px;\n}\n', 'parenthesis', 2],
    ['.a[x {}', 'parenthesis', 1],
    ['.a {\n  b: url(x\n}', 'parenthesis', 2],
    ['.a {}\r.b {\r  c: d;\r', 'block', 2],
    ['.a {}\n\n}', 'stray-brace', 3],
    ['.a {}\n/*/', 'comment', 2],
    ['.a {\n  b: calc(1px', 'parenthesis', 2],
    ['.a {\n  .b {\n', 'block', 2],
    ['.a {}\f}', 'stray-brace', 2],
    ['.a { b: "x\f"; }', 'string', 1],
    ['.a {\r  b: "x\r  ";\r}', 'string', 2],
  ];
  for (const [text, problem, line] of cases) {
    refused(() => read(text), ...refusal(problem, WORDS[problem], line));
  }
  assert.deepEqual([...new Set(cases.map(([, problem]) => problem))], Object.keys(WORDS));
});

test('what is inside a comment, a string, an escape or an unquoted url( ends nothing', () => {
  assert.deepEqual(declarations('.a { b: ";}{/*"; c: \';\\\'\'; }'), [['b', '";}{/*"'], ['c', "';\\''"]]);
  assert.deepEqual(declarations('.a { b: "x\\\r\ny"; c: "x\\\ny"; }'), [['b', '"x\\\r\ny"'], ['c', '"x\\\ny"']]);
  assert.deepEqual(declarations('.a { b: URL( data:image/png;base64,aa/*\') ; c: url(a\\)b); d: url("x)"); }'), [['b', "URL( data:image/png;base64,aa/*')"], ['c', 'url(a\\)b)'], ['d', 'url("x)")']]);
  assert.deepEqual(declarations('.a { b: myurl(x;y); c: (;{;}); }'), [['b', 'myurl(x;y)'], ['c', '(;{;})']]);
  assert.deepEqual(preludes('.a\\:hover {} .b\\{ {} /* } */ .c {}'), ['.a\\:hover', '.b\\{', '.c']);
});

test('a ) or ] that matches nothing is ignored in a file', () => {
  assert.deepEqual(declarations('.a { b: x) ]; c: d; }'), [['b', 'x) ]'], ['c', 'd']]);
});

test('the statements of a body: nested rules are no declaration, a custom property keeps its braces', () => {
  const text = '.a { COLOR: Red; a:hover {} --X: { a: b; }; .b { c: d; } top: 0 }';
  assert.deepEqual(declarations(text), [['color', 'Red'], ['--X', '{ a: b; }'], ['top', '0']]);
  const items = bodyItems(sheet(text), rulesIn(sheet(text))[0]!);
  assert.deepEqual(items.map((item) => [item.block !== null, item.closed]), [[false, true], [true, true], [false, true], [true, true], [false, false]]);
});

test('a ; ends an at-rule at the top, else it starts the next selector', () => {
  const statements = (text: string) => read(text).map((item) => text.slice(item.start, item.end));
  assert.deepEqual(statements('@import url(x.css);\n.a {}; .b {}'), ['@import url(x.css)', '.a {}', '; .b {}']);
  assert.deepEqual(statements('\uFEFF@charset "utf-8";\n.a {}'), ['@charset "utf-8"', '.a {}']);
});

test('the positions of a declaration leave out spaces and comments, empty values included', () => {
  const text = '.a {\n  b /* x */ : /* y */ 1 /* z */ ;\n  c: ;\n  d\n}';
  const items = bodyItems(sheet(text), rulesIn(sheet(text))[0]!);
  assert.deepEqual(items.map(({ start, end, after, valueStart, colon, closed }) => [start, end, after, valueStart, colon, closed]), [[7, 28, 38, 27, 17, true], [41, 43, 45, 44, 42, true], [48, 49, 49, 49, null, false]]);
  assert.deepEqual(declarationsIn(text, items).map(({ name }) => name), ['b', 'c']);
});

test('isSelfContained: quotes, comments and brackets closed, no last backslash', () => {
  const accepted = ['red', 'red /* x */', 'url(http://x/*)', 'url(data:image/png;base64,aa)', '/*/ */', 'calc(1px + (2px))', '"a)"', '[a]', '{a}', 'a\\)'];
  const refusedValues = ['calc(1px + 2px', "'", 'a)', '(]', 'red /* x', 'red /*/', '"a', 'url(x', ']', '}', '{', 'a\\'];
  for (const value of accepted) assert.equal(isSelfContained(value), true, value);
  for (const value of refusedValues) assert.equal(isSelfContained(value), false, value);
});

test('a name is read whole: url( only when the whole name says url, and not after # or @', () => {
  for (const value of ['#url(/*)', '@url(/*)', "#url(')", '@URL(()', '#\\75rl(/*)', "-url(')", '\\;url(/*)', '\\ffffff(/*)', '\\10075rl(/*)']) assert.equal(isSelfContained(value), false, value);
  for (const value of ['url(/*)', '.url(/*)', '1%url(/*)', 'UrL(/*)', '\\75rl(/*)', '\\75 r\\6c(/*)', '\\url(/*)', '\\000075\\000072\\00006c(/*)', '\\ffffff(a)']) assert.equal(isSelfContained(value), true, value);
  assert.deepEqual(declarations('.a { b: \\75rl(http://x/*.png); c: d; }'), [['b', '\\75rl(http://x/*.png)'], ['c', 'd']]);
  assert.deepEqual(declarations('.a { --i: #url(a); c: d; }'), [['--i', '#url(a)'], ['c', 'd']]);
});

test('what only looks like url( is read as a function: its string can hold a )', () => {
  for (const name of ['myurl', '-url', '_url', '1url', 'éurl']) {
    assert.deepEqual(declarations(`.a { b: ${name}(a ")" ); c: d; }`), [['b', `${name}(a ")" )`], ['c', 'd']], name);
  }
  assert.deepEqual(declarations('.a { b: url( "x)" ); c: d; }'), [['b', 'url( "x)" )'], ['c', 'd']]);
  assert.deepEqual(declarations(".a { b: url('x)'); c: d; }"), [['b', "url('x)')"], ['c', 'd']]);
});

test('empty statements, a first level statement starting with --, a second colon, form feeds, a no-break space', () => {
  assert.deepEqual(declarations('.a { ; b: 1;; c: 2; }'), [['b', '1'], ['c', '2']]);
  assert.deepEqual(preludes('--a { } .b { }'), ['--a', '.b']);
  assert.deepEqual(declarations('.a { --b: x:y; c: 1; }'), [['--b', 'x:y'], ['c', '1']]);
  assert.deepEqual(declarations('.a {\fb:\f1\f; }'), [['b', '1']]);
  assert.deepEqual(declarations('.a { b: 1\u00a0; \u00a0c: 2; }'), [['b', '1\u00a0']]);
});

test('between two rules <!-- and --> count for nothing', () => {
  assert.deepEqual(preludes('<!--\n.a {}\n--> .b {}\n<!---->'), ['.a', '.b']);
  assert.deepEqual(preludes('.a <!-- {}'), ['.a <!--']);
});

test('comments leave the words apart: they join nothing, and a no-break space is kept', () => {
  assert.deepEqual(preludes('.a/**/b {} .a /* note */ {} .a/* x */.c {} :root/**/[x] {} .a/**//**/b {} \u00a0.a {}'), ['.a b', '.a', '.a.c', ':root[x]', '.a b', '\u00a0.a']);
  assert.deepEqual(declarations('.a { col/**/or: red; color/**/: blue; }'), [['color', 'blue']]);
});

test('a selector list is split at the commas outside strings, escapes, parentheses and brackets', () => {
  assert.deepEqual(selectorsOf(':not(a, b), [t="a, :root"],\n[x=(], y] , .a\\,b,:root'), [':not(a, b)', '[t="a, :root"]', '[x=(], y]', '.a\\,b', ':root']);
  assert.deepEqual(selectorsOf('.w\\(x, :root'), ['.w\\(x', ':root']);
  assert.deepEqual(selectorsOf('[t=")"], :root'), ['[t=")"]', ':root']);
});

test('the rules inside a grouping rule', () => {
  const text = '@layer a { .x { b: 1; } @media print { .y {} } }';
  const [layer] = rulesIn(sheet(text));
  assert.deepEqual(rulesWithin(sheet(text), layer!).map((rule) => preludeOf(sheet(text), rule)), ['.x', '@media print']);
});

test('a value that holds the next declaration (a missing ;) is refused with the line where it starts', () => {
  const check = (text: string) => {
    const [rule] = rulesIn(sheet(text));
    checkEnded(sheet(text), declarationsIn(text, bodyItems(sheet(text), rule!))[0]!.item);
  };
  const error = refusal('semicolon', 'a semicolon is missing before the next declaration', 2);
  for (const value of ['x)\n  b: 1', 'x]\n  b: 1', '(]\n)\n  b: 1', '[a] 1fr\n  b: 1', '\n  b: 1', '\r\n  --b: 2', '\n  progid:x', 'red\n  margin: 1px', 'red\r\n  --b : 2', 'red\r  /* x */ -moz-y/* z */: 1', 'f(1)\f  b: 2']) refused(() => check(`.a {\n  color: ${value};\n}`), ...error);
  refused(() => check('.a {\n  --x: {}\n  b: 1;\n}'), ...error);
  for (const value of ['a:b', 'red\n  blue', '"x\\\n b: 1"', 'f(\n b: 1)', '{\n b: 1 }', '[\n b: 1]', 'red /*\n b: 1 */', '\n  color 1s,\n  top 2s', '(]\n b: 1)']) {
    assert.doesNotThrow(() => check(`.a {\n  --x: ${value};\n}`), value);
  }
});

test('a defect is rethrown, not taken for an unreadable file', () => {
  // @ts-expect-error: a value that is null
  assert.throws(() => isSelfContained(null), TypeError);
  // @ts-expect-error: a sheet with no text
  assert.throws(() => bodyItems({ path, text: null }, { block: { open: 0, close: 3 } }), TypeError);
});

test('a backslash before a line break is part of the value with the whole line break', () => {
  assert.deepEqual(declarations('.a { b: x\\\r\n; c: x\\\n; }'), [['b', 'x\\\r\n'], ['c', 'x\\\n']]);
});

test('url written in escapes, each followed by a space or a CRLF', () => {
  for (const name of ['\\000075 \\000072 \\00006c ', '\\000075\r\n\\000072\r\n\\00006c\r\n', '\\75\r\nrl']) assert.equal(isSelfContained(`${name}(/*)`), true, name);
});

test('in a block <!-- and --> are part of the statement: the browser drops it', () => {
  assert.deepEqual(declarations('.a { --> b: 1; c: 2; }'), [['c', '2']]);
  assert.deepEqual(declarations('.a { b: 0; <!-- b: 1; c: 2; }'), [['b', '0'], ['c', '2']]);
});

test('a NUL is a name character: \\0url( is not url(', () => {
  assert.equal(isSelfContained('\u0000url(/*)'), false);
  assert.equal(isSelfContained('a\u0000url(/*)'), false);
});
