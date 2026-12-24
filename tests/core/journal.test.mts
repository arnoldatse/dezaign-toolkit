// Rules of the design journal (toolkit/tools/core/journal.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANGE_FIELDS, parseDecisions, frontMatter, journalErrors, changeFileNames, changeOf, changesToBacklog, decisionsToMemory } from '../../dist/toolkit/tools/core/journal.mjs';
import type { Change, Decision } from '../../dist/toolkit/tools/core/journal.mjs';

test('the fields of a change and their values, frozen', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(CHANGE_FIELDS)), { status: ['in-progress', 'done'], design: ['draft', 'review', 'validated'], backlog: ['not-synced', 'synced'] });
  assert.deepEqual([Object.isFrozen(CHANGE_FIELDS), Object.isFrozen(CHANGE_FIELDS.status)], [true, true]);
});

test('decisions are read from the ## blocks, code examples ignored, CRLF accepted', () => {
  const text = '# D\n\n```\n## D-999 · example\n```\n\n## D-001 · Title\n- Decision: yes\n- Why: because\n- Memory: m\n\n## D-002\n';
  const expected = [
    { id: 'D-001', title: 'Title', decision: 'yes', why: 'because', memory: 'm' },
    { id: 'D-002', title: '', decision: null, why: null, memory: null },
  ];
  assert.deepEqual(parseDecisions(text), expected);
  assert.deepEqual(parseDecisions(text.replace(/\n/g, '\r\n')), expected);
  assert.deepEqual(parseDecisions('no decision here'), []);
});

test('front matter is read (the first colon splits), a line without a colon is ignored, or it is reported missing', () => {
  assert.deepEqual(frontMatter('---\nid: DC-001\nstatus: done\nnote: a: b\nstray line\n---\nbody'), { id: 'DC-001', status: 'done', note: 'a: b' });
  assert.deepEqual(frontMatter('body'), { invalid: 'no front matter' });
  assert.deepEqual(frontMatter('---\nid: x'), { invalid: 'no front matter' });
});

const good = { file: 'changes/DC-001-a.md', id: 'DC-001', status: 'done', design: 'validated', backlog: 'synced', ticket: 'T-1', syncedOn: '2026-01-01' };
const decision = { id: 'D-001', decision: 'a', why: 'b', memory: 'c' } as Decision;

test('a good journal has no error; each allowed value of each field is accepted', () => {
  assert.deepEqual(journalErrors([good], [decision]), []);
  const all: [string, string][] = [['status', 'in-progress'], ['design', 'draft'], ['design', 'review'], ['backlog', 'not-synced']];
  for (const [field, value] of all) assert.deepEqual(journalErrors([{ ...good, [field]: value }], []), [], `${field} ${value}`);
});

test('every problem of a change is listed with its file', () => {
  assert.deepEqual(journalErrors([{ file: 'changes/x.md', invalid: 'no front matter' }], []), ['changes/x.md: no front matter']);
  assert.deepEqual(journalErrors([{ ...good, file: 'changes/DC-009-a.md', status: 'x', design: 'y', backlog: 'z' }], []), [
    'changes/DC-009-a.md: id DC-001 does not match the file name',
    'changes/DC-009-a.md: status must be in-progress | done',
    'changes/DC-009-a.md: design must be draft | review | validated',
    'changes/DC-009-a.md: backlog must be not-synced | synced',
  ]);
  const needs = 'changes/DC-001-a.md: synced needs a ticket and a syncedOn date';
  assert.deepEqual(journalErrors([{ ...good, ticket: 'none' }], []), [needs]);
  assert.deepEqual(journalErrors([{ ...good, syncedOn: 'none' }], []), [needs]);
  assert.deepEqual(journalErrors([{ ...good, backlog: 'not-synced', ticket: 'none' }], []), []);
});

test('every problem of the decisions is listed, duplicates once', () => {
  assert.deepEqual(journalErrors([good, { ...good, file: 'changes/DC-001-b.md' }], [decision, decision, { ...decision, id: 'D-001' }]), ['changes: DC-001 used twice', 'DECISIONS.md: D-001 used twice']);
  assert.deepEqual(journalErrors([], [{ id: 'bad', decision: 'a', why: 'b', memory: 'c' }, { id: 'D-01', decision: 'a', why: 'b', memory: 'c' }, { id: 'D-1000', decision: 'a', why: 'b', memory: 'c' }] as Decision[]), [
    'DECISIONS.md: "bad" is not an id like D-001',
    'DECISIONS.md: "D-01" is not an id like D-001',
  ]);
  for (const missing of ['decision', 'why', 'memory']) {
    assert.deepEqual(journalErrors([], [{ ...decision, [missing]: null }]), ['DECISIONS.md: D-001 needs Decision, Why and Memory lines'], missing);
  }
});

test('parseDecisions: a field with no text reads an empty string, a field that is absent reads null', () => {
  assert.deepEqual(parseDecisions('## D-1 · T\n- Decision:\n- Why: w\n'), [{ id: 'D-1', title: 'T', decision: '', why: 'w', memory: null }]);
});

test('the change files of a folder: DC-*.md only, sorted', () => {
  assert.deepEqual(changeFileNames(['DC-002-b.md', '_TEMPLATE.md', 'DC-001-a.md', 'DC-003.txt', 'xDC-004.md', 'DC-.md', 'notes.md']), ['DC-.md', 'DC-001-a.md', 'DC-002-b.md']);
  assert.deepEqual(changeFileNames([]), []);
});

test('a change: its path from the journal and its front matter, CRLF accepted; no front matter is reported', () => {
  assert.deepEqual(changeOf('DC-001-a.md', '---\r\nid: DC-001\r\nstatus: done\r\n---\r\nbody'), { file: 'changes/DC-001-a.md', id: 'DC-001', status: 'done' });
  assert.deepEqual(changeOf('DC-002-b.md', 'no front matter'), { file: 'changes/DC-002-b.md', invalid: 'no front matter' });
});

test('the decisions still to carry to the memory: not synced, not marked not used (a missing memory counts)', () => {
  const decisions = [{ id: 'a', memory: 'synced 2026-01-01' }, { id: 'b', memory: 'not used' }, { id: 'c', memory: 'to do' }, { id: 'd', memory: null }, { id: 'e' }, { id: 'f', memory: 'synchronised' }] as Decision[];
  assert.deepEqual(decisionsToMemory(decisions).map((decision) => decision.id), ['c', 'd', 'e', 'f']);
});

test('the changes still to carry to the backlog: done and not synced (both sides of each condition)', () => {
  // only the fields that matter here
  const changes: Partial<Change>[] = [
    { id: 'a', status: 'in-progress', backlog: 'not-synced' },
    { id: 'b', status: 'done', backlog: 'not-synced' },
    { id: 'c', status: 'done', backlog: 'synced' },
    { id: 'd', status: 'in-progress', backlog: 'synced' },
    { id: 'e', invalid: 'no front matter' },
    { id: 'f', status: 'done' },
  ];
  assert.deepEqual(changesToBacklog(changes as Change[]).map((change) => change.id), ['b', 'f']);
});
