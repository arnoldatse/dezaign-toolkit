// Pure rules of the design journal: the changes (changes/DC-*.md, with a front matter) and the decisions (DECISIONS.md), and
// the errors they can hold. No I/O (app/journal reads the files, app/check prints the errors).
import { UI_LAYOUT } from './layout.mjs';

const { changes: CHANGES, decisionsFile: DECISIONS } = UI_LAYOUT;

/** A change as the journal holds it: the file and the fields of its front matter, none of them checked. */
export interface Change {
  file: string;
  /** why the file has no front matter */
  invalid?: string;
  id?: string;
  title?: string;
  status?: string;
  design?: string;
  backlog?: string;
  ticket?: string;
  syncedOn?: string;
}

/** A decision of DECISIONS.md; a line that is not there is null. */
export interface Decision {
  id: string;
  title: string;
  decision: string | null;
  why: string | null;
  memory: string | null;
}

/** The fields of a change and the values each may take. */
export const CHANGE_FIELDS = Object.freeze({
  status: Object.freeze(['in-progress', 'done']),
  design: Object.freeze(['draft', 'review', 'validated']),
  backlog: Object.freeze(['not-synced', 'synced']),
});

/** The decisions of the text of DECISIONS.md (code blocks are examples, not decisions). */
export function parseDecisions(text: string): Decision[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [heading, ...lines] = block.split('\n');
      const field = (name: string) => lines.find((line) => line.startsWith(`- ${name}:`))?.slice(name.length + 3).trim() ?? null;
      // `!`: split always gives at least one part
      const [id, title] = heading!.split(' · ');
      return { id: id!.trim(), title: title?.trim() ?? '', decision: field('Decision'), why: field('Why'), memory: field('Memory') };
    });
}

/** The front matter of a change (text with \n newlines), or { invalid } when it has none. */
export function frontMatter(text: string): Omit<Change, 'file'> {
  const block = text.match(/^---\n([\s\S]*?)\n---/);
  if (!block) return { invalid: 'no front matter' };
  return Object.fromEntries(
    // `!`: the group of the pattern above is always there
    block[1]!.split('\n').filter((line) => line.includes(':')).map((line) => {
      const index = line.indexOf(':');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
  );
}

/** The change files among the names of a folder (changes/DC-*.md), in order. */
export const changeFileNames = (names: string[]) => names.filter((name) => /^DC-.*\.md$/.test(name)).sort();

/** A change as the journal holds it: its path from the journal folder and its front matter (the text may have CRLF newlines). */
export const changeOf = (name: string, text: string): Change => ({ file: `${CHANGES}/${name}`, ...frontMatter(text.replace(/\r\n/g, '\n')) });

/** Errors of the journal (used by app/check). */
export function journalErrors(changes: Change[], decisions: Decision[]) {
  const errors: string[] = [];
  for (const change of changes) {
    if (change.invalid) {
      errors.push(`${change.file}: ${change.invalid}`);
      continue;
    }
    if (!change.file.startsWith(`${CHANGES}/${change.id}-`)) errors.push(`${change.file}: id ${change.id} does not match the file name`);
    for (const [field, values] of Object.entries(CHANGE_FIELDS)) {
      // `as`: the fields of CHANGE_FIELDS are fields of a change; widened to ask about any text
      if (!(values as readonly (string | undefined)[]).includes(change[field as keyof typeof CHANGE_FIELDS])) errors.push(`${change.file}: ${field} must be ${values.join(' | ')}`);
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
export const changesToBacklog = (changes: Change[]) => changes.filter((change) => change.status === 'done' && change.backlog !== 'synced');

/** The decisions whose memory page was not updated yet (the ones marked `not used` are left out). */
export const decisionsToMemory = <T extends Pick<Decision, 'memory'>>(decisions: T[]): T[] => decisions.filter((decision) => !decision.memory?.startsWith('synced') && decision.memory !== 'not used');

function duplicates<T>(values: T[]) {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}
