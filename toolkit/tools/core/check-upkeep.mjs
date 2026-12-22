// Pure rules of `npm run check`, what has to be kept up to date, and the report: the sections of a finished change, the journal
// carried to the backlog and the memory, the screenshots against the files they show, the text the command prints. No I/O.
import { dirOf, spaceOf } from '../../lib/core/spaces.js';
import { LAYOUT, SHOT_FOLDERS, UI_LAYOUT } from './layout.mjs';
import { OLD_LAYOUT } from './migration.mjs';
import { changesToBacklog, decisionsToMemory } from './journal.mjs';

/** The old layout (pages at the root of the design, before ui/): the only message, then the command stops. */
export const oldLayoutMessage = (designDir) => `error: the design is in the old layout (${designDir}/${OLD_LAYOUT.pages}/…): run npm run migrate (it moves the UI design into ${designDir}/${LAYOUT.ui}/)`;

/** The headings (## …) of the template of a change. */
export const templateHeadings = (template) => [...template.matchAll(/^## (.+)$/gm)].map((match) => match[1].trim());

/**
 * A finished change has every section of changes/_TEMPLATE.md, so a development session finds what it needs.
 * @param {string} template the text of the template ('' when there is none)
 * @param {{ file: string, status?: string }[]} changes the changes of the journal
 * @param {Map<string, string>} texts the text of each finished change, by file
 * @returns {string[]} warnings
 */
export function changeSectionWarnings(template, changes, texts) {
  const warnings = [];
  const headings = templateHeadings(template);
  for (const change of changes) {
    if (change.status !== 'done') continue;
    const text = texts.get(change.file) ?? '';
    const missing = headings.filter((heading) => !new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm').test(text));
    if (missing.length) warnings.push(`${change.file}: sections missing (${missing.join(', ')})`);
  }
  return warnings;
}

/**
 * The journal against the backlog and the shared memory.
 * @param {{ file: string, status?: string, backlog?: string }[]} changes
 * @param {{ memory?: string | null }[]} decisions
 * @returns {string[]} warnings
 */
export function journalWarnings(changes, decisions) {
  const warnings = [];
  changesToBacklog(changes).forEach((change) => warnings.push(`${change.file}: done but not in the backlog yet (npm run status)`));
  const toMemory = decisionsToMemory(decisions).length;
  if (toMemory) warnings.push(`${UI_LAYOUT.decisionsFile}: ${toMemory} decision(s) not in the shared memory yet (npm run status)`);
  return warnings;
}

/**
 * The screenshots against the design files they show (ui/screenshots/ is not committed: a fresh checkout has none, which is
 * normal: one line, not one per page).
 * @param {{ designDir: string, hasScreenshots: boolean, entries: { kind: 'pages' | 'components', entry: any, shots: number[], sources: number[] }[] }} input
 * `entries`: for each page and component, the modification times of its screenshots and of the files it is made of.
 * @returns {string[]} warnings
 */
export function screenshotWarnings({ designDir, hasScreenshots, entries }) {
  if (!hasScreenshots) return [`no ${designDir}/${SHOT_FOLDERS[UI_LAYOUT.pages]}/ yet (not committed): npm run shoot -- <target> before looking at a design`];
  const warnings = [];
  for (const { kind, entry, shots, sources } of entries) {
    const where = `${dirOf(spaceOf(entry))}${kind}/${entry.id}`;
    if (!shots.length) {
      warnings.push(`${where}: no screenshot yet (npm run shoot)`);
      continue;
    }
    if (Math.min(...shots) < Math.max(...sources)) warnings.push(`${where}: screenshots older than the design (npm run shoot)`);
  }
  return warnings;
}

/** What the command prints: the warnings, the errors, then the verdict; and its exit code. */
export function checkReport(warnings, errors) {
  const lines = [...warnings.map((message) => `warning: ${message}`), ...errors.map((message) => `error: ${message}`)];
  lines.push(errors.length ? `\n${errors.length} error(s)` : '\nDesign check: OK');
  return { lines, code: errors.length ? 1 : 0 };
}
