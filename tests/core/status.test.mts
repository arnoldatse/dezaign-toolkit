// Rules of `npm run status` (toolkit/tools/core/status.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import type { Change, Decision } from '../../dist/toolkit/tools/core/journal.mjs';
import { changeLine, changeSectionLines, commentLine, decisionLine, reviewSectionLines, sectionLines, syncedLine } from '../../dist/toolkit/tools/core/status.mjs';

const change = (id: string, status: string, backlog: string, extra: object = {}) => ({ id, title: `Title ${id}`, file: `changes/${id}-x.md`, design: 'review', status, backlog, ...extra });

test('the lines of a change, a decision and a comment', () => {
  assert.equal(changeLine(change('DC-001', 'done', 'synced')), 'DC-001 · Title DC-001 (changes/DC-001-x.md, design review)');
  assert.equal(syncedLine(change('DC-002', 'done', 'synced', { ticket: 'T-9', syncedOn: '2026-12-01' })), 'DC-002 · Title DC-002 (changes/DC-002-x.md, design review) → T-9, 2026-12-01');
  assert.equal(decisionLine({ id: 'D-004', title: 'Zoom' } as Decision), 'D-004 · Zoom');
  assert.equal(commentLine({ id: 'c1', page: '/pages/home/', state: 'empty', body: 'x'.repeat(80) + 'IGNORED' } as Comment), `c1 · /pages/home/?state=empty · ${'x'.repeat(80)}`);
  assert.equal(commentLine({ id: 'c2', page: '/spec/', state: 'default', body: 'y'.repeat(79) } as Comment), `c2 · /spec/?state=default · ${'y'.repeat(79)}`);
  assert.equal(changeLine({} as Change), 'undefined · undefined (undefined, design undefined)');
});

test('a section: its title with the count, one line per item; an empty one has the title only', () => {
  assert.deepEqual(sectionLines('Things', [1, 2], (item) => `n${item}`), ['\nThings: 2', '  - n1', '  - n2']);
  assert.deepEqual(sectionLines('Things', [], String), ['\nThings: 0']);
});

test('the changes part: in progress, done and not in the backlog, in the backlog', () => {
  const changes = [
    change('DC-001', 'in-progress', 'not-synced'),
    change('DC-002', 'done', 'not-synced'),
    change('DC-003', 'done', 'synced', { ticket: 'T-3', syncedOn: '2026-12-03' }),
    { file: 'changes/DC-004-x.md', invalid: 'no front matter' },
    change('DC-005', 'in-progress', 'synced', { ticket: 'T-5', syncedOn: '2026-12-05' }),
  ];
  assert.deepEqual(changeSectionLines(changes), [
    '\nDesign changes in progress (not finished): 2',
    '  - DC-001 · Title DC-001 (changes/DC-001-x.md, design review)',
    '  - DC-005 · Title DC-005 (changes/DC-005-x.md, design review)',
    '\nDesign changes done, NOT yet in the backlog (create or update their ticket): 1',
    '  - DC-002 · Title DC-002 (changes/DC-002-x.md, design review)',
    '\nDesign changes in the backlog: 2',
    '  - DC-003 · Title DC-003 (changes/DC-003-x.md, design review) → T-3, 2026-12-03',
    '  - DC-005 · Title DC-005 (changes/DC-005-x.md, design review) → T-5, 2026-12-05',
  ]);
  assert.deepEqual(changeSectionLines([]), [
    '\nDesign changes in progress (not finished): 0',
    '\nDesign changes done, NOT yet in the backlog (create or update their ticket): 0',
    '\nDesign changes in the backlog: 0',
  ]);
});

test('the review part: open comments, resolved ones, decisions for the memory, and the advice when there is one', () => {
  const comments = [
    { id: 'c1', status: 'open', page: '/a/', state: 'default', body: 'one' },
    { id: 'c2', status: 'resolved', page: '/b/', state: 'empty', body: 'two' },
    { id: 'c3', status: 'done', page: '/c/', state: 'default', body: 'three' },
  ] as Comment[];
  const decisions = [{ id: 'D-001', title: 'A', memory: 'synced' }, { id: 'D-002', title: 'B', memory: 'later' }] as Decision[];
  assert.deepEqual(reviewSectionLines({ decisions, comments, advice: '12 done comments are older than 30 days' }), [
    '\nReview comments still open (npm run comments): 1',
    '  - c1 · /a/?state=default · one',
    '\nReview comments resolved, waiting for the owner\'s check: 1',
    '  - c2 · /b/?state=empty · two',
    '\nDecisions NOT yet in the shared memory (the project design page): 1',
    '  - D-002 · B',
    '\nReview comments piling up: 12 done comments are older than 30 days',
  ]);
  assert.deepEqual(reviewSectionLines({ decisions: [], comments: [], advice: null }), [
    '\nReview comments still open (npm run comments): 0',
    '\nReview comments resolved, waiting for the owner\'s check: 0',
    '\nDecisions NOT yet in the shared memory (the project design page): 0',
  ]);
  // an empty advice prints nothing, as no advice does
  assert.deepEqual(reviewSectionLines({ decisions: [], comments: [], advice: '' }), [
    '\nReview comments still open (npm run comments): 0',
    '\nReview comments resolved, waiting for the owner\'s check: 0',
    '\nDecisions NOT yet in the shared memory (the project design page): 0',
  ]);
});
