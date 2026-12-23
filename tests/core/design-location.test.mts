// Rules of where the design is (toolkit/tools/core/design-location.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACKAGED_DESIGN_DIR, designDirName, designFolderIn, designNotFoundError, isInstalledPackage } from '../../dist/toolkit/tools/core/design-location.mjs';
import { designError } from './helpers/refused.mts';

const holding = (...paths: string[]) => (path: string) => paths.includes(path);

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

test('the folder of the design of a package install', () => {
  assert.equal(PACKAGED_DESIGN_DIR, 'design');
});

test('an installed toolkit: a folder of its path is exactly node_modules', () => {
  const cases: [string, boolean][] = [
    ['/a/node_modules/dezaign-toolkit', true],
    ['/a/node_modules/.pnpm/x/node_modules/dezaign-toolkit', true],
    ['C:/a/node_modules/dezaign-toolkit', true],
    ['/a/dezaign-toolkit', false],
    ['/a/my_node_modules/x', false],
    ['/a/node_modules2/x', false],
  ];
  for (const [path, installed] of cases) assert.equal(isInstalledPackage(path), installed, path);
});

test('the refusal of an installed toolkit that finds no design', () => {
  designError(designNotFoundError(), 'design-not-found', 'no design found in this folder nor in the ones above: name its folder with dezaign --content <folder> <command> (in the scripts of package.json too), or create a design with dezaign init');
});
