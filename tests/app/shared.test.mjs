// The helpers the use cases of every feature share (toolkit/tools/app/shared/files.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathIn } from '../../toolkit/tools/app/shared/files.mjs';

test('pathIn puts a name in a folder, and the root of the design is the empty folder', () => {
  assert.equal(pathIn('ui/pages', 'home'), 'ui/pages/home');
  assert.equal(pathIn('', 'design.json'), 'design.json');
});
