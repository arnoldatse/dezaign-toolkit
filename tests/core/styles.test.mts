// Rules of the style edits (toolkit/tools/core/styles.mts): exact literals observed from 0.1.x, except the values
// holding `$`, written as typed since DT-30, and the writing of CSS since DT-66 (plan 2026-12-22, section 2.7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDeclaration, editRule } from '../../dist/toolkit/tools/core/styles.mjs';
import { refused } from './helpers/refused.mts';

const edit = (text: string, selector: string, property: string, value: string) => editRule(text, 'styles/base.css', { selector, property, value });
const unreadable = (problem: string, words: string, line: number): [string, string, Record<string, unknown>] => ['css-unreadable', `styles/base.css cannot be edited safely: ${words} (line ${line}). Correct the file first`, { path: 'styles/base.css', problem, line }];

const good = { file: 'styles/base.css', selector: '.a', property: 'color', value: 'red' };

test('a valid request is returned with its value trimmed', () => {
  assert.deepEqual(checkDeclaration({ file: 'pages/home/page.css', selector: '.card', property: 'color', value: ' red ' }), { file: 'pages/home/page.css', selector: '.card', property: 'color', value: 'red' });
});

test('the editable stylesheets: a page, a component or a base style, of the shared space or of a space', () => {
  for (const file of ['pages/home/page.css', 'components/btn/btn.css', 'styles/base.css', 'client/web/pages/home/page.css', 'client/components/btn/hover.css', 'client/web/styles/x.css']) {
    assert.equal(checkDeclaration({ ...good, file }).file, file, file);
  }
  for (const file of ['../x.css', 'pages/home/other.css', 'components/btn.css', 'Client/styles/x.css', 'styles/a/b.css', undefined]) {
    refused(() => checkDeclaration({ ...good, file }), 'style-file', `Not an editable stylesheet: ${file}`, { file });
  }
});

test('selector: one class; property: lowercase words, a leading dash allowed; value: no ; { } < > \\, at most 300', () => {
  assert.equal(checkDeclaration({ ...good, selector: '.card-2' }).selector, '.card-2');
  for (const selector of ['a b', '.a.b', '.1a', '#a', undefined]) refused(() => checkDeclaration({ ...good, selector }), 'style-selector', `Only a single class selector can be edited: ${selector}`, { selector });
  assert.equal(checkDeclaration({ ...good, property: '-webkit-box' }).property, '-webkit-box');
  for (const property of ['Color', '1a', 'a_b', '--x', undefined]) refused(() => checkDeclaration({ ...good, property }), 'style-property', `Not a CSS property: ${property}`, { property });
  assert.equal(checkDeclaration({ ...good, value: 'x'.repeat(300) }).value.length, 300);
  for (const value of ['a;b', 'a{b', 'a}b', 'a<b', 'a>b', 'a\\b', 'x'.repeat(301)]) refused(() => checkDeclaration({ ...good, value }), 'style-value', `Not an acceptable value: ${value}`, { value });
  assert.equal(checkDeclaration({ ...good, value: '' }).value, '');
  assert.equal(checkDeclaration({ ...good, value: undefined }).value, '');
});

