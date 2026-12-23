// The entry points that no command line reaches: toolkit/tools/journal.mts and anchors.mts, that no command imports (their
// exports, and what the journal reads of the example design), and what paths.mts does with a failure of the search that is not
// a refusal. Run in a process of their own, as they read the folders when they are loaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { makeDesignCopy, childEnvironment, DIST } from '../e2e/helpers/design-fixture.mts';

test('journal.mjs and anchors.mjs export their functions, and the journal of the example design is read', () => {
  const copy = makeDesignCopy();
  appendFileSync(join(copy.dir, 'ui', 'DECISIONS.md'), '\n## D-001 · One\n- Decision: a\n- Why: b\n- Memory: not used\n');
  try {
    const module = (name: string) => JSON.stringify(pathToFileURL(join(DIST, 'toolkit', 'tools', name)).href);
    const script = `const journal = await import(${module('journal.mjs')});
const anchors = await import(${module('anchors.mjs')});
const changes = await journal.readChanges();
const decisions = await journal.readDecisions();
console.log(JSON.stringify([Object.keys(journal).sort(), Object.keys(anchors).sort(), Array.isArray(changes), decisions.map((decision) => decision.id), journal.journalErrors(changes, decisions)]));`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: childEnvironment({ DEZAIGN_CONTENT: copy.dir }), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [['CHANGE_FIELDS', 'journalErrors', 'readChanges', 'readDecisions'], ['checkAnchors', 'computeAnchor'], true, ['D-001'], []]);
  } finally {
    copy.cleanup();
  }
});

test('paths.mjs lets a failure that is not a DesignError through, with its stack and no dezaign: line', () => {
  const paths = JSON.stringify(pathToFileURL(join(DIST, 'toolkit', 'tools', 'paths.mjs')).href);
  const script = `process.cwd = () => { throw new TypeError('cwd gone'); };
await import(${paths});`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: childEnvironment(), encoding: 'utf8', timeout: 60000 });
  assert.deepEqual([result.status, result.stdout], [1, '']);
  assert.match(result.stderr, /TypeError: cwd gone/);
  assert.match(result.stderr, /^ +at findDesignOrExit /m);
  assert.doesNotMatch(result.stderr, /^dezaign: /m);
});
