// Rules of the wireframes and diagrams (toolkit/tools/core/canvases.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../../toolkit/tools/core/canvases.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('ids allow folders, kebab-case only', () => {
  assert.equal(c.checkWireframeId('mobile/onboarding'), 'mobile/onboarding');
  assert.equal(c.checkDiagramId('backend/payments'), 'backend/payments');
  refused(() => c.checkWireframeId('A'), 'wireframe-id', 'Not a wireframe id: A');
  refused(() => c.checkDiagramId('a//b'), 'diagram-id', 'Not a diagram id: a//b');
  refused(() => c.checkDiagramId(undefined), 'diagram-id', 'Not a diagram id: undefined');
});

test('shape names and their error texts', () => {
  assert.deepEqual([c.isShapeId('db-main'), c.isShapeId('a/b'), c.isShapeId('Db')], [true, false, false]);
  assert.equal(c.shapeNameError('project', 'Bad.svg'), 'architecture/shapes/Bad.svg: the name must be kebab-case');
  assert.equal(c.shapeNameError('toolkit', 'Bad.svg'), 'toolkit/shapes/Bad.svg: the name must be kebab-case');
  assert.equal(c.shapeReadError('project', 'x.svg: no viewBox'), 'architecture/shapes/x.svg: no viewBox');
  assert.equal(c.idOfFile('a/b.json'), 'a/b');
});

test('the rows of the lists', () => {
  const wireframe = { id: 'w', title: 'W', page: 'home', width: 10, height: 20, elements: [{}, {}], note: 'n', updated: '2026-01-01' };
  assert.deepEqual(c.wireframeRow(wireframe), { id: 'w', title: 'W', page: 'home', width: 10, height: 20, elements: 2, notes: 1, updated: '2026-01-01' });
  const diagram = { id: 'd', title: 'D', nodes: [{}], links: [], updated: '2026-01-01' };
  assert.deepEqual(c.diagramRow(diagram, new Map()), { id: 'd', title: 'D', nodes: 1, links: 0, notes: 0, updated: '2026-01-01' });
});
