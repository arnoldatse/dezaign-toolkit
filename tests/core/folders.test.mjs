// Rules of the folders (toolkit/tools/core/folders.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../../toolkit/tools/core/folders.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);

test('areas: the parts that have folders', () => {
  assert.deepEqual(f.areaOf('documents'), { dir: 'documents', extension: '.md' });
  assert.deepEqual(f.areaOf('pages'), { design: 'pages' });
  refused(() => f.areaOf('x'), 'folder-area', 'Not a part with folders: x (wireframes, diagrams, documents, architecture-docs, pages, components)');
});

test('a folder is kebab-case names separated by /, cleaned of outer slashes', () => {
  assert.equal(f.checkFolder(' /mobile/onboarding/ '), 'mobile/onboarding');
  assert.equal(f.checkFolder('', { root: true }), '');
  const message = 'A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): ';
  refused(() => f.checkFolder(''), 'folder-name', message);
  refused(() => f.checkFolder('Mobile'), 'folder-name', `${message}Mobile`);
  refused(() => f.checkFolder('a//b'), 'folder-name', `${message}a//b`);
});

test('inside, withParents, movedPath, targetId', () => {
  assert.deepEqual([f.inside('a/b', 'a'), f.inside('a', 'a'), f.inside('ab', 'a')], [true, true, false]);
  assert.deepEqual(f.withParents(['a/b/c', '', 'd', 'a']), ['a', 'a/b', 'a/b/c', 'd']);
  assert.equal(f.movedPath('a/b/c', 'a/b', 'x'), 'x/c');
  assert.equal(f.movedPath('z', 'a', 'x'), 'z');
  assert.equal(f.targetId('old/name', 'new'), 'new/name');
  assert.equal(f.targetId('old/name', ''), 'name');
});

test('the holder of folders is the design, or a listed space', () => {
  const design = { spaces: [{ id: 'client' }] };
  assert.equal(f.holderOf(design, ''), design);
  assert.equal(f.holderOf(design, 'client'), design.spaces[0]);
  refused(() => f.holderOf(design, 'admin'), 'space-unknown', 'No space admin');
  assert.deepEqual(f.entriesOf({ pages: [{ id: 'a' }, { id: 'b', space: 'client' }] }, 'pages', ''), [{ id: 'a' }]);
});

test('design.json keeps "folders" only when one holds an empty folder', () => {
  const design = { folders: { pages: [], components: ['a'] }, spaces: [{ id: 'c', folders: { pages: [] } }] };
  assert.equal(f.designText(design), '{\n  "folders": {\n    "components": [\n      "a"\n    ]\n  },\n  "spaces": [\n    {\n      "id": "c"\n    }\n  ]\n}\n');
});
