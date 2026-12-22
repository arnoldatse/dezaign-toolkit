// Rules of the style edits (toolkit/tools/core/styles.mts): exact literals observed from 0.1.x, except the values
// holding `$`, written as typed since DT-30.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDeclaration, editRule } from '../../dist/toolkit/tools/core/styles.mjs';
import { refused } from './helpers/refused.mjs';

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
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '.a {\n  color: blue;\n}\n');
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'margin', '0'), '.a {\n  color: red;\n  margin: 0;\n}\n');
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'color', ''), '.a {\n}\n');
  assert.equal(editRule('.a {\n  border-top: 1px;\n}\n', '.a', 'border', '0'), '.a {\n  border-top: 1px;\n  border: 0;\n}\n');
  assert.equal(editRule('.a {\n  border-top: 1px;\n  border: 2px;\n}\n', '.a', 'border', '0'), '.a {\n  border-top: 1px;\n  border: 0;\n}\n');
  assert.equal(editRule('.a {}\n', '.a', 'color', 'red'), '.a {\n  color: red;}\n');
  assert.equal(editRule('.a {\n\n}\n', '.a', 'color', 'red'), '.a {\n\n\n  color: red;}\n'); // quirk of 0.1.x, kept: a blank body
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'margin', '', '\n'), '.a {\n  color: red;\n}\n');
});

test('editRule adds a missing rule, with the newline of the file', () => {
  assert.equal(editRule('', '.b', 'color', 'red'), '\n.b {\n  color: red;\n}\n');
  assert.equal(editRule('.a {}', '.b', 'color', 'red'), '.a {}\n\n.b {\n  color: red;\n}\n');
  assert.equal(editRule('.a {}\r\n', '.b', 'color', 'red', '\r\n'), '.a {}\r\n\r\n.b {\r\n  color: red;\r\n}\r\n');
  assert.equal(editRule('.a {}\n', '.b', 'color', ''), '.a {}\n');
});

test('only a top-level rule is edited: not one inside @media, after a comment, an @import or an unclosed rule', () => {
  const media = '@media (min-width: 1px) {\n.a {\n  color: red;\n}\n}\n';
  assert.equal(editRule(media, '.a', 'color', 'blue'), `${media}\n.a {\n  color: blue;\n}\n`);
  assert.equal(editRule('/* note */\n.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '/* note */\n.a {\n  color: blue;\n}\n');
  assert.equal(editRule('@import url(x.css);\n.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '@import url(x.css);\n.a {\n  color: blue;\n}\n');
  assert.equal(editRule('/* never closed\n.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '/* never closed\n.a {\n  color: red;\n}\n\n.a {\n  color: blue;\n}\n');
  assert.equal(editRule('.a {\n  color: red;\n', '.a', 'color', 'blue'), '.a {\n  color: red;\n\n.a {\n  color: blue;\n}\n');
  assert.equal(editRule('.a .b {\n  color: red;\n}\n', '.a', 'color', 'blue'), '.a .b {\n  color: red;\n}\n\n.a {\n  color: blue;\n}\n');
});

test('editRule: a rule whose body holds a nested block is closed by its own brace', () => {
  assert.equal(editRule('.a {\n  color: red;\n  .b { color: blue; }\n}\n.c { x: 1; }\n', '.a', 'margin', '0'), '.a {\n  color: red;\n  .b { color: blue; }\n  margin: 0;\n}\n.c { x: 1; }\n');
  assert.equal(editRule('.a {\n  color: red;\n  .b { color: blue; }\n}\n', '.a', 'color', 'green'), '.a {\n  color: green;\n  .b { color: blue; }\n}\n');
});

test('a value holding the patterns of String.replace is written as typed, in a changed, added or new declaration', () => {
  for (const value of ['$&', '$`', "$'", '$1', '$$']) {
    assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'color', value), `.a {\n  color: ${value};\n}\n`, value);
    assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'margin', value), `.a {\n  color: red;\n  margin: ${value};\n}\n`, value);
    assert.equal(editRule('', '.b', 'color', value), `\n.b {\n  color: ${value};\n}\n`, value);
  }
});

test('a changed declaration keeps its indentation as written', () => {
  assert.equal(editRule('.a {\n\tcolor: red;\n}\n', '.a', 'color', 'blue'), '.a {\n\tcolor: blue;\n}\n');
});

test('a space before the colon of a declaration does not hide it', () => {
  assert.equal(editRule('.a {\n  color : blue;\n}\n', '.a', 'color', 'red'), '.a {\n  color: red;\n}\n');
});
