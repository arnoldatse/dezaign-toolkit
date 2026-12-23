// The writer of stylesheets (toolkit/tools/core/css-writer.mts): one span changes, every other byte stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { declarationsOf, preludeOf, rulesIn } from '../../dist/toolkit/tools/core/css-reader.mjs';
import { appendRule, removeDeclarations, setDeclaration } from '../../dist/toolkit/tools/core/css-writer.mjs';
import { refused } from './helpers/refused.mts';

// Each `!` below: the test builds or reads that element just above, so it is there.

const path = 'styles/a.css';
const sheet = (text: string) => ({ path, text });
const set = (text: string, name: string, value: string) => setDeclaration(sheet(text), rulesIn(sheet(text))[0]!, name, value);
const remove = (text: string, name: string) => removeDeclarations(sheet(text), rulesIn(sheet(text)), name);
const append = (text: string) => appendRule(sheet(text), '.b', 'c', 'd');

test('set replaces the value only, adds the ; that is missing', () => {
  assert.equal(set('.a {\r\n  b :  1  ;\n  c: 2;\r\n}', 'b', '3'), '.a {\r\n  b :  3  ;\n  c: 2;\r\n}');
  assert.equal(set('.a { b: 1 /* x */ }', 'b', '3'), '.a { b: 3; /* x */ }');
  assert.equal(set('.a { b: ; }', 'b', '3'), '.a { b: 3; }');
  assert.equal(set('.a { b:}', 'b', '3'), '.a { b:3;}');
  assert.equal(set('.a { b: 1; b: 2; }', 'b', '3'), '.a { b: 1; b: 3; }');
});

test('add to a blank body, with or without a line break', () => {
  assert.equal(set('.a {}', 'b', '1'), '.a {\n  b: 1;\n}');
  assert.equal(set('.a {  }\r\n', 'b', '1'), '.a {\r\n  b: 1;\r\n}\r\n');
  assert.equal(set('.a {\r\n}', 'b', '1'), '.a {\r\n  b: 1;\r\n}');
  assert.equal(set('x {}\r\n.a {\n\n}', 'c', '1'), 'x {\r\n  c: 1;\r\n}\r\n.a {\n\n}');
});

test('add to a body on one line, or after its last character with the indentation of the last declaration on its own line', () => {
  assert.equal(set('.a { b: 1; }', 'c', '2'), '.a { b: 1; c: 2; }');
  assert.equal(set('.a {/* x */}', 'c', '2'), '.a {/* x */ c: 2;}');
  assert.equal(set('.a {\n\tb: 1;\n\td: 1; e: 1; /* x */\n}', 'c', '2'), '.a {\n\tb: 1;\n\td: 1; e: 1; /* x */\n\tc: 2;\n}');
  assert.equal(set('.a { b: 1;\n}', 'c', '2'), '.a { b: 1;\n  c: 2;\n}');
  assert.equal(set('.a {\r\n    b: 1\r\n}\n', 'c', '2'), '.a {\r\n    b: 1;\r\n    c: 2;\r\n}\n');
  assert.equal(set('.a {\n  .x {}\n}', 'c', '2'), '.a {\n  .x {}\n  c: 2;\n}');
});

test('remove takes the lines of a declaration alone on them, else the spaces on one side', () => {
  assert.equal(remove('.a {\r\n  b: 1;\n  c: 2;\r\n}', 'b'), '.a {\r\n  c: 2;\r\n}');
  assert.equal(remove('.a {\n  b: 1\n   2;\n}', 'b'), '.a {\n}');
  assert.equal(remove('.a {\n  b: 1; c: 2;\n}', 'b'), '.a {\n  c: 2;\n}');
  assert.equal(remove('.a {\n  c: 2; b: 1;\n}', 'b'), '.a {\n  c: 2;\n}');
  assert.equal(remove('.a { b: 1; }', 'b'), '.a { }');
  assert.equal(remove('.a {\n  /* x */ b: 1 /* y */; /* z */\n}', 'b'), '.a {\n  /* x */ /* z */\n}');
  assert.equal(remove('.a {\n  b: 1; b: 2;\n  c: 3;\n}', 'b'), '.a {\n  c: 3;\n}');
  assert.equal(remove('.a { c: 3; }', 'b'), '.a { c: 3; }');
});

test('a rule is appended with the line ending of the file', () => {
  assert.equal(append(''), '\n.b {\n  c: d;\n}\n');
  assert.equal(append('.a {}'), '.a {}\n\n.b {\n  c: d;\n}\n');
  assert.equal(append('.a {}\n.x {}\r\n'), '.a {}\n.x {}\r\n\r\n.b {\r\n  c: d;\r\n}\r\n');
  assert.equal(append('@import url(x.css);'), '@import url(x.css);\n\n.b {\n  c: d;\n}\n');
});

