// The use case of `npm run status`, on the in-memory design (behavior of status.mjs of 0.1.x). The designs and the lines they give
// are in helpers/status-scenarios.mts (compared with the command on the same files). The use cases of the journal and of the
// comments are the real ones, as the composition root will wire them (CR-14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReportStatusUseCase } from '../../dist/toolkit/tools/app/status/use-cases.mjs';
import { ReadChangesUseCase, ReadDecisionsUseCase } from '../../dist/toolkit/tools/app/journal/use-cases.mjs';
import { ListCommentsUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { MemoryOutput } from './helpers/fake-browser.mts';
import { FixedClock, MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { SCENARIOS } from './helpers/status-scenarios.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';

/** The use case on a design, with the real use cases of the journal and of the comments. */
function setup(files: Record<string, string>, clock = new FixedClock()) {
  const design = new MemoryDesignFiles(files);
  const output = new MemoryOutput();
  return { design, output, status: new ReportStatusUseCase({ readChanges: new ReadChangesUseCase({ files: design }), readDecisions: new ReadDecisionsUseCase({ files: design }), listComments: new ListCommentsUseCase({ files: design }), clock, output }) };
}

for (const { name, files, expected } of SCENARIOS) {
  test(`status: ${name}`, async () => {
    const { design, output, status } = setup(files);
    await status.execute();
    assert.deepEqual(output.lines, expected);
    assert.deepEqual(design.writes, []);
  });
}

const PILING = '\nReview comments piling up: 1 comment(s) done, 1 done more than 30 days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner\'s OK).';

test('status: the journal is read first (changes, then decisions), the comments last, and the advice is told by the clock of the use case', async () => {
  const calls: unknown[] = [];
  const spy = (name: string, value: unknown) => ({ execute: async (...input: unknown[]) => (calls.push([name, input.length]), value) });
  const done = (id: string, on: string) => ({ id, status: 'done', page: '/p/', state: 'default', body: 'x', history: [{ on, by: 'Ana', status: 'done', note: '' }] });
  const clock = { today: () => assert.fail('the date is not read'), now: () => (calls.push(['now', 0]), Date.UTC(2031, 2, 4)) };
  const lines: string[] = [];
  const output = { write: (line: string) => (lines.push(line), calls.push(['write', line.split(':')[0]!.trim() /* split gives a first part */])) };
  // spies with only `execute`, which is all the report calls
  const status = new ReportStatusUseCase({ readChanges: spy('changes', []) as ReadChangesUseCase, readDecisions: spy('decisions', []) as ReadDecisionsUseCase, listComments: spy('comments', [done('C-001', '2031-02-01')]) as ListCommentsUseCase, clock, output });
  await status.execute();
  // the sections of the changes are written before the comments are read (a failure there keeps them)
  assert.deepEqual(calls.slice(0, 7), [['changes', 0], ['decisions', 0], ['write', 'Design changes in progress (not finished)'],
    ['write', 'Design changes done, NOT yet in the backlog (create or update their ticket)'], ['write', 'Design changes in the backlog'], ['comments', 0], ['now', 0]]);
  assert.equal(lines.at(-1), PILING);
});

test('status: a done comment is old after 30 days, not on the 30th (the day of the clock counts, not the real one)', async () => {
  const done = (on: string) => ({ 'ui/DECISIONS.md': '', 'comments.json': JSON.stringify({ comments: [{ id: 'C-001', status: 'done', page: '/p/', state: 'default', body: 'x', history: [{ on, by: 'Ana', status: 'done', note: '' }] }] }) });
  const lastLine = async (on: string) => {
    const { output, status } = setup(done(on));
    await status.execute();
    return output.lines.at(-1);
  };
  assert.equal(await lastLine('2031-02-02'), '\nDecisions NOT yet in the shared memory (the project design page): 0');
  assert.equal(await lastLine('2031-02-01'), PILING);
});

test('status: what 0.1.x stopped on stops the report (no DECISIONS.md, a comments.json that is not JSON, a comment with no body)', async () => {
  await refusedLater(() => setup({}).status.execute(), 'file-missing', 'No such file: ui/DECISIONS.md', { path: 'ui/DECISIONS.md' });
  await refusedNotJson(() => setup({ 'ui/DECISIONS.md': '', 'comments.json': '{' }).status.execute(), 'comments.json');
  await assert.rejects(() => setup({ 'ui/DECISIONS.md': '', 'comments.json': JSON.stringify({ comments: [{ id: 'C-001', status: 'open' }] }) }).status.execute(), { name: 'TypeError', message: "Cannot read properties of undefined (reading 'slice')" });
});
