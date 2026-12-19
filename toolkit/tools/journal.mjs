// Reads the design journal: the decisions of DECISIONS.md and the changes of changes/DC-*.md. The rules are in core/journal.mjs.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { UI as CONTENT } from './serve.mjs'; // the UI design's journal (content/ui/)
import { frontMatter, parseDecisions } from './core/journal.mjs';

export { CHANGE_FIELDS, journalErrors } from './core/journal.mjs';

export async function readChanges() {
  const files = (await readdir(join(CONTENT, 'changes')).catch(() => [])).filter((name) => /^DC-.*\.md$/.test(name)).sort();
  return Promise.all(
    files.map(async (file) => ({ file: `changes/${file}`, ...frontMatter((await readFile(join(CONTENT, 'changes', file), 'utf8')).replace(/\r\n/g, '\n')) })),
  );
}

export async function readDecisions() {
  return parseDecisions(await readFile(join(CONTENT, 'DECISIONS.md'), 'utf8'));
}
