// What the documents panel does to a selection of the Markdown, and where a link leads (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSelection, insertBlock, linkTarget } from '../../dist/toolkit/lib/core/markdown-edit.js';
import type { FormatName } from '../../dist/toolkit/lib/core/markdown-edit.js';

const words = { link: 'link text', text: 'text', column: 'Column' };
const format = (name: FormatName, text: string, start: number, end: number) => formatSelection(name, text, start, end, words);

test('a link takes the selection as its label, the address selected', () => {
  assert.deepEqual(format('link', 'go here now', 3, 7), { text: 'go [here](https://) now', selection: [10, 18] });
  assert.deepEqual(format('link', 'ab', 1, 1), { text: 'a[link text](https://)b', selection: [13, 21] });
});

test('each mark around the selection, the inner text selected', () => {
  assert.deepEqual(format('bold', 'a bc d', 2, 4), { text: 'a **bc** d', selection: [4, 6] });
  assert.deepEqual(format('italic', 'a bc d', 2, 4), { text: 'a *bc* d', selection: [3, 5] });
  assert.deepEqual(format('code', 'a bc d', 2, 4), { text: 'a `bc` d', selection: [3, 5] });
  assert.deepEqual(format('strike', 'a bc d', 2, 4), { text: 'a ~~bc~~ d', selection: [4, 6] });
  assert.deepEqual(format('bold', 'ab', 1, 1), { text: 'a**text**b', selection: [3, 7] });
});

test('each line mark, on the line of the caret, the caret at its end', () => {
  const marked = (name: FormatName) => format(name, 'one\ntwo\nthree', 5, 5);
  assert.deepEqual(marked('h1'), { text: 'one\n# two\nthree', selection: [9, 9] });
  assert.deepEqual(marked('h2'), { text: 'one\n## two\nthree', selection: [10, 10] });
  assert.deepEqual(marked('h3'), { text: 'one\n### two\nthree', selection: [11, 11] });
  assert.deepEqual(marked('bullet'), { text: 'one\n- two\nthree', selection: [9, 9] });
  assert.deepEqual(marked('numbered'), { text: 'one\n1. two\nthree', selection: [10, 10] });
  assert.deepEqual(marked('task'), { text: 'one\n- [ ] two\nthree', selection: [13, 13] });
  assert.deepEqual(marked('quote'), { text: 'one\n> two\nthree', selection: [9, 9] });
});

test('a line mark on every line of the selection, from the start of the first to the end of the last', () => {
  assert.deepEqual(format('numbered', 'one\ntwo\nthree\nfour', 5, 9), { text: 'one\n1. two\n1. three\nfour', selection: [19, 19] });
  // the caret at the end of a line and at the start of the next one
  assert.deepEqual(format('bullet', 'one\ntwo', 3, 3), { text: '- one\ntwo', selection: [5, 5] });
  assert.deepEqual(format('bullet', 'one\ntwo', 4, 4), { text: 'one\n- two', selection: [9, 9] });
});

test('a line mark replaces a heading, list, task or quote mark, once, at the start of the line only', () => {
  const lines = '# a\n###### b\n- c\n* d\n+ [x] e\n- [X] f\n- [ ] g\n12. h\n3) i\n> j\n>k\n####### l\n #m\nn - o\n- - p\n**b** q\n-r\n3.14 s\n- [x]t';
  assert.equal(format('h2', lines, 0, lines.length).text, '## a\n## b\n## c\n## d\n## e\n## f\n## g\n## h\n## i\n## j\n## k\n## ####### l\n##  #m\n## n - o\n## - p\n## **b** q\n## -r\n## 3.14 s\n## [x]t');
});

test('today: a line mark at 0, on a text that starts with an empty line, writes that line twice (DT-187)', () => {
  assert.deepEqual(format('bullet', '\nabc', 0, 0), { text: '\n- \nabc', selection: [3, 3] });
});

test('a code block, a table and a rule, the caret inside', () => {
  assert.deepEqual(format('codeblock', '', 0, 0), { text: '```\n\n```\n', selection: [4, 4] });
  assert.deepEqual(format('table', '', 0, 0), { text: '| Column | Column |\n| --- | --- |\n|  |  |\n', selection: [2, 2] });
  assert.deepEqual(format('rule', 'ab', 2, 2), { text: 'ab\n\n---\n', selection: [7, 7] });
});

test('a block is set apart by an empty line, and leaves the selection after it', () => {
  assert.deepEqual(insertBlock('B', 0, 'a', 1), { text: 'a\n\nB\n', selection: [3, 3] });
  assert.deepEqual(insertBlock('B', 0, 'a\n', 2), { text: 'a\n\nB\n', selection: [3, 3] });
  assert.deepEqual(insertBlock('B', 0, 'a\n\n', 3), { text: 'a\n\nB\n', selection: [3, 3] });
  assert.deepEqual(insertBlock('B', 1, 'xy', 0), { text: 'B\nxy', selection: [1, 1] });
  assert.deepEqual(format('rule', 'a\n\nsel', 3, 6), { text: 'a\n\n---\nsel', selection: [6, 6] });
});

test('a link to a document of the design gives its path', () => {
  assert.equal(linkTarget('documents/a/b.md', 'c.md'), 'documents/a/c.md');
  assert.equal(linkTarget('documents/a/b.md', '../c.md#part'), 'documents/c.md');
  assert.equal(linkTarget('documents/a/b.md', '../../architecture/docs/d.md?x=1'), 'architecture/docs/d.md');
  assert.equal(linkTarget('architecture/docs/d.md', '/documents/a.md'), 'documents/a.md');
  assert.equal(linkTarget('documents/b.md', 'é d.md'), 'documents/%C3%A9%20d.md');
  assert.equal(linkTarget('documents/b.md', '//site/documents/a.md'), 'documents/a.md');
});

test('today: an address that cannot be read throws, and HTTP: in capitals is read as a document (DT-188)', () => {
  assert.throws(() => linkTarget('documents/b.md', '//'), { name: 'TypeError', message: 'Invalid URL' });
  assert.equal(linkTarget('documents/b.md', 'HTTP://x/documents/a.md'), 'documents/a.md');
});

test('any other link is left to the browser', () => {
  for (const href of ['http://site/documents/a.md', 'https://site/documents/a.md', 'http:documents/a.md', '#part.md', 'mailto:a@b.md',
    'c.txt', 'c.MD', '../c.md', '../architecture/c.md', '/documentsx/a.md', '/architecture/docsx/a.md', '/architecture/docs.md']) assert.equal(linkTarget('documents/b.md', href), null, href);
});
