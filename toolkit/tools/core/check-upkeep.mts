// Pure rules of `npm run check`, what has to be kept up to date, and the report: the sections of a finished change, the journal
// carried to the backlog and the memory, the screenshots against the files they show, the text the command prints. No I/O.
import { dirOf, spaceOf } from '../../lib/core/spaces.js';
import { LAYOUT, MAX_PORT_PATH, SHOT_FOLDERS, UI_LAYOUT, isPortPath, uiPath } from './layout.mjs';
import { printable } from './check-design.mjs';
import { fileMissingError } from './errors.mjs';
import type { FolderPart } from './layout.mjs';
import { OLD_LAYOUT } from './migration.mjs';
import { changesToBacklog, decisionsToMemory } from './journal.mjs';
import type { Change, Decision } from './journal.mjs';
import type { DesignEntry } from '../../lib/core/design-config.js';

/** The old layout (pages at the root of the design, before ui/): the only message, then the command stops. */
export const oldLayoutMessage = (designDir: string) => `error: the design is in the old layout (${designDir}/${OLD_LAYOUT.pages}/…): run npm run migrate (it moves the UI design into ${designDir}/${LAYOUT.ui}/)`;

/** The headings (## …) of the template of a change. */
// `!`: the group of the pattern is always there
export const templateHeadings = (template: string) => [...template.matchAll(/^## (.+)$/gm)].map((match) => match[1]!.trim());

/**
 * A finished change has every section of changes/_TEMPLATE.md, so a development session finds what it needs. Returns warnings.
 * @param template the text of the template ('' when there is none)
 * @param changes the changes of the journal
 * @param texts the text of each finished change, by file
 */
export function changeSectionWarnings(template: string, changes: Change[], texts: ReadonlyMap<string, string>) {
  const warnings: string[] = [];
  const headings = templateHeadings(template);
  for (const change of changes) {
    if (change.status !== 'done') continue;
    const text = texts.get(change.file) ?? '';
    const missing = headings.filter((heading) => !new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm').test(text));
    if (missing.length) warnings.push(`${change.file}: sections missing (${missing.join(', ')})`);
  }
  return warnings;
}

/** The journal against the backlog and the shared memory. Returns warnings. */
export function journalWarnings(changes: Change[], decisions: Pick<Decision, 'memory'>[]) {
  const warnings: string[] = [];
  changesToBacklog(changes).forEach((change) => warnings.push(`${change.file}: done but not in the backlog yet (npm run status)`));
  const toMemory = decisionsToMemory(decisions).length;
  if (toMemory) warnings.push(`${UI_LAYOUT.decisionsFile}: ${toMemory} decision(s) not in the shared memory yet (npm run status)`);
  return warnings;
}

export interface ScreenshotInput {
  designDir: string;
  hasScreenshots: boolean;
  /** for each page and component, the modification times of its screenshots and of the files it is made of */
  entries: { kind: FolderPart; entry: DesignEntry; shots: number[]; sources: number[] }[];
}

/**
 * The screenshots against the design files they show (ui/screenshots/ is not committed: a fresh checkout has none, which is
 * normal: one line, not one per page). Returns warnings.
 */
export function screenshotWarnings({ designDir, hasScreenshots, entries }: ScreenshotInput) {
  if (!hasScreenshots) return [`no ${designDir}/${SHOT_FOLDERS[UI_LAYOUT.pages]}/ yet (not committed): npm run shoot -- <target> before looking at a design`];
  const warnings: string[] = [];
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

// why a listed entry cannot be read, and what to do
function unreadableReason(path: string) {
  if (isPortPath(path)) return '(a broken link, or a link that leads outside the design): copy it into the design';
  if (path.includes('\\')) return '(a backslash in its name): rename it';
  return `(a path of more than ${MAX_PORT_PATH} characters): shorten it`;
}

/** The entries of the design that are listed and cannot be reached, and what to do about each. Returns warnings. */
export const unreachableWarnings = (paths: string[]) => paths.map((path) => `${path}: cannot be read ${unreadableReason(path)}`);

/** The files every design must have. */
export const REQUIRED_FILES = Object.freeze([LAYOUT.designFile, uiPath(UI_LAYOUT.tokensFile), uiPath(UI_LAYOUT.decisionsFile)]);

/** One error per file given as not there: the caller establishes the absence. */
export const missingFileErrors = (paths: readonly string[]) => paths.map((path) => fileMissingError(path).message);

/**
 * The required files that cannot be reached: listed as unreachable themselves, or below a folder that is. A required file that is
 * simply not there is not one of them. Returns errors.
 */
export const blockedFileErrors = (unreachable: string[]) => missingFileErrors(REQUIRED_FILES
  .filter((file) => unreachable.some((path) => `${file}/`.startsWith(`${path}/`))));

/** What the command prints: the warnings, the errors, then the verdict; and its exit code. */
export function checkReport(warnings: string[], errors: string[]): { lines: string[]; code: 0 | 1 } {
  // a name of the design may hold a line break or an escape sequence: no message makes more than its own line
  const lines = [...warnings.map((message) => `warning: ${printable(message)}`), ...errors.map((message) => `error: ${printable(message)}`)];
  lines.push(errors.length ? `\n${errors.length} error(s)` : '\nDesign check: OK');
  return { lines, code: errors.length ? 1 : 0 };
}
