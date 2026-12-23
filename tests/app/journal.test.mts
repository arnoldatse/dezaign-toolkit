// The use cases that read the design journal (ui/changes/DC-*.md and ui/DECISIONS.md), on the in-memory design (behavior of journal.mjs
// of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReadChangesUseCase, ReadDecisionsUseCase } from '../../dist/toolkit/tools/app/journal/use-cases.mjs';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';

test('the changes are the DC-*.md files of ui/changes in name order, each with its front matter and its path from ui/ (CRLF files too)', async () => {
  const files = new MemoryDesignFiles({
    'ui/changes/DC-002-b.md': '---\r\nid: DC-002\r\ntitle: Second: part\r\nstatus: done\r\n---\r\nBody\r\n',
    'ui/changes/DC-001-a.md': '---\nid: DC-001\ntitle: First\n---\n',
    'ui/changes/DC-003-c.md': 'no front matter',
    'ui/changes/_TEMPLATE.md': '---\nid: DC-000\n---\n',
    'ui/changes/DC-004.txt': '---\nid: DC-004\n---\n',
    'ui/changes/notes/DC-005.md': '---\nid: DC-005\n---\n',
  });
  assert.deepEqual(await new ReadChangesUseCase({ files }).execute(), [
    { file: 'changes/DC-001-a.md', id: 'DC-001', title: 'First' },
    { file: 'changes/DC-002-b.md', id: 'DC-002', title: 'Second: part', status: 'done' },
    { file: 'changes/DC-003-c.md', invalid: 'no front matter' },
  ]);
});

test('a design with no changes folder has no changes', async () => {
  assert.deepEqual(await new ReadChangesUseCase({ files: new MemoryDesignFiles({ 'ui/DECISIONS.md': '' }) }).execute(), []);
});

test('a change that is a folder cannot be read: file-missing (0.1.x: the file system error)', async () => {
  const files = new MemoryDesignFiles({ 'ui/changes/DC-001-a.md/inner.txt': 'x' });
  await refusedLater(() => new ReadChangesUseCase({ files }).execute(), 'file-missing', 'No such file: ui/changes/DC-001-a.md', { path: 'ui/changes/DC-001-a.md' });
});

test('the decisions are the "## <id> · <title>" blocks of DECISIONS.md, the code blocks left out, the fields read, a missing file is file-missing', async () => {
  const text = '# Decisions\n\n```\n## D-000 · Example\n```\n\n## D-001 · One\n- Decision: a\n- Why: b\n- Memory: not synced\n\r\n## D-002\n- Decision: c\n';
  assert.deepEqual(await new ReadDecisionsUseCase({ files: new MemoryDesignFiles({ 'ui/DECISIONS.md': text }) }).execute(), [
    { id: 'D-001', title: 'One', decision: 'a', why: 'b', memory: 'not synced' },
    { id: 'D-002', title: '', decision: 'c', why: null, memory: null },
  ]);
  await refusedLater(() => new ReadDecisionsUseCase({ files: new MemoryDesignFiles() }).execute(), 'file-missing', 'No such file: ui/DECISIONS.md', { path: 'ui/DECISIONS.md' });
});

test('a link that cannot be reached or leads to a folder is not one of the changes', async () => {
  const files = new LinkedDesignFiles({ 'ui/changes/DC-001-a.md': '---\nid: DC-001\n---\n' }, ['ui/changes/DC-002-out.md'], ['ui/changes/DC-003-folder.md']);
  assert.deepEqual((await new ReadChangesUseCase({ files }).execute()).map((change) => change.file), ['changes/DC-001-a.md']);
});

test('a file of another name is not asked about, even with a backslash; a change with one is left out', async () => {
  const files = new MemoryDesignFiles({ 'ui/changes/DC-001-a.md': '---\nid: DC-001\n---\n', 'ui/changes/no\\te.txt': '', 'ui/changes/DC-002\\x.md': '' });
  assert.deepEqual((await new ReadChangesUseCase({ files }).execute()).map((change) => change.file), ['changes/DC-001-a.md']);
});
