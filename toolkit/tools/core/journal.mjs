// Pure rules of the design journal: the changes (changes/DC-*.md, with a front matter) and the decisions (DECISIONS.md), and
// the errors they can hold. No I/O (journal.mjs reads the files, check.mjs prints the errors).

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

/** Errors of the journal (used by check.mjs). */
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
