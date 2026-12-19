// Characterization of toolkit/lib/core/diagram.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalize, parseShape, renderSvg, describe, numbered } from '../../toolkit/lib/core/diagram.js';

const shapeSvg = '<svg viewBox="0 0 100 60"><rect width="100" height="60" class="fill"/></svg>';

test('parseShape reads a shape svg', () => {
  assert.deepEqual(parseShape('box', shapeSvg), {
    id: 'box', label: 'box', title: 'box', viewBox: '0 0 100 60', text: 'inside', fit: 'stretch', zone: false, note: false,
    inner: '<rect width="100" height="60" class="fill"/>',
  });
});

test('parseShape rejects what is not a safe shape', () => {
  assert.throws(() => parseShape('b', '<p/>'), /no <svg> element/);
  assert.throws(() => parseShape('b', '<svg><rect/></svg>'), /a viewBox is needed/);
  assert.throws(() => parseShape('b', '<svg viewBox="0 0 1 1"><script/></svg>'), /no script in a shape/);
});

test('normalize, render and describe a diagram', () => {
  const shapes = new Map([['box', parseShape('box', shapeSvg)]]);
  const diagram = normalize({ id: 'overview', title: 'Overview', nodes: [{ id: 'n1', shape: 'box', x: 0, y: 0, label: 'A', note: 'first' }, { id: 'n2', shape: 'box', x: 300, y: 0, label: 'B' }], links: [{ from: 'n1', to: 'n2', note: 'flow' }] }, new Set(shapes.keys()));
  assert.equal(diagram.id, 'overview');
  assert.match(renderSvg(diagram, shapes), /^<svg/);
  assert.match(describe(diagram, shapes), /^Diagram overview: "Overview"  2 element\(s\), 1 link\(s\)  \(\d{4}-\d{2}-\d{2}\)\n\nElements, top to bottom:\n  \[1\] n1 "A" \(box\)  NOTE: first\n  n2 "B" \(box\)\n\nLinks:\n  \[2\] "A" \(box\) → "B" \(box\)  NOTE: flow$/);
  assert.deepEqual(numbered(diagram, shapes).map((entry) => [entry.kind, entry.number, entry.item.id]), [['node', 1, 'n1'], ['link', 2, 'l1']]);
});

test('the example design diagrams normalize', async () => {
  const text = await readFile(new URL('../../content/architecture/diagrams/overview.json', import.meta.url), 'utf8');
  assert.equal(normalize(JSON.parse(text)).id, 'overview');
});
