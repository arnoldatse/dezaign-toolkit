// Pure rules of the design journal: the changes (changes/DC-*.md, with a front matter) and the decisions (DECISIONS.md), and
// the errors they can hold. No I/O (app/journal reads the files, app/check prints the errors).
import { UI_LAYOUT } from './layout.mjs';

const { changes: CHANGES, decisionsFile: DECISIONS } = UI_LAYOUT;

/** The fields of a change and the values each may take. */
export const CHANGE_FIELDS = Object.freeze({
  status: Object.freeze(['in-progress', 'done']),
  design: Object.freeze(['draft', 'review', 'validated']),
  backlog: Object.freeze(['not-synced', 'synced']),
});

/** The decisions of the text of DECISIONS.md (code blocks are examples, not decisions). */
export function parseDecisions(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [heading, ...lines] = block.split('\n');
      const field = (name) => lines.find((line) => line.startsWith(`- ${name}:`))?.slice(name.length + 3).trim() ?? null;
      const [id, title] = heading.split(' · ');
      return { id: id.trim(), title: title?.trim() ?? '', decision: field('Decision'), why: field('Why'), memory: field('Memory') };
    });
}

/** The front matter of a change (text with \n newlines), or { invalid } when it has none. */
export function frontMatter(text) {
  const block = text.match(/^---\n([\s\S]*?)\n---/);
  if (!block) return { invalid: 'no front matter' };
  return Object.fromEntries(
    block[1].split('\n').filter((line) => line.includes(':')).map((line) => {
      const index = line.indexOf(':');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
  );
}

/** The change files among the names of a folder (changes/DC-*.md), in order. */
export const changeFileNames = (names) => names.filter((name) => /^DC-.*\.md$/.test(name)).sort();

/** A change as the journal holds it: its path from the journal folder and its front matter (the text may have CRLF newlines). */
export const changeOf = (name, text) => ({ file: `${CHANGES}/${name}`, ...frontMatter(text.replace(/\r\n/g, '\n')) });

/** Errors of the journal (used by app/check). */
export function journalErrors(changes, decisions) {
  const errors = [];
  for (const change of changes) {
    if (change.invalid) {
      errors.push(`${change.file}: ${change.invalid}`);
      continue;
    }
    if (!change.file.startsWith(`${CHANGES}/${change.id}-`)) errors.push(`${change.file}: id ${change.id} does not match the file name`);
    for (const [field, values] of Object.entries(CHANGE_FIELDS)) {
      if (!values.includes(change[field])) errors.push(`${change.file}: ${field} must be ${values.join(' | ')}`);
    }
    if (change.backlog === 'synced' && (change.ticket === 'none' || change.syncedOn === 'none')) {
      errors.push(`${change.file}: synced needs a ticket and a syncedOn date`);
    }
  }
  duplicates(changes.map((change) => change.id)).forEach((id) => errors.push(`${CHANGES}: ${id} used twice`));
  duplicates(decisions.map((decision) => decision.id)).forEach((id) => errors.push(`${DECISIONS}: ${id} used twice`));
  for (const decision of decisions) {
    if (!/^D-\d{3,}$/.test(decision.id)) errors.push(`${DECISIONS}: "${decision.id}" is not an id like D-001`);
    if (!decision.decision || !decision.why || !decision.memory) errors.push(`${DECISIONS}: ${decision.id} needs Decision, Why and Memory lines`);
  }
  return errors;
}

/** The changes that are finished and not carried to the backlog yet. */
export const changesToBacklog = (changes) => changes.filter((change) => change.status === 'done' && change.backlog !== 'synced');

/** The decisions whose memory page was not updated yet (the ones marked `not used` are left out). */
export const decisionsToMemory = (decisions) => decisions.filter((decision) => !decision.memory?.startsWith('synced') && decision.memory !== 'not used');

function duplicates(values) {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}
