// Rules of the style edits (toolkit/tools/core/styles.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDeclaration, editRule } from '../../toolkit/tools/core/styles.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

test('a valid request is returned with its value trimmed', () => {
  assert.deepEqual(checkDeclaration({ file: 'pages/home/page.css', selector: '.card', property: 'color', value: ' red ' }),
    { file: 'pages/home/page.css', selector: '.card', property: 'color', value: 'red' });
});

test('each bad part is refused with today\'s message and a code', () => {
  const good = { file: 'styles/base.css', selector: '.a', property: 'color', value: 'red' };
  const cases = [
    [{ ...good, file: '../x.css' }, 'style-file', 'Not an editable stylesheet: ../x.css'],
    [{ ...good, selector: 'a b' }, 'style-selector', 'Only a single class selector can be edited: a b'],
    [{ ...good, property: 'Color' }, 'style-property', 'Not a CSS property: Color'],
    [{ ...good, value: 'a;b' }, 'style-value', 'Not an acceptable value: a;b'],
  ];
  for (const [request, code, message] of cases) {
    assert.throws(() => checkDeclaration(request), (error) => error instanceof DesignError && error.code === code && error.message === message);
  }
});

test('an empty value is accepted (it removes the declaration)', () => {
  assert.equal(checkDeclaration({ file: 'styles/base.css', selector: '.a', property: 'color', value: '' }).value, '');
});

test('editRule changes, adds, removes a declaration and adds a missing rule', () => {
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'color', 'blue'), '.a {\n  color: blue;\n}\n');
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'margin', '0'), '.a {\n  color: red;\n  margin: 0;\n}\n');
  assert.equal(editRule('.a {\n  color: red;\n}\n', '.a', 'color', ''), '.a {\n}\n');
  assert.equal(editRule('', '.b', 'color', 'red'), '\n.b {\n  color: red;\n}\n');
  assert.equal(editRule('.a {}\n', '.b', 'color', ''), '.a {}\n');
});

test('a rule inside @media is not edited: a new top-level rule is added', () => {
  const text = '@media (min-width: 1px) {\n.a {\n  color: red;\n}\n}\n';
  assert.equal(editRule(text, '.a', 'color', 'blue'), `${text}\n.a {\n  color: blue;\n}\n`);
});
