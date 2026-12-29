// Every module of toolkit/lib/core/ is named in the layer table of docs/ARCHITECTURE.md (CR-137).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);

test('the row of the shared core in docs/ARCHITECTURE.md names every module of toolkit/lib/core', () => {
  const row = readFileSync(new URL('docs/ARCHITECTURE.md', ROOT), 'utf8').split('\n').find((line) => line.startsWith('| shared core |')) ?? '';
  const modules = readdirSync(new URL('toolkit/lib/core/', ROOT)).filter((name) => name.endsWith('.ts'));
  assert.notEqual(modules.length, 0);
  assert.deepEqual(modules.filter((name) => !row.includes(`\`${name}\``)), []);
});
