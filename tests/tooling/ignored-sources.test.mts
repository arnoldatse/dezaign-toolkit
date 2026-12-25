// No source of the repository is ignored by git: a pattern meant for a root folder once hid toolkit/lib/app/design/, so the
// working folder built and a fresh clone would not have (DT-19b-1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
/** Ignored on purpose: the local test of a hook that is never pushed. */
const EXPECTED = new Set(['tests/tooling/agent-tier.test.mts']);

test('no source under bin, toolkit, types, scripts or tests is ignored by git', (t) => {
  const listed = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--', 'bin', 'toolkit', 'types', 'scripts', 'tests'],
    { cwd: ROOT, encoding: 'utf8' });
  if (listed.status !== 0) return t.skip('not a git repository');
  assert.deepEqual(listed.stdout.split('\n').filter((file) => file && !EXPECTED.has(file)), []);
});
