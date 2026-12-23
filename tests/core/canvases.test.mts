// Rules of the wireframes and diagrams (toolkit/tools/core/canvases.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../../dist/toolkit/tools/core/canvases.mjs';
import { refused } from './helpers/refused.mts';
import type { Diagram, Shape } from '../../dist/toolkit/lib/core/diagram.js';
import type { Wireframe } from '../../dist/toolkit/lib/core/wireframe.js';

test('ids allow folders, kebab-case only', () => {
  assert.equal(c.checkWireframeId('mobile/onboarding'), 'mobile/onboarding');
  assert.equal(c.checkDiagramId('backend/payments'), 'backend/payments');
  refused(() => c.checkWireframeId('A'), 'wireframe-id', 'Not a wireframe id: A', { id: 'A' });
  refused(() => c.checkWireframeId(undefined), 'wireframe-id', 'Not a wireframe id: undefined', { id: undefined });
  refused(() => c.checkDiagramId('a//b'), 'diagram-id', 'Not a diagram id: a//b', { id: 'a//b' });
  refused(() => c.checkDiagramId(undefined), 'diagram-id', 'Not a diagram id: undefined', { id: undefined });
  refused(() => c.checkWireframeId('a/'), 'wireframe-id', 'Not a wireframe id: a/', { id: 'a/' });
});

test('shape names and their error texts, from the toolkit or the project', () => {
  assert.deepEqual([c.isShapeId('db-main'), c.isShapeId('a/b'), c.isShapeId('Db')], [true, false, false]);
  assert.equal(c.shapeNameError('project', 'Bad.svg'), 'architecture/shapes/Bad.svg: the name must be kebab-case');
  assert.equal(c.shapeNameError('toolkit', 'Bad.svg'), 'toolkit/shapes/Bad.svg: the name must be kebab-case');
  assert.equal(c.shapeReadError('project', 'x.svg: no viewBox'), 'architecture/shapes/x.svg: no viewBox');
  assert.equal(c.shapeReadError('toolkit', 'x.svg: no viewBox'), 'toolkit/shapes/x.svg: no viewBox');
  assert.equal(c.idOfFile('a/b.json'), 'a/b');
});

test('the row of a wireframe counts its elements and its notes (numbered ones plus the free note)', () => {
  const wireframe = { id: 'w', title: 'W', page: 'home', width: 10, height: 20, elements: [{ id: 'e1', type: 'box', note: 'n' }, { id: 'e2', type: 'box' }], updated: '2026-01-01' } as Wireframe;
  assert.deepEqual(c.wireframeRow(wireframe), { id: 'w', title: 'W', page: 'home', width: 10, height: 20, elements: 2, notes: 1, updated: '2026-01-01' });
  assert.equal(c.wireframeRow({ ...wireframe, note: 'free' }).notes, 2);
});

test('the row of a diagram counts its nodes, links and notes (numbered ones plus the free note)', () => {
  const shapes = new Map([['box', { id: 'box' } as Shape]]);
  const diagram = { id: 'd', title: 'D', nodes: [{ id: 'n1', shape: 'box', note: 'first' }, { id: 'n2', shape: 'box' }], links: [{ id: 'l1', from: 'n1', to: 'n2', note: 'flow' }], updated: '2026-01-01' } as Diagram;
  assert.deepEqual(c.diagramRow(diagram, shapes), { id: 'd', title: 'D', nodes: 2, links: 1, notes: 2, updated: '2026-01-01' });
  assert.equal(c.diagramRow({ ...diagram, note: 'free' }, shapes).notes, 3);
  assert.equal(c.diagramRow({ ...diagram, nodes: [], links: [] }, shapes).notes, 0);
});

test('an array of one id is not an id (DT-51)', () => {
  refused(() => c.checkWireframeId(['home']), 'wireframe-id', 'Not a wireframe id: home', { id: ['home'] });
  refused(() => c.checkDiagramId(['home']), 'diagram-id', 'Not a diagram id: home', { id: ['home'] });
});