test('editRule changes, adds, removes a declaration; the property must match whole (border is not border-top)', () => {
  assert.equal(edit('.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '.a {\n  color: blue;\n}\n');
  assert.equal(edit('.a {\n  color: red;\n}\n', '.a', 'margin', '0'), '.a {\n  color: red;\n  margin: 0;\n}\n');
  assert.equal(edit('.a {\n  color: red;\n}\n', '.a', 'color', ''), '.a {\n}\n');
  assert.equal(edit('.a {\n  border-top: 1px;\n}\n', '.a', 'border', '0'), '.a {\n  border-top: 1px;\n  border: 0;\n}\n');
  assert.equal(edit('.a {\n  border-top: 1px;\n  border: 2px;\n}\n', '.a', 'border', '0'), '.a {\n  border-top: 1px;\n  border: 0;\n}\n');
  assert.equal(edit('.a {}\n', '.a', 'color', 'red'), '.a {\n  color: red;\n}\n');
  assert.equal(edit('.a {\n\n}\n', '.a', 'color', 'red'), '.a {\n  color: red;\n\n}\n');
  assert.equal(edit('.a {\n  color: red;\n}\n', '.a', 'margin', ''), '.a {\n  color: red;\n}\n');
});

test('editRule adds a missing rule, with the newline of the file', () => {
  assert.equal(edit('', '.b', 'color', 'red'), '\n.b {\n  color: red;\n}\n');
  assert.equal(edit('.a {}', '.b', 'color', 'red'), '.a {}\n\n.b {\n  color: red;\n}\n');
  assert.equal(edit('.a {}\r\n', '.b', 'color', 'red'), '.a {}\r\n\r\n.b {\r\n  color: red;\r\n}\r\n');
  assert.equal(edit('.a {}\n', '.b', 'color', ''), '.a {}\n');
});

test('only a top-level rule is edited: not one inside @media, after a comment, an @import or an unclosed rule', () => {
  const media = '@media (min-width: 1px) {\n.a {\n  color: red;\n}\n}\n';
  assert.equal(edit(media, '.a', 'color', 'blue'), `${media}\n.a {\n  color: blue;\n}\n`);
  assert.equal(edit('/* note */\n.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '/* note */\n.a {\n  color: blue;\n}\n');
  assert.equal(edit('@import url(x.css);\n.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '@import url(x.css);\n.a {\n  color: blue;\n}\n');
  refused(() => edit('/* never closed\n.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), ...unreadable('comment', 'a comment is not closed', 1));
  refused(() => edit('.a {\n  color: red;\n', '.a', 'color', 'blue'), ...unreadable('block', 'a brace is not closed', 1));
  assert.equal(edit('.a .b {\n  color: red;\n}\n', '.a', 'color', 'blue'), '.a .b {\n  color: red;\n}\n\n.a {\n  color: blue;\n}\n');
});

test('editRule: a rule whose body holds a nested block is closed by its own brace', () => {
  assert.equal(edit('.a {\n  color: red;\n  .b { color: blue; }\n}\n.c { x: 1; }\n', '.a', 'margin', '0'), '.a {\n  color: red;\n  .b { color: blue; }\n  margin: 0;\n}\n.c { x: 1; }\n');
  assert.equal(edit('.a {\n  color: red;\n  .b { color: blue; }\n}\n', '.a', 'color', 'green'), '.a {\n  color: green;\n  .b { color: blue; }\n}\n');
});

test('a value holding the patterns of String.replace is written as typed, in a changed, added or new declaration', () => {
  for (const value of ['$&', '$`', "$'", '$1', '$$']) {
    assert.equal(edit('.a {\n  color: red;\n}\n', '.a', 'color', value), `.a {\n  color: ${value};\n}\n`, value);
    assert.equal(edit('.a {\n  color: red;\n}\n', '.a', 'margin', value), `.a {\n  color: red;\n  margin: ${value};\n}\n`, value);
    assert.equal(edit('', '.b', 'color', value), `\n.b {\n  color: ${value};\n}\n`, value);
  }
});

test('a changed declaration keeps its indentation as written', () => {
  assert.equal(edit('.a {\n\tcolor: red;\n}\n', '.a', 'color', 'blue'), '.a {\n\tcolor: blue;\n}\n');
});

test('a space before the colon of a declaration does not hide it', () => {
  assert.equal(edit('.a {\n  color : blue;\n}\n', '.a', 'color', 'red'), '.a {\n  color : red;\n}\n');
});

test('a rule written on one line keeps its other declarations (changed, removed, added)', () => {
  const sheet = '.a { color: red; margin: 0; }\n';
  assert.equal(edit(sheet, '.a', 'color', 'blue'), '.a { color: blue; margin: 0; }\n');
  assert.equal(edit(sheet, '.a', 'color', ''), '.a { margin: 0; }\n');
  assert.equal(edit(sheet, '.a', 'margin', ''), '.a { color: red; }\n');
  assert.equal(edit(sheet, '.a', 'top', '1px'), '.a { color: red; margin: 0; top: 1px; }\n');
});

test('a declaration written on several lines is changed or removed whole', () => {
  const sheet = '.a {\n  box-shadow: 0 0 1px red,\n    0 0 2px blue;\n  color: red;\n}\n';
  assert.equal(edit(sheet, '.a', 'box-shadow', 'none'), '.a {\n  box-shadow: none;\n  color: red;\n}\n');
  assert.equal(edit(sheet, '.a', 'box-shadow', ''), '.a {\n  color: red;\n}\n');
});

test('a last declaration without its semicolon: changed, removed, or followed by a new one that stays valid', () => {
  const sheet = '.a {\n  color: red\n}\n.c { x: 1 }\n';
  assert.equal(edit(sheet, '.a', 'color', 'blue'), '.a {\n  color: blue;\n}\n.c { x: 1 }\n');
  assert.equal(edit(sheet, '.a', 'color', ''), '.a {\n}\n.c { x: 1 }\n');
  assert.equal(edit(sheet, '.a', 'top', '0'), '.a {\n  color: red;\n  top: 0;\n}\n.c { x: 1 }\n');
  assert.equal(edit('.a { color: red }', '.a', 'top', '0'), '.a { color: red; top: 0; }');
  assert.equal(edit('.a {\n  color: red\n  /* group */\n}\n', '.a', 'top', '0'), '.a {\n  color: red;\n  /* group */\n  top: 0;\n}\n');
});

test('an empty rule, comments with no space around them, braces with no space, a rule after * {}', () => {
  assert.equal(edit('.a { }', '.a', 'color', 'red'), '.a {\n  color: red;\n}');
  assert.equal(edit('.a{}', '.a', 'color', ''), '.a{}');
  assert.equal(edit('/*x*/.a{/*y*/color:red/*z*/}', '.a', 'color', 'blue'), '/*x*/.a{/*y*/color:blue;/*z*/}');
  assert.equal(edit('* {}\n.a{color:red;}', '.a', 'color', 'blue'), '* {}\n.a{color:blue;}');
  assert.equal(edit('.a /* note */ {\n  color: red;\n}\n', '.a', 'color', 'blue'), '.a /* note */ {\n  color: blue;\n}\n');
  refused(() => edit('* {}\n.a {\n  color: red;\n}\n/* open', '.a', 'color', 'blue'), ...unreadable('comment', 'a comment is not closed', 5));
});

test('the same property twice: setting changes the last, removing removes both', () => {
  const sheet = '.a {\n  height: 100vh;\n  height: 100dvh;\n}\n';
  assert.equal(edit(sheet, '.a', 'height', '1px'), '.a {\n  height: 100vh;\n  height: 1px;\n}\n');
  assert.equal(edit(sheet, '.a', 'height', ''), '.a {\n}\n');
});

test('a value that would swallow what follows is refused', () => {
  for (const value of ['calc(1px + 2px', "'", 'a)', 'red /* x']) {
    refused(() => checkDeclaration({ ...good, value }), 'style-value', `Not an acceptable value: ${value}`, { value });
  }
  assert.equal(checkDeclaration({ ...good, value: 'red /* x */' }).value, 'red /* x */');
});

test('the first rule written with exactly the class is edited, never one that lists it with others', () => {
  assert.equal(edit('.a { x: 1; }\n.a { x: 2; }', '.a', 'x', '3'), '.a { x: 3; }\n.a { x: 2; }');
  assert.equal(edit('.a, .b { x: 1; }', '.a', 'x', '3'), '.a, .b { x: 1; }\n\n.a {\n  x: 3;\n}\n');
  assert.equal(edit('.a/**/b { x: 1; }', '.a', 'x', ''), '.a/**/b { x: 1; }');
  assert.equal(edit('\u00a0.a { x: 1; }\n.a { x: 2; }', '.a', 'x', '3'), '\u00a0.a { x: 1; }\n.a { x: 3; }');
});

test('a selector with no block is not a rule: nothing to remove, and nothing is added after it', () => {
  assert.equal(edit('.b {}\n.a', '.a', 'color', ''), '.b {}\n.a');
  refused(() => edit('.b {}\n.a', '.a', 'color', 'red'), ...unreadable('unfinished', 'the last statement has no end', 2));
});

test('a declaration the browser drops is not taken for the property', () => {
  assert.equal(edit('.a { color: red; \u00a0color: green; }', '.a', 'color', 'blue'), '.a { color: blue; \u00a0color: green; }');
  assert.equal(edit('.a { col/**/or: red; }', '.a', 'color', 'blue'), '.a { col/**/or: red; color: blue; }');
});

test('a missing ; before the next declaration: the property is neither changed nor removed', () => {
  const sheet = '.a {\n  color: red\n  margin: 1px;\n}\n';
  const error = unreadable('semicolon', 'a semicolon is missing before the next declaration', 2);
  refused(() => edit(sheet, '.a', 'color', 'blue'), ...error);
  refused(() => edit(sheet, '.a', 'color', ''), ...error);
});

test('rules between <!-- and --> are edited and added to', () => {
  assert.equal(edit('<!--\n.a { color: red; }\n-->', '.a', 'color', 'blue'), '<!--\n.a { color: blue; }\n-->');
  assert.equal(edit('<!--\n.a {}\n-->', '.b', 'color', 'red'), '<!--\n.a {}\n-->\n\n.b {\n  color: red;\n}\n');
});

test('a file, selector, property or value that is not a text the toolkit accepts', () => {
  for (const [field, code, words] of [['file', 'style-file', 'Not an editable stylesheet'], ['selector', 'style-selector', 'Only a single class selector can be edited'], ['property', 'style-property', 'Not a CSS property']] as [keyof typeof good, string, string][]) {
    const array = [good[field]];
    refused(() => checkDeclaration({ ...good, [field]: array }), code, `${words}: ${good[field]}`, { [field]: array });
  }
  for (const value of ['#url(/*)', '@url(/*)']) refused(() => checkDeclaration({ ...good, value }), 'style-value', `Not an acceptable value: ${value}`, { value });
});

test('a missing ; is seen after a ) or ] that matches nothing, and after an empty value', () => {
  const error = unreadable('semicolon', 'a semicolon is missing before the next declaration', 2);
  for (const value of [' x)', ' x]', '']) {
    for (const eol of ['\n', '\r\n']) {
      const sheet = ['.a {', `  color:${value}`, '  margin: 1px;', '}'].join(eol);
      refused(() => edit(sheet, '.a', 'color', 'red'), ...error);
      refused(() => edit(sheet, '.a', 'color', ''), ...error);
    }
  }
  assert.equal(edit('.a {\n  transition:\n    color 1s;\n}', '.a', 'transition', 'none'), '.a {\n  transition:\n    none;\n}');
});

test('a value with a NUL is refused for a declaration', () => {
  for (const value of ['\u0000url(/*)', 'a\u0000url(/*)']) refused(() => checkDeclaration({ ...good, value }), 'style-value', `Not an acceptable value: ${value}`, { value });
});

test('a tab after a removed declaration goes with its line', () => {
  assert.equal(edit('.a {\n  b: 1;\t\n  c: 2;\n}', '.a', 'b', ''), '.a {\n  c: 2;\n}');
});
