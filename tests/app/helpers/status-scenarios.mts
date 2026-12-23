// The designs of tests/app/status.test.mts, each with the lines `npm run status` prints for it, as 0.1.x prints them (they were
// compared with the command on the same files). `files` are the files of the design (paths relative to the design folder); the
// clock of the tests tells 2031-03-04, the comments done in 2020 are old for it and for the real clock alike.
const CHANGE = (fields: Record<string, string>) => `---\n${Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n')}\n---\n# Change\n`;
const DECISIONS = '# Decisions\n\n## D-001 · Kept as is\n- Decision: a\n- Why: b\n- Memory: not used\n\n## D-002 · Waits for the memory\n- Decision: a\n- Why: b\n- Memory: not synced\n\n## D-003 · Carried\n- Decision: a\n- Why: b\n- Memory: synced 2026-12-01\n';
const comment = (id: string, status: string, body: string, extra: object = {}) => ({ id, status, page: '/pages/home/', state: 'default', body, history: [], ...extra });
const comments = (list: readonly object[]) => JSON.stringify({ comments: list });
const OLD = { history: [{ on: '2020-01-01', by: 'Ana', status: 'done', note: '' }] };

export const SCENARIOS: { name: string; files: Record<string, string>; expected: string[] }[] = [
  {
    name: 'nothing to carry',
    files: { 'ui/DECISIONS.md': '# Decisions\n' },
    expected: [
      '\nDesign changes in progress (not finished): 0',
      '\nDesign changes done, NOT yet in the backlog (create or update their ticket): 0',
      '\nDesign changes in the backlog: 0',
      '\nReview comments still open (npm run comments): 0',
      '\nReview comments resolved, waiting for the owner\'s check: 0',
      '\nDecisions NOT yet in the shared memory (the project design page): 0',
    ],
  },
  {
    name: 'changes, comments and decisions left to carry',
    files: {
      'ui/changes/DC-001-first.md': CHANGE({ id: 'DC-001', title: 'First', status: 'in-progress', design: 'draft', backlog: 'not-synced' }),
      'ui/changes/DC-002-second.md': CHANGE({ id: 'DC-002', title: 'Second', status: 'done', design: 'validated', backlog: 'not-synced' }).replace(/\n/g, '\r\n'),
      'ui/changes/DC-003-third.md': CHANGE({ id: 'DC-003', title: 'Third', status: 'done', design: 'review', backlog: 'synced', ticket: 'DT-4', syncedOn: '2026-12-02' }),
      'ui/changes/_TEMPLATE.md': '# Template\n',
      'ui/DECISIONS.md': DECISIONS,
      'comments.json': comments([
        comment('C-001', 'open', 'Make this button bigger and move it to the right of the form, near the total, with a longer text to cut'),
        comment('C-002', 'resolved', 'Fixed'),
        comment('C-003', 'done', 'Closed'),
      ]),
    },
    expected: [
      '\nDesign changes in progress (not finished): 1',
      '  - DC-001 · First (changes/DC-001-first.md, design draft)',
      '\nDesign changes done, NOT yet in the backlog (create or update their ticket): 1',
      '  - DC-002 · Second (changes/DC-002-second.md, design validated)',
      '\nDesign changes in the backlog: 1',
      '  - DC-003 · Third (changes/DC-003-third.md, design review) → DT-4, 2026-12-02',
      '\nReview comments still open (npm run comments): 1',
      '  - C-001 · /pages/home/?state=default · Make this button bigger and move it to the right of the form, near the total, wi',
      '\nReview comments resolved, waiting for the owner\'s check: 1',
      '  - C-002 · /pages/home/?state=default · Fixed',
      '\nDecisions NOT yet in the shared memory (the project design page): 1',
      '  - D-002 · Waits for the memory',
    ],
  },
  {
    name: 'done comments that pile up: the advice to the owner',
    files: {
      'ui/DECISIONS.md': '# Decisions\n',
      'comments.json': comments([...Array.from({ length: 3 }, (_, index) => comment(`C-00${index + 1}`, 'done', 'Closed', OLD)), comment('C-004', 'done', 'Recent', { history: [{ on: '2031-03-03', by: 'Ana', status: 'done', note: '' }] })]),
    },
    expected: [
      '\nDesign changes in progress (not finished): 0',
      '\nDesign changes done, NOT yet in the backlog (create or update their ticket): 0',
      '\nDesign changes in the backlog: 0',
      '\nReview comments still open (npm run comments): 0',
      '\nReview comments resolved, waiting for the owner\'s check: 0',
      '\nDecisions NOT yet in the shared memory (the project design page): 0',
      '\nReview comments piling up: 4 comment(s) done, 3 done more than 30 days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner\'s OK).',
    ],
  },
];
