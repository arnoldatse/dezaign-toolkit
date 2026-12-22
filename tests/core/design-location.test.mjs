// Rules of where the design is (toolkit/tools/core/design-location.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designDirName, designFolderIn } from '../../dist/toolkit/tools/core/design-location.mjs';

const holding = (...paths) => (path) => paths.includes(path);

test('the design folder of a directory: design/ first, then content/ next to a toolkit/, then the directory itself', () => {
  assert.equal(designFolderIn(holding('design/design.json', 'content/design.json', 'toolkit', 'design.json')), 'design');
  assert.equal(designFolderIn(holding('content/design.json', 'toolkit', 'design.json')), 'content');
  assert.equal(designFolderIn(holding('content/design.json', 'design.json')), '');
  assert.equal(designFolderIn(holding('toolkit', 'design.json')), '');
  assert.equal(designFolderIn(holding('design.json')), '');
  assert.equal(designFolderIn(holding('design', 'content', 'toolkit')), null);
  assert.equal(designFolderIn(holding()), null);
});

test('the design folder as messages name it', () => {
  assert.deepEqual([designDirName(false, 'whatever'), designDirName(false, '')], ['content', 'content']);
  assert.deepEqual([designDirName(true, 'design'), designDirName(true, 'docs/design'), designDirName(true, '')], ['design', 'docs/design', '.']);
});
