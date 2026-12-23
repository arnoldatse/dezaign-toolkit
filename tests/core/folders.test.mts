// Rules of the folders (toolkit/tools/core/folders.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../../dist/toolkit/tools/core/folders.mjs';
import { refused } from './helpers/refused.mts';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

// Each `!` below: the test builds or reads that element just above, so it is there.

test('areas: the parts that have folders, frozen', () => {
  assert.deepEqual(f.areaOf('documents'), { dir: 'documents', extension: '.md' });
  assert.deepEqual(f.areaOf('pages'), { design: 'pages' });
  assert.deepEqual(Object.keys(f.AREAS), ['wireframes', 'diagrams', 'documents', 'architecture-docs', 'pages', 'components']);
  assert.deepEqual([Object.isFrozen(f.AREAS), Object.isFrozen(f.AREAS.documents)], [true, true]);
  refused(() => f.areaOf('x'), 'folder-area', 'Not a part with folders: x (wireframes, diagrams, documents, architecture-docs, pages, components)', { name: 'x' });
});

test('a folder is kebab-case names separated by /, cleaned of outer slashes and spaces', () => {
  assert.equal(f.checkFolder(' /mobile/onboarding/ '), 'mobile/onboarding');
  assert.equal(f.checkFolder('', { root: true }), '');
  assert.equal(f.checkFolder(' / ', { root: true }), '');
  const message = (path: string | undefined) => `A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): ${path}`;
  refused(() => f.checkFolder(''), 'folder-name', message(''), { path: '' });
  refused(() => f.checkFolder(undefined), 'folder-name', message(undefined), { path: undefined });
  refused(() => f.checkFolder('Mobile'), 'folder-name', message('Mobile'), { path: 'Mobile' });
  refused(() => f.checkFolder('a//b'), 'folder-name', message('a//b'), { path: 'a//b' });
  refused(() => f.checkFolder('a_b', { root: true }), 'folder-name', message('a_b'), { path: 'a_b' });
});

test('inside, withParents, targetId', () => {
  assert.deepEqual([f.inside('a/b', 'a'), f.inside('a', 'a'), f.inside('ab', 'a')], [true, true, false]);
  assert.deepEqual(f.withParents(['a/b/c', '', 'd', 'a']), ['a', 'a/b', 'a/b/c', 'd']);
  assert.equal(f.targetId('old/name', 'new'), 'new/name');
  assert.equal(f.targetId('old/name', ''), 'name');
  assert.equal(f.targetId('name', 'a/b'), 'a/b/name');
});

test('the holder of folders is the design, or a listed space', () => {
  const design = { spaces: [{ id: 'client' }] } as DesignConfig;
  assert.equal(f.holderOf(design, ''), design);
  assert.equal(f.holderOf(design, 'client'), design.spaces![0]); // the design above has one space
  refused(() => f.holderOf(design, 'admin'), 'space-unknown', 'No space admin', { space: 'admin' });
  refused(() => f.holderOf({}, 'admin'), 'space-unknown', 'No space admin', { space: 'admin' });
});

test('the entries of a kind and a space', () => {
  const design = { pages: [{ id: 'a' }, { id: 'b', space: 'client' }, { id: 'c', space: '' }] } as DesignConfig;
  assert.deepEqual(f.entriesOf(design, 'pages', ''), [{ id: 'a' }, { id: 'c', space: '' }]);
  assert.deepEqual(f.entriesOf(design, 'pages', 'client'), [{ id: 'b', space: 'client' }]);
  assert.deepEqual(f.entriesOf(design, 'components', ''), []);
});

test('design.json keeps "folders" only when one holds an empty folder (the design is pruned in place)', () => {
  const design = { folders: { pages: [] as string[], components: ['a'] }, spaces: [{ id: 'c', folders: { pages: [] } }, { id: 'd', folders: { pages: ['x'] } }, { id: 'e' }] } as DesignConfig;
  f.pruneEmptyFolders(design);
  assert.deepEqual(design, { folders: { components: ['a'] }, spaces: [{ id: 'c' }, { id: 'd', folders: { pages: ['x'] } }, { id: 'e' }] });
  const bare = { pages: [] } as unknown as DesignConfig; // neither folders nor spaces, but another key
  f.pruneEmptyFolders(bare);
  assert.deepEqual(bare, { pages: [] });
  assert.equal(f.designText({ a: 1 }), '{\n  "a": 1\n}\n');
});

test('withParents adds the parents of a path whose parents are not listed', () => {
  assert.deepEqual(f.withParents(['a/b/c']), ['a', 'a/b', 'a/b/c']);
});

test('each of the six areas is accepted; a name every object has, or an array, is not an area (DT-51, CR-19)', () => {
  const names = Object.keys(f.AREAS);
  assert.equal(names.length, 6);
  assert.deepEqual(names.map((name) => f.areaOf(name)), [{ dir: 'ui/wireframes', extension: '.json' }, { dir: 'architecture/diagrams', extension: '.json' }, { dir: 'documents', extension: '.md' }, { dir: 'architecture/docs', extension: '.md' }, { design: 'pages' }, { design: 'components' }]);
  for (const name of ['constructor', 'toString', '__proto__', ['wireframes']]) {
    refused(() => f.areaOf(name), 'folder-area', `Not a part with folders: ${name} (wireframes, diagrams, documents, architecture-docs, pages, components)`, { name });
  }
});
