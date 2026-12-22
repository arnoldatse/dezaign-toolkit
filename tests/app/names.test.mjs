// The order of the names of a listing (app/shared/names.mjs): the one order every use case sorts by.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byName } from '../../dist/toolkit/tools/app/shared/names.mjs';

test('the names of a listing are put in one order: upper case first compared, then by code unit', () => {
  const names = ['b', 'README.md', 'a', 'node_modules', 'A', '.agents', 'Z'].map((name) => ({ name }));
  assert.deepEqual(names.sort(byName).map((entry) => entry.name), ['.agents', 'A', 'a', 'b', 'node_modules', 'README.md', 'Z']);
});
