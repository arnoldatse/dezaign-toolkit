// Rules of the design journal (toolkit/tools/core/journal.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDecisions, frontMatter, journalErrors } from '../../toolkit/tools/core/journal.mjs';

test('decisions are read from the ## blocks, code examples ignored', () => {
  const text = '# D\n\n```\n## D-999 · example\n```\n\n## D-001 · Title\n- Decision: yes\n- Why: because\n- Memory: m\n\n## D-002\n';
  assert.deepEqual(parseDecisions(text), [
    { id: 'D-001', title: 'Title', decision: 'yes', why: 'because', memory: 'm' },
    { id: 'D-002', title: '', decision: null, why: null, memory: null },
  ]);
});

test('front matter is read, or reported missing', () => {
  assert.deepEqual(frontMatter('---\nid: DC-001\nstatus: done\nnote: a: b\n---\nbody'), { id: 'DC-001', status: 'done', note: 'a: b' });
  assert.deepEqual(frontMatter('body'), { invalid: 'no front matter' });
});

test('every problem of the journal is listed', () => {
  const good = { file: 'changes/DC-001-a.md', id: 'DC-001', status: 'done', design: 'validated', backlog: 'synced', ticket: 'T-1', syncedOn: '2026-01-01' };
  assert.deepEqual(journalErrors([good], [{ id: 'D-001', decision: 'a', why: 'b', memory: 'c' }]), []);
  assert.deepEqual(journalErrors([
    { file: 'changes/x.md', invalid: 'no front matter' },
    { ...good, file: 'changes/DC-009-a.md', status: 'x', backlog: 'synced', ticket: 'none' },
    good,
  ], [{ id: 'bad', decision: 'a', why: null, memory: 'c' }, { id: 'D-001', decision: 'a', why: 'b', memory: 'c' }, { id: 'D-001', decision: 'a', why: 'b', memory: 'c' }]), [
    'changes/x.md: no front matter',
    'changes/DC-009-a.md: id DC-001 does not match the file name',
    'changes/DC-009-a.md: status must be in-progress | done',
    'changes/DC-009-a.md: synced needs a ticket and a syncedOn date',
    'changes: DC-001 used twice',
    'DECISIONS.md: D-001 used twice',
    'DECISIONS.md: "bad" is not an id like D-001',
    'DECISIONS.md: bad needs Decision, Why and Memory lines',
  ]);
});
