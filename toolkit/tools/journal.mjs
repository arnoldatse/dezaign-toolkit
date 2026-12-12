// Reads the design journal: the decisions of DECISIONS.md and the changes of changes/DC-*.md.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { UI as CONTENT } from './serve.mjs'; // the UI design's journal (content/ui/)

export const CHANGE_FIELDS = {
  status: ['in-progress', 'done'],
  design: ['draft', 'review', 'validated'],
  backlog: ['not-synced', 'synced'],
};

export async function readChanges() {
  const files = (await readdir(join(CONTENT, 'changes')).catch(() => [])).filter((name) => /^DC-.*\.md$/.test(name)).sort();
  return Promise.all(
    files.map(async (file) => ({ file: `changes/${file}`, ...frontMatter((await readFile(join(CONTENT, 'changes', file), 'utf8')).replace(/\r\n/g, '\n')) })),
  );
}

export async function readDecisions() {
  const text = (await readFile(join(CONTENT, 'DECISIONS.md'), 'utf8')).replace(/\r\n/g, '\n');
  const withoutExamples = text.replace(/```[\s\S]*?```/g, '');
  return withoutExamples
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [heading, ...lines] = block.split('\n');
      const field = (name) => lines.find((line) => line.startsWith(`- ${name}:`))?.slice(name.length + 3).trim() ?? null;
      const [id, title] = heading.split(' · ');
      return { id: id.trim(), title: title?.trim() ?? '', decision: field('Decision'), why: field('Why'), memory: field('Memory') };
    });
}

function frontMatter(text) {
  const block = text.match(/^---\n([\s\S]*?)\n---/);
  if (!block) return { invalid: 'no front matter' };
  return Object.fromEntries(
    block[1].split('\n').filter((line) => line.includes(':')).map((line) => {
      const index = line.indexOf(':');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
  );
}

// Errors of the journal (used by check.mjs).
export function journalErrors(changes, decisions) {
  const errors = [];
  for (const change of changes) {
    if (change.invalid) {
      errors.push(`${change.file}: ${change.invalid}`);
      continue;
    }
    if (!change.file.startsWith(`changes/${change.id}-`)) errors.push(`${change.file}: id ${change.id} does not match the file name`);
    for (const [field, values] of Object.entries(CHANGE_FIELDS)) {
      if (!values.includes(change[field])) errors.push(`${change.file}: ${field} must be ${values.join(' | ')}`);
    }
    if (change.backlog === 'synced' && (change.ticket === 'none' || change.syncedOn === 'none')) {
      errors.push(`${change.file}: synced needs a ticket and a syncedOn date`);
    }
  }
  duplicates(changes.map((change) => change.id)).forEach((id) => errors.push(`changes: ${id} used twice`));
  duplicates(decisions.map((decision) => decision.id)).forEach((id) => errors.push(`DECISIONS.md: ${id} used twice`));
  for (const decision of decisions) {
    if (!/^D-\d{3,}$/.test(decision.id)) errors.push(`DECISIONS.md: "${decision.id}" is not an id like D-001`);
    if (!decision.decision || !decision.why || !decision.memory) errors.push(`DECISIONS.md: ${decision.id} needs Decision, Why and Memory lines`);
  }
  return errors;
}

function duplicates(values) {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}