test('a rule is not appended after a statement with no end', () => {
  for (const [text, line] of [['@import url(x.css)', 1], ['.a {};', 1], ['.a {}\n.b', 2]] as [string, number][]) {
    refused(() => append(text), 'css-unreadable', `styles/a.css cannot be edited safely: the last statement has no end (line ${line}). Correct the file first`, { path, problem: 'unfinished', line });
  }
});

test('the indentation is the one of the last declaration on its own line, not of a nested rule', () => {
  assert.equal(set('.a {\n  b: 1;\n\tc: 2;\n}', 'd', '3'), '.a {\n  b: 1;\n\tc: 2;\n\td: 3;\n}');
  assert.equal(set('.a {\n    .x {}\n}', 'c', '2'), '.a {\n    .x {}\n  c: 2;\n}');
});

test('an escaped space at the end of the last value stays whole', () => {
  assert.equal(set('.a { b: x\\ }', 'c', '1'), '.a { b: x\\ ; c: 1;}');
});

test('a file whose lines end with a carriage return alone', () => {
  assert.equal(set('.a {\r\tb: 1;\r}\r', 'c', '2'), '.a {\r\tb: 1;\r\tc: 2;\r}\r');
  assert.equal(remove('.a {\r  b: 1;\r  c: 2;\r}', 'b'), '.a {\r  c: 2;\r}');
  assert.equal(append('.a {}\r'), '.a {}\r\r.b {\r  c: d;\r}\r');
});

test('a declaration after a tab is removed with the tab', () => {
  assert.equal(remove('.a {\n  c: 2;\tb: 1;\n}', 'b'), '.a {\n  c: 2;\n}');
});

test('a declaration that holds the next one is neither changed nor removed; the others of the rule are', () => {
  const error: [string, string, Record<string, unknown>] = ['css-unreadable', 'styles/a.css cannot be edited safely: a semicolon is missing before the next declaration (line 2). Correct the file first', { path, problem: 'semicolon', line: 2 }];
  for (const eol of ['\n', '\r\n']) {
    const text = ['.a {', '  color: red', '  margin: 1px;', '  top: 0;', '}'].join(eol);
    refused(() => set(text, 'color', 'blue'), ...error);
    refused(() => remove(text, 'color'), ...error);
    assert.equal(set(text, 'top', '1px'), text.replace('top: 0', 'top: 1px'));
  }
});

test('every declaration of the example design is changed, added to and removed alone: the rest of each file stays', () => {
  const root = fileURLToPath(new URL('../../content/ui', import.meta.url));
  const listOf = (text: string, file: string) => {
    const read = { path: file, text };
    return rulesIn(read)
      .filter((rule) => !preludeOf(read, rule).startsWith('@'))
      .map((rule) => ({ rule, selector: preludeOf(read, rule), declarations: declarationsOf(read, rule) }));
  };
  const valuesOf = (text: string, file: string) => listOf(text, file).flatMap(({ selector, declarations }) => declarations.map(({ name, item }) => [selector, name, text.slice(item.valueStart, item.end)]));
  const swept = { changed: 0, added: 0, removed: 0 };
  for (const file of (readdirSync(root, { recursive: true }) as string[]).filter((name) => name.endsWith('.css'))) {
    const text = readFileSync(`${root}/${file}`, 'utf8');
    const read = { path: file, text };
    const before = valuesOf(text, file);
    let first = 0;
    for (const { rule, selector, declarations } of listOf(text, file)) {
      const after = first + declarations.length;
      assert.deepEqual(valuesOf(setDeclaration(read, rule, '--swept', '1'), file), before.toSpliced(after, 0, [selector, '--swept', '1']), file);
      swept.added += 1;
      for (const name of new Set(declarations.map((declaration) => declaration.name))) {
        const index = declarations.findLastIndex((declaration) => declaration.name === name);
        const { item } = declarations[index]!; // the name comes from the declarations
        const next = setDeclaration(read, rule, name, 'swept');
        assert.equal(next, `${text.slice(0, item.valueStart)}swept${item.closed ? '' : ';'}${text.slice(item.end)}`, file);
        assert.deepEqual(valuesOf(next, file), before.with(first + index, [selector, name, 'swept']), file);
        swept.changed += 1;
        const kept = before.filter((entry, at) => at < first || at >= after || entry[1] !== name);
        assert.deepEqual(valuesOf(removeDeclarations(read, [rule], name), file), kept, file);
        swept.removed += 1;
      }
      first = after;
    }
  }
  for (const [edit, count] of Object.entries(swept)) assert.notEqual(count, 0, edit);
});
