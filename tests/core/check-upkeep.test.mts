// The rules of `npm run check` about what is kept up to date, and its report (core/check-upkeep.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockedFileErrors, changeSectionWarnings, checkReport, journalWarnings, missingFileErrors, oldLayoutMessage, REQUIRED_FILES, screenshotWarnings, templateHeadings, unreachableWarnings } from '../../dist/toolkit/tools/core/check-upkeep.mjs';
import type { ScreenshotInput } from '../../dist/toolkit/tools/core/check-upkeep.mjs';
import type { Decision } from '../../dist/toolkit/tools/core/journal.mjs';

test('the message of the old layout names the design folder', () => {
  assert.equal(oldLayoutMessage('content'), 'error: the design is in the old layout (content/pages/…): run npm run migrate (it moves the UI design into content/ui/)');
});

test('the sections of a change are the ## headings of its template', () => {
  assert.deepEqual(templateHeadings('---\nid: x\n---\n# Title\n## Why \n## What (v1)\n### Sub\n##Nope\n'), ['Why', 'What (v1)']);
  assert.deepEqual(templateHeadings(''), []);
});

test('a finished change misses the sections of the template (a heading with special characters is matched as text)', () => {
  const template = '## Why\n## What (v1)\n## A.B*\n';
  const changes = [
    { file: 'changes/DC-1.md', status: 'done' },
    { file: 'changes/DC-2.md', status: 'in-progress' },
    { file: 'changes/DC-3.md', status: 'done' },
    { file: 'changes/DC-4.md', invalid: 'no front matter' },
  ];
  const texts = new Map([
    ['changes/DC-1.md', '## Why\nx\n## What (v1)\n## A.B*\n'],
    ['changes/DC-3.md', '## Why\n## What v1\n## AxB\n'],
  ]);
  assert.deepEqual(changeSectionWarnings(template, changes, texts), ['changes/DC-3.md: sections missing (What (v1), A.B*)']);
  assert.deepEqual(changeSectionWarnings('', changes, texts), []);
  assert.deepEqual(changeSectionWarnings('## Why', [{ file: 'f', status: 'done' }], new Map()), ['f: sections missing (Why)']);
});

test('the journal: a finished change not in the backlog, the decisions not in the memory', () => {
  const changes = [
    { file: 'changes/a.md', status: 'done', backlog: 'synced' },
    { file: 'changes/b.md', status: 'done', backlog: 'not-synced' },
    { file: 'changes/c.md', status: 'in-progress', backlog: 'not-synced' },
  ];
  const decisions = [{ memory: 'synced 2026-01-01' }, { memory: 'not used' }, { memory: 'later' }, { memory: null }, {}] as Pick<Decision, 'memory'>[];
  assert.deepEqual(journalWarnings(changes, decisions), ['changes/b.md: done but not in the backlog yet (npm run status)', 'DECISIONS.md: 3 decision(s) not in the shared memory yet (npm run status)']);
  assert.deepEqual(journalWarnings([], [{ memory: 'synced' }, { memory: 'not used' }]), []);
});

test('screenshots: none at all is one line; each page and component is compared with the files it shows', () => {
  assert.deepEqual(screenshotWarnings({ designDir: 'design', hasScreenshots: false, entries: [] }), ['no design/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design']);
  const entries = [
    { kind: 'pages', entry: { id: 'a' }, shots: [], sources: [] },
    { kind: 'pages', entry: { id: 'b', space: 'x' }, shots: [10, 20], sources: [15, 5] },
    { kind: 'components', entry: { id: 'c' }, shots: [10, 20], sources: [10, 9] },
    { kind: 'components', entry: { id: 'd' }, shots: [10], sources: [11] },
    { kind: 'components', entry: { id: 'e' }, shots: [10], sources: [] },
  ] as ScreenshotInput['entries'];
  assert.deepEqual(screenshotWarnings({ designDir: 'design', hasScreenshots: true, entries }), [
    'pages/a: no screenshot yet (npm run shoot)',
    'x/pages/b: screenshots older than the design (npm run shoot)',
    'components/d: screenshots older than the design (npm run shoot)',
  ]);
});

test('the report prints the warnings, the errors, then the verdict; the exit code follows the errors', () => {
  assert.deepEqual(checkReport(['w1'], []), { lines: ['warning: w1', '\nDesign check: OK'], code: 0 });
  assert.deepEqual(checkReport(['w1', 'w2'], ['e1', 'e2']), { lines: ['warning: w1', 'warning: w2', 'error: e1', 'error: e2', '\n2 error(s)'], code: 1 });
  assert.deepEqual(checkReport([], []), { lines: ['\nDesign check: OK'], code: 0 });
});

test('unreachableWarnings says of each path that it cannot be read and what to do', () => {
  assert.deepEqual(unreachableWarnings(['ui/a.css', 'documents']), [
    'ui/a.css: cannot be read (a broken link, or a link that leads outside the design): copy it into the design',
    'documents: cannot be read (a broken link, or a link that leads outside the design): copy it into the design',
  ]);
  assert.deepEqual(unreachableWarnings([]), []);
});

test('unreachableWarnings: a name with a backslash is there, and is to be renamed', () => {
  assert.deepEqual(unreachableWarnings(['ui/a\\b.css']), ['ui/a\\b.css: cannot be read (a backslash in its name): rename it']);
});

test('the required files are design.json, the tokens and the decisions, and the list is frozen', () => {
  assert.deepEqual(REQUIRED_FILES, ['design.json', 'ui/tokens/tokens.css', 'ui/DECISIONS.md']);
  assert.equal(Object.isFrozen(REQUIRED_FILES), true);
});

test('missingFileErrors: one error per path, none without a path', () => {
  assert.deepEqual(missingFileErrors([]), []);
  assert.deepEqual(missingFileErrors(['design.json', 'ui/tokens/tokens.css', 'ui/DECISIONS.md']), ['No such file: design.json', 'No such file: ui/tokens/tokens.css', 'No such file: ui/DECISIONS.md']);
});

test('blockedFileErrors: each required file that is unreachable or below an unreachable folder, in the order of the required files', () => {
  const ALL = ['No such file: design.json', 'No such file: ui/tokens/tokens.css', 'No such file: ui/DECISIONS.md'];
  assert.deepEqual(blockedFileErrors(['ui/DECISIONS.md', 'ui/tokens/tokens.css', 'design.json']), ALL);
  assert.deepEqual(blockedFileErrors(['ui']), ALL.slice(1));
  assert.deepEqual(blockedFileErrors(['ui/tokens']), [ALL[1]]);
  // a name that only begins like a required file or its folder
  assert.deepEqual(blockedFileErrors(['u', 'ui/token', 'ui/tokens/tokens.css.bak', 'design', 'documents', 'ui/tokens/themes']), []);
  assert.deepEqual(blockedFileErrors([]), []);
});

test('the report writes each control character of a message as its code, so that a message is one line', () => {
  assert.deepEqual(checkReport(['a\nb'], ['c\u001b[2Kd\re']).lines, ['warning: a\\u000ab', 'error: c\\u001b[2Kd\\u000de', '\n1 error(s)']);
});

test('unreachableWarnings: a path too long for the ports says so (DT-39)', () => {
  const path = `ui/${'a'.repeat(4094)}`;
  assert.deepEqual(unreachableWarnings([path]), [`${path}: cannot be read (a path of more than 4096 characters): shorten it`]);
});
