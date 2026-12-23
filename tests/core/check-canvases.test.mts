// The rules of `npm run check` about the wireframes, the diagrams and the documents (core/check-canvases.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagramProblems, embedTarget, embedWarnings, wireframeProblems } from '../../dist/toolkit/tools/core/check-canvases.mjs';
import type { Read } from '../../dist/toolkit/tools/core/check-canvases.mjs';

const today = '2026-01-01';
const wire = (id: string) => JSON.stringify({ id, title: 'T' });
const read = (entries: Record<string, string | Read>): Map<string, Read> => new Map(Object.entries(entries).map(([file, value]) => [file, typeof value === 'string' ? { text: value } : value]));
const at = (json: number, svg: number | null) => ({ json, svg });
// the message of the JSON parser of the Node that runs the tests (its wording changes from one version to the next)
const jsonError = (text: string) => {
  try {
    JSON.parse(text);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('that text is JSON');
};

test('wireframes: a good one, named after its id, with a fresh image, has no problem; a folder is part of its id', () => {
  const files = ['home.json', 'home.svg', 'mobile/start.json', 'mobile/start.svg'];
  const reads = read({ 'home.json': wire('home'), 'mobile/start.json': wire('mobile/start') });
  const times = new Map([['home.json', at(5000, 5000)], ['mobile/start.json', at(5000, 4000)]]);
  assert.deepEqual(wireframeProblems({ files, reads, times, today }), { errors: [], warnings: [] });
});

test('wireframes: an unreadable file, a text that is not JSON, a wrong id', () => {
  const files = ['a.json', 'b.json', 'c.json'];
  const reads = read({ 'a.json': { error: 'EISDIR: illegal operation on a directory, read' }, 'b.json': '{nope', 'c.json': wire('other') });
  const times = new Map([['c.json', at(1, 1)]]);
  assert.deepEqual(wireframeProblems({ files, reads, times, today }), {
    errors: [
      'wireframes/a.json: EISDIR: illegal operation on a directory, read',
      `wireframes/b.json: ${jsonError('{nope')}`,
      'wireframes/c.json: its id is other, the file must be named other.json',
    ],
    warnings: [],
  });
});

test('wireframes: the image missing, older than its JSON by more than a second, or an image with no JSON', () => {
  const files = ['a.json', 'b.json', 'c.json', 'c.svg', 'orphan.svg', 'x/y.svg'];
  const reads = read({ 'a.json': wire('a'), 'b.json': wire('b'), 'c.json': wire('c') });
  const times = new Map([['a.json', at(5000, null)], ['b.json', at(5001, 4000)], ['c.json', at(5000, 4000)]]);
  assert.deepEqual(wireframeProblems({ files, reads, times, today }), {
    errors: [],
    warnings: [
      'wireframes/a.svg: missing (npm run wireframes -- svg makes it)',
      'wireframes/b.svg: older than its JSON (npm run wireframes -- svg makes it again)',
      'wireframes/orphan.svg: no orphan.json (the JSON is the source)',
      'wireframes/x/y.svg: no x/y.json (the JSON is the source)',
    ],
  });
});

const diagram = (id: string, over: object = {}) => JSON.stringify({ id, title: 'D', nodes: [{ id: 'n1', shape: 'box', x: 0, y: 0 }, { id: 'n2', shape: 'box', x: 100, y: 0 }], links: [], ...over });

test('diagrams: a good one has no problem; the unknown shapes are dropped by the rule, not reported', () => {
  const reads = read({ 'ok.json': diagram('ok') });
  assert.deepEqual(diagramProblems({ files: ['ok.json', 'ok.svg'], reads, times: new Map([['ok.json', at(9000, 9000)]]), today, shapeIds: new Set(['box']) }), { errors: [], warnings: [] });
});

test('diagrams: a text that is not JSON, a wrong id, the image missing or older', () => {
  const files = ['bad.json', 'name.json', 'old.json', 'old.svg'];
  const reads = read({ 'bad.json': 'x', 'name.json': diagram('zzz'), 'old.json': diagram('old') });
  const times = new Map([['name.json', at(1, null)], ['old.json', at(9000, 1000)]]);
  assert.deepEqual(diagramProblems({ files, reads, times, today, shapeIds: new Set(['box']) }), {
    errors: [
      `architecture/diagrams/bad.json: ${jsonError('x')}`,
      'architecture/diagrams/name.json: its id is zzz, the file must be named zzz.json',
    ],
    warnings: ['architecture/diagrams/name.svg: missing (npm run diagrams -- svg makes it)', 'architecture/diagrams/old.svg: older than its JSON (npm run diagrams -- svg makes it again)'],
  });
});

test('diagrams: a link to an element that does not exist, or from an element to itself, is a warning (dropped at the next save)', () => {
  // four links, one kept: the one to a ghost, the one to itself and the one from a ghost are dropped
  const raw = diagram('lk', { links: [{ from: 'n1', to: 'ghost' }, { from: 'n1', to: 'n1' }, { from: 'q', to: 'n1' }, { from: 'n1', to: 'n2' }] });
  const result = diagramProblems({ files: ['lk.json'], reads: read({ 'lk.json': raw }), times: new Map([['lk.json', at(1, 1)]]), today, shapeIds: new Set(['box']) });
  assert.deepEqual(result, { errors: [], warnings: ['architecture/diagrams/lk.json: 3 link(s) to an element that does not exist (dropped at the next save)'] });
});

test('diagrams: a diagram with no links has nothing to drop; links that all exist are not reported', () => {
  const none = JSON.stringify({ id: 'nl', title: 'D', nodes: [{ id: 'n1', shape: 'box' }] });
  const kept = diagram('kp', { links: [{ from: 'n1', to: 'n2' }] });
  const reads = read({ 'nl.json': none, 'kp.json': kept });
  const times = new Map([['nl.json', at(1, 1)], ['kp.json', at(1, 1)]]);
  assert.deepEqual(diagramProblems({ files: ['nl.json', 'kp.json'], reads, times, today, shapeIds: new Set(['box']) }), { errors: [], warnings: [] });
});

test('a document shows a canvas through its file: the diagram, the wireframe or the page of its space', () => {
  assert.equal(embedTarget({ kind: 'diagram', id: 'backend/api' }), 'architecture/diagrams/backend/api.json');
  assert.equal(embedTarget({ kind: 'wireframe', id: 'home' }), 'ui/wireframes/home.json');
  assert.equal(embedTarget({ kind: 'page', id: 'home' }), 'ui/pages/home/index.html');
  assert.equal(embedTarget({ kind: 'page', id: 'client/web/home' }), 'ui/client/web/pages/home/index.html');
});

test('a document that shows a canvas that does not exist gets a warning per embed', () => {
  const documents: Parameters<typeof embedWarnings>[0] = [
    { path: 'documents/a.md', embeds: [{ kind: 'diagram', id: 'ok' }, { kind: 'diagram', id: 'gone' }, { kind: 'wireframe', id: 'w' }] },
    { path: 'architecture/docs/b.md', embeds: [{ kind: 'page', id: 'p' }] },
    { path: 'documents/c.md', embeds: [] },
  ];
  assert.deepEqual(embedWarnings(documents, new Set(['architecture/diagrams/ok.json'])), [
    'documents/a.md: shows diagram gone, which does not exist (renamed, moved or deleted?)',
    'documents/a.md: shows wireframe w, which does not exist (renamed, moved or deleted?)',
    'architecture/docs/b.md: shows page p, which does not exist (renamed, moved or deleted?)',
  ]);
  assert.deepEqual(embedWarnings(documents, new Set(['architecture/diagrams/ok.json', 'architecture/diagrams/gone.json', 'ui/wireframes/w.json', 'ui/pages/p/index.html'])), []);
});

test('wireframes: the message of the parser, which quotes lines of the file, is one line (DT-39)', () => {
  const text = '{\n  "a": x\n}';
  const parser = jsonError(text);
  assert.equal(parser.includes('\n'), true);
  const { errors } = wireframeProblems({ files: ['b.json'], reads: read({ 'b.json': text }), times: new Map(), today });
  assert.deepEqual(errors, [`wireframes/b.json: ${parser.replace(/\s+/g, ' ')}`]);
});
