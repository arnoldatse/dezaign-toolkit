// Rules of the documents (toolkit/tools/core/documents.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../../toolkit/tools/core/documents.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('a document path is under a root, ends in .md, with plain segments', () => {
  assert.equal(d.checkPath('documents\\a\\b.md'), 'documents/a/b.md');
  const message = (path) => `Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`;
  for (const path of ['notes/a.md', 'documents/a.txt', 'documents/../a.md', 'documents/.hidden.md', 'documents/.md']) refused(() => d.checkPath(path), 'document-path', message(path));
});

test('roots', () => {
  d.checkRoot('documents');
  refused(() => d.checkRoot('x'), 'document-root', 'Not a documents folder: x');
  assert.equal(d.rootOf('documents/a.md'), 'documents');
  assert.equal(d.rootOf('architecture/docs/a.md'), 'architecture/docs');
  assert.equal(d.folderOf('documents/m/o/a.md', 'documents'), 'm/o');
});

test('the title is the first heading, else the file name', () => {
  assert.equal(d.titleOf('x\n# Title ##\ny', 'documents/a.md'), 'Title');
  assert.equal(d.titleOf('no heading', 'documents/a.md'), 'a');
});

test('the body ends with a newline and is at most 2 MB', () => {
  assert.equal(d.bodyOf('a'), 'a\n');
  assert.equal(d.bodyOf('a\n'), 'a\n');
  assert.equal(d.bodyOf(undefined), '\n');
  refused(() => d.bodyOf('x'.repeat(2_000_001)), 'document-size', 'A document is at most 2 MB');
});

test('links to canvases and pages are made again from the document folder and follow a rename', () => {
  const text = '![Flow](x "dezaign:diagram/a/flow?size=2") and [Home](y "dezaign:page/home")';
  assert.equal(d.relink(text, 'documents/a/b.md'),
    '![Flow](../../architecture/diagrams/a/flow.svg "dezaign:diagram/a/flow?size=2") and [Home](../../ui/pages/home/index.html "dezaign:page/home")');
  assert.equal(d.relink('![F](x "dezaign:diagram/old")', 'documents/b.md', (kind, id) => (kind === 'diagram' && id === 'old' ? 'new' : null)).includes('dezaign:diagram/new'), true);
});
