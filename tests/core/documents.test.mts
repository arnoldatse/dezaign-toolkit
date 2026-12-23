// Rules of the documents (toolkit/tools/core/documents.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../../dist/toolkit/tools/core/documents.mjs';
import { refused } from './helpers/refused.mts';

test('a document path is under a root, ends in .md, with plain segments; backslashes become /', () => {
  assert.equal(d.checkPath('documents\\a\\b.md'), 'documents/a/b.md');
  assert.equal(d.checkPath('architecture/docs/x/y-1_2.md'), 'architecture/docs/x/y-1_2.md');
  const message = (path: string | undefined) => `Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`;
  for (const path of ['notes/a.md', 'documents/a.txt', 'documents/../a.md', 'documents/.hidden.md', 'documents/.md', 'documents/', 'documents/a/.md', undefined, 'documents/a b.md', 'documents/a..b.md', 'documents/-a.md', 'documents/_a.md']) {
    refused(() => d.checkPath(path), 'document-path', message(path), { path });
  }
});

test('roots, frozen', () => {
  d.checkRoot('documents');
  d.checkRoot('architecture/docs');
  refused(() => d.checkRoot('x'), 'document-root', 'Not a documents folder: x', { root: 'x' });
  assert.deepEqual([...d.ROOTS], ['documents', 'architecture/docs']);
  assert.equal(Object.isFrozen(d.ROOTS), true);
  assert.deepEqual([d.rootOf('documents/a.md'), d.rootOf('architecture/docs/a.md')], ['documents', 'architecture/docs']);
  assert.deepEqual([d.folderOf('documents/m/o/a.md', 'documents'), d.folderOf('documents/a.md', 'documents')], ['m/o', '']);
});

test('the title is the first level-one heading, else the file name', () => {
  assert.equal(d.titleOf('x\n# Title ##\ny', 'documents/a.md'), 'Title');
  assert.equal(d.titleOf('## Sub\n# Main\n', 'documents/a.md'), 'Main');
  assert.equal(d.titleOf('no heading', 'documents/m/a-b.md'), 'a-b');
});

test('the body ends with a newline and is at most 2 MB', () => {
  assert.deepEqual([d.bodyOf('a'), d.bodyOf('a\n'), d.bodyOf(undefined)], ['a\n', 'a\n', '\n']);
  assert.equal(d.bodyOf('x'.repeat(2_000_000)).length, 2_000_001);
  refused(() => d.bodyOf('x'.repeat(2_000_001)), 'document-size', 'A document is at most 2 MB');
});

test('links to canvases and pages are made again from the document folder', () => {
  const text = '![Flow](x "dezaign:diagram/a/flow?size=2") and [Home](y "dezaign:page/home") and ![W](z "dezaign:wireframe/m/w")';
  assert.equal(d.relink(text, 'documents/a/b.md'),
    '![Flow](../../architecture/diagrams/a/flow.svg "dezaign:diagram/a/flow?size=2") and [Home](../../ui/pages/home/index.html "dezaign:page/home") and ![W](../../ui/wireframes/m/w.svg "dezaign:wireframe/m/w")');
  assert.equal(d.relink('![F](x "dezaign:diagram/f")', 'documents/b.md'), '![F](../architecture/diagrams/f.svg "dezaign:diagram/f")');
  assert.equal(d.relink('![F](x "dezaign:diagram/f")', 'b.md'), '![F](../architecture/diagrams/f.svg "dezaign:diagram/f")');
  assert.equal(d.relink('no link here', 'documents/b.md'), 'no link here');
});

test('a link follows a rename of its target, and only that target', () => {
  const rename = (kind: string, id: string) => (kind === 'diagram' && id === 'old' ? 'new' : null);
  assert.equal(d.relink('![F](x "dezaign:diagram/old")', 'documents/b.md', rename), '![F](../architecture/diagrams/new.svg "dezaign:diagram/new")');
  assert.equal(d.relink('![F](x "dezaign:wireframe/old")', 'documents/b.md', rename), '![F](../ui/wireframes/old.svg "dezaign:wireframe/old")');
});

test('the day of a file is the UTC day of its time', () => {
  assert.equal(d.dayOf(Date.UTC(2026, 11, 1, 23, 59, 59, 999)), '2026-12-01');
  assert.equal(d.dayOf(Date.UTC(2026, 11, 2, 0, 0, 0, 0)), '2026-12-02');
  assert.equal(d.dayOf(0), '1970-01-01');
});

test('the title is read as in 0.1.x: closing # dropped, a # alone takes the next line that says something', () => {
  for (const [text, title] of [['# C#', 'C'], ['# #', '#'], ['#\tTitle', 'Title'], ['#\n\n  Next ##\n', 'Next'], ['# \r\n## Sub', '## Sub'], ['#\n###', '#'], ['#', 'a'], ['# \n', 'a'], ['#x\n# y', 'y']] as [string, string][]) assert.equal(d.titleOf(text, 'documents/a.md'), title, JSON.stringify(text));
});

test('a long run of spaces in a title is read in one pass', () => {
  const spaces = ' '.repeat(50000);
  const started = performance.now();
  assert.equal(d.titleOf(`# a${spaces}b`, 'documents/a.md'), `a${spaces}b`);
  assert.equal(performance.now() - started < 1000, true);
});

test('a link to a page is made again with a query the screens read, or with &; any other query leaves it (DT-39)', () => {
  const link = (query: string) => `[H](y "dezaign:page/home${query}")`;
  assert.equal(d.relink(link('?a=1&b=é'), 'b.md'), '[H](../ui/pages/home/index.html "dezaign:page/home?a=1&b=é")');
  for (const query of ['?a<b', '?a>b', '?`a`', '?a\u0000b']) assert.equal(d.relink(link(query), 'b.md'), link(query), query);
});
