// Reads the design journal: the decisions of DECISIONS.md and the changes of changes/DC-*.md. The rules are in core/journal.mjs.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { UI as CONTENT } from './serve.mjs'; // the UI design's journal (content/ui/)
import { changeFileNames, changeOf, parseDecisions } from './core/journal.mjs';
import { UI_LAYOUT } from './core/layout.mjs';

export { CHANGE_FIELDS, journalErrors } from './core/journal.mjs';

export async function readChanges() {
  const files = changeFileNames(await readdir(join(CONTENT, UI_LAYOUT.changes)).catch(() => []));
  return Promise.all(files.map(async (file) => changeOf(file, await readFile(join(CONTENT, UI_LAYOUT.changes, file), 'utf8'))));
}

export async function readDecisions() {
  return parseDecisions(await readFile(join(CONTENT, UI_LAYOUT.decisionsFile), 'utf8'));
}
