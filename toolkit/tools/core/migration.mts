// Pure rules of `npm run migrate`: which old folder of a design goes to which new one, and what the command says. No I/O
// (app/migrate looks at the folders and moves them). Paths are from the design folder, with `/`.
import { SHOT_FOLDERS, uiPath } from './layout.mjs';

/** The names of the old layout (the design before `ui/`), kept as they were whatever the current layout calls its own. */
export const OLD_LAYOUT = Object.freeze({
  /** What was at the root of the design folder and moves to `ui/`. */
  uiEntries: Object.freeze(['pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md']),
  /** The folder of the screenshots (one for every kind). */
  screenshots: 'screenshots',
  /** The folder of the pages: its presence at the root of the design is how the old layout is recognised. */
  pages: 'pages',
  /** The kinds of the old `screenshots/<kind>` folders, in the order they move. */
  screenshotKinds: Object.freeze(['pages', 'components', 'spec', 'wireframes', 'diagrams'] as const),
});

/** Every path the plan looks at: the command tells which of them exist. */
export function probedPaths() {
  return [...OLD_LAYOUT.uiEntries, ...OLD_LAYOUT.uiEntries.map((entry) => uiPath(entry)), ...OLD_LAYOUT.screenshotKinds.flatMap((kind) => [`${OLD_LAYOUT.screenshots}/${kind}`, `${SHOT_FOLDERS[kind]}/${kind}`])];
}

/** One move of the plan, and its label for the report. */
export interface Move {
  from: string;
  to: string;
  label: string;
}

/**
 * The plan: what moves and what stays because its new place is taken already.
 * @param present the paths that exist
 */
export function planMigration(present: { has: (path: string) => boolean }) {
  const moves: Move[] = [];
  const skipped: string[] = [];
  for (const entry of OLD_LAYOUT.uiEntries) {
    if (!present.has(entry)) continue;
    if (present.has(uiPath(entry))) skipped.push(entry);
    else moves.push({ from: entry, to: uiPath(entry), label: entry });
  }
  // the screenshots, kind by kind (a kind already in its new place stays where it was, to merge by hand)
  for (const kind of OLD_LAYOUT.screenshotKinds) {
    const folder = SHOT_FOLDERS[kind];
    const from = `${OLD_LAYOUT.screenshots}/${kind}`;
    const to = `${folder}/${kind}`;
    if (!present.has(from)) continue;
    if (present.has(to)) skipped.push(from);
    else moves.push({ from, to, label: `${from} → ${to}` });
  }
  return { moves, skipped };
}

/** Whether the old screenshots folder holds nothing but its .gitkeep (it goes then). */
export const isOnlyGitkeep = (names: string[]) => names.every((name) => name === '.gitkeep');

/** What the command says at the end. */
export function migrationReport(moved: string[], skipped: string[]) {
  return [
    ...(moved.length ? [`Moved: ${moved.join(', ')}`] : []),
    ...(skipped.length ? [`Left in place (already in their new place, merge them by hand): ${skipped.join(', ')}`] : []),
    ...(!moved.length && !skipped.length ? ['Nothing to move: the design is already in the current layout.'] : []),
    ...(moved.length ? ['Then: npm run check, and commit the move (git sees it as renames).'] : []),
  ];
}
