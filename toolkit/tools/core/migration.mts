// Pure rules of `npm run migrate`: which options the command line takes, which old folder of a design goes to which new one,
// and what the command says. No I/O
// (app/migrate looks at the folders and moves them). Paths are from the design folder, with `/`.
import { DesignError } from './errors.mjs';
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

/** The error of a word of the command line that `npm run migrate` does not know. */
export const unknownMigrateArgumentError = (arg: string) => new DesignError('migrate-argument', `unknown argument "${arg}" (the only option is --dry-run)`, { arg });

const DRY_RUN_OPTION = '--dry-run';

/** The values of `npm_config_dry_run` that mean npm's option is off; any other one is a dry run, the safe side. */
const NPM_OFF_VALUES: ReadonlyArray<string | undefined> = Object.freeze([undefined, '', 'false', '0', 'null']);

/**
 * The options of the command line. Any word but `--dry-run` is refused.
 * @param npmDryRun `npm_config_dry_run`, set when `--dry-run` was given to npm itself
 * @returns `fromNpm`: the dry run comes from npm alone, not from the command line
 */
export function migrateOptions(args: string[], npmDryRun: string | undefined) {
  const unknown = args.find((arg) => arg !== DRY_RUN_OPTION);
  if (unknown !== undefined) throw unknownMigrateArgumentError(unknown);
  const asked = args.includes(DRY_RUN_OPTION);
  const fromNpm = !asked && !NPM_OFF_VALUES.includes(npmDryRun);
  return { dryRun: asked || fromNpm, fromNpm };
}

/** The path of an entry of the old screenshots folder. */
const oldShot = (name: string) => `${OLD_LAYOUT.screenshots}/${name}`;

/** Every path the plan looks at: the command tells which of them exist. */
export function probedPaths() {
  return [...OLD_LAYOUT.uiEntries, ...OLD_LAYOUT.uiEntries.map((entry) => uiPath(entry)), ...OLD_LAYOUT.screenshotKinds.flatMap((kind) => [oldShot(kind), `${SHOT_FOLDERS[kind]}/${kind}`])];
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
    const from = oldShot(kind);
    const to = `${folder}/${kind}`;
    if (!present.has(from)) continue;
    if (present.has(to)) skipped.push(from);
    else moves.push({ from, to, label: `${from} → ${to}` });
  }
  return { moves, skipped };
}

/** Whether the old screenshots folder holds nothing but its .gitkeep (it goes then). */
export const isOnlyGitkeep = (names: string[]) => names.every((name) => name === '.gitkeep');

/**
 * The forecast of the dry run: whether the old screenshots folder is left with nothing but its .gitkeep once the moves are
 * made. `names` are those read before the moves. It never decides a removal: after the moves, the folder is read again and
 * `isOnlyGitkeep` decides.
 */
export function isEmptiedBy(moves: Move[], names: string[]) {
  const movedAway = new Set(moves.map((move) => move.from));
  return isOnlyGitkeep(names.filter((name) => !movedAway.has(oldShot(name))));
}

const NOTHING_TO_MOVE = 'Nothing to move: the design is already in the current layout.';

/** What a dry run found: the labels of what would move and stay, and whether the old screenshots folder would go. */
export interface MigrationPreview {
  moved: string[];
  skipped: string[];
  emptied: boolean;
  /** The dry run comes from npm's own option (see migrateOptions): the last line then says how to migrate. */
  fromNpm: boolean;
}

/** What the command says after a dry run. */
export function migrationPreview({ moved, skipped, emptied, fromNpm }: MigrationPreview) {
  return [
    ...(moved.length ? [`Would move: ${moved.join(', ')}`] : []),
    ...(skipped.length ? [`Would stay in place (already in their new place, merge them by hand): ${skipped.join(', ')}`] : []),
    ...(!moved.length && !skipped.length ? [NOTHING_TO_MOVE] : []),
    ...(emptied ? [`Would remove: ${OLD_LAYOUT.screenshots} (nothing left in it)`] : []),
    fromNpm ? "Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)" : 'Dry run: nothing changed.',
  ];
}

/** What the command says at the end. */
export function migrationReport(moved: string[], skipped: string[]) {
  return [
    ...(moved.length ? [`Moved: ${moved.join(', ')}`] : []),
    ...(skipped.length ? [`Left in place (already in their new place, merge them by hand): ${skipped.join(', ')}`] : []),
    ...(!moved.length && !skipped.length ? [NOTHING_TO_MOVE] : []),
    ...(moved.length ? ['Then: npm run check, and commit the move (git sees it as renames).'] : []),
  ];
}
