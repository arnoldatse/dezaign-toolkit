// Rules of `npm run migrate` (toolkit/tools/core/migration.mts): exact literals observed from 0.1.x, except the options,
// the dry run and `isEmptiedBy`, from DT-67 (plan 2026-12-22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refused } from './helpers/refused.mjs';
import { OLD_LAYOUT, isOnlyGitkeep, migrationReport, planMigration, probedPaths, isEmptiedBy, migrateOptions, migrationPreview } from '../../dist/toolkit/tools/core/migration.mjs';

test('what moves into ui/, frozen, and the old screenshots folder', () => {
  assert.deepEqual({ ...OLD_LAYOUT, uiEntries: [...OLD_LAYOUT.uiEntries], screenshotKinds: [...OLD_LAYOUT.screenshotKinds] }, { uiEntries: ['pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md'], screenshots: 'screenshots', pages: 'pages', screenshotKinds: ['pages', 'components', 'spec', 'wireframes', 'diagrams'] });
  assert.deepEqual([Object.isFrozen(OLD_LAYOUT), Object.isFrozen(OLD_LAYOUT.uiEntries), Object.isFrozen(OLD_LAYOUT.screenshotKinds)], [true, true, true]);
});

test('the paths the plan looks at: the old and new place of each entry, then of each kind of picture', () => {
  assert.deepEqual(probedPaths(), [
    'pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md',
    'ui/pages', 'ui/components', 'ui/tokens', 'ui/styles', 'ui/i18n', 'ui/spec', 'ui/wireframes', 'ui/changes', 'ui/DECISIONS.md',
    'screenshots/pages', 'ui/screenshots/pages',
    'screenshots/components', 'ui/screenshots/components',
    'screenshots/spec', 'ui/screenshots/spec',
    'screenshots/wireframes', 'ui/screenshots/wireframes',
    'screenshots/diagrams', 'architecture/screenshots/diagrams',
  ]);
});

test('an old design: every entry present moves, its pictures go to the part they show', () => {
  const present = new Set(['pages', 'DECISIONS.md', 'tokens', 'screenshots/pages', 'screenshots/diagrams']);
  assert.deepEqual(planMigration(present), {
    moves: [
      { from: 'pages', to: 'ui/pages', label: 'pages' },
      { from: 'tokens', to: 'ui/tokens', label: 'tokens' },
      { from: 'DECISIONS.md', to: 'ui/DECISIONS.md', label: 'DECISIONS.md' },
      { from: 'screenshots/pages', to: 'ui/screenshots/pages', label: 'screenshots/pages → ui/screenshots/pages' },
      { from: 'screenshots/diagrams', to: 'architecture/screenshots/diagrams', label: 'screenshots/diagrams → architecture/screenshots/diagrams' },
    ],
    skipped: [],
  });
});

test('a place already taken is left, an entry that is not there is ignored (both sides of each test)', () => {
  const present = new Set(['pages', 'ui/pages', 'components', 'ui/styles', 'screenshots/spec', 'ui/screenshots/spec', 'screenshots/wireframes', 'ui/screenshots/pages']);
  assert.deepEqual(planMigration(present), {
    moves: [
      { from: 'components', to: 'ui/components', label: 'components' },
      { from: 'screenshots/wireframes', to: 'ui/screenshots/wireframes', label: 'screenshots/wireframes → ui/screenshots/wireframes' },
    ],
    skipped: ['pages', 'screenshots/spec'],
  });
});

test('a design already migrated has nothing to move', () => {
  assert.deepEqual(planMigration(new Set(['ui/pages', 'ui/screenshots/pages', 'design.json'])), { moves: [], skipped: [] });
});

test('the old screenshots folder goes when nothing but .gitkeep is left, an empty one too', () => {
  assert.deepEqual([isOnlyGitkeep(['.gitkeep']), isOnlyGitkeep([]), isOnlyGitkeep(['.gitkeep', 'a.png']), isOnlyGitkeep(['pages'])], [true, true, false, false]);
});

test('the report: what moved, what stayed, or nothing; the last line only after a move', () => {
  assert.deepEqual(migrationReport(['pages', 'tokens'], []), ['Moved: pages, tokens', 'Then: npm run check, and commit the move (git sees it as renames).']);
  assert.deepEqual(migrationReport([], ['spec']), ['Left in place (already in their new place, merge them by hand): spec']);
  assert.deepEqual(migrationReport(['pages'], ['spec', 'i18n']), ['Moved: pages', 'Left in place (already in their new place, merge them by hand): spec, i18n', 'Then: npm run check, and commit the move (git sees it as renames).']);
  assert.deepEqual(migrationReport([], []), ['Nothing to move: the design is already in the current layout.']);
});

test('the only option is --dry-run, given once, twice or not at all', () => {
  assert.deepEqual([migrateOptions([], undefined), migrateOptions(['--dry-run'], undefined), migrateOptions(['--dry-run', '--dry-run'], undefined)], [
    { dryRun: false, fromNpm: false },
    { dryRun: true, fromNpm: false },
    { dryRun: true, fromNpm: false },
  ]);
});

test('every other word is refused, the first one named', () => {
  const refusals = [
    [['--dryrun'], '--dryrun'],
    [['--dry-run=true'], '--dry-run=true'],
    [['-n'], '-n'],
    [['--help'], '--help'],
    [['ui'], 'ui'],
    [[''], ''],
    [['--dry-run', 'x'], 'x'],
    [['x', 'y'], 'x'],
  ];
  assert.equal(refusals.length, 8);
  for (const [args, arg] of refusals) refused(() => migrateOptions(args, undefined), 'migrate-argument', `unknown argument "${arg}" (the only option is --dry-run)`, { arg });
});

test('npm_config_dry_run is off only when empty, false, 0 or null; any other value is a dry run', () => {
  const off = [undefined, '', 'false', '0', 'null'];
  const on = ['true', '1', 'yes', 'TRUE', 'False'];
  assert.deepEqual([off.length, on.length], [5, 5]);
  for (const value of off) assert.deepEqual(migrateOptions([], value), { dryRun: false, fromNpm: false });
  for (const value of on) assert.deepEqual(migrateOptions([], value), { dryRun: true, fromNpm: true });
});

test('--dry-run on the command line is a dry run whatever npm says, and an unknown word is refused', () => {
  assert.deepEqual(migrateOptions(['--dry-run'], 'false'), { dryRun: true, fromNpm: false });
  // given both ways, the command line wins: no word about npm
  assert.deepEqual(migrateOptions(['--dry-run'], 'true'), { dryRun: true, fromNpm: false });
  refused(() => migrateOptions(['--dryrun'], 'true'), 'migrate-argument', 'unknown argument "--dryrun" (the only option is --dry-run)', { arg: '--dryrun' });
});

test('the preview: what would move, stay and go, or nothing to move; always that nothing changed', () => {
  const preview = (moved, skipped, emptied) => migrationPreview({ moved, skipped, emptied, fromNpm: false });
  assert.deepEqual(preview(['pages', 'tokens'], [], false), ['Would move: pages, tokens', 'Dry run: nothing changed.']);
  assert.deepEqual(preview([], ['spec', 'i18n'], false), ['Would stay in place (already in their new place, merge them by hand): spec, i18n', 'Dry run: nothing changed.']);
  assert.deepEqual(preview(['pages'], ['spec'], true), [
    'Would move: pages',
    'Would stay in place (already in their new place, merge them by hand): spec',
    'Would remove: screenshots (nothing left in it)',
    'Dry run: nothing changed.',
  ]);
  assert.deepEqual(preview([], [], false), ['Nothing to move: the design is already in the current layout.', 'Dry run: nothing changed.']);
  assert.deepEqual(preview([], [], true), ['Nothing to move: the design is already in the current layout.', 'Would remove: screenshots (nothing left in it)', 'Dry run: nothing changed.']);
});

test('a dry run asked to npm says so and how to migrate', () => {
  assert.deepEqual(migrationPreview({ moved: ['pages'], skipped: [], emptied: false, fromNpm: true }), ['Would move: pages', "Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)"]);
});

test('the moves empty the old screenshots folder when they take all of it but .gitkeep', () => {
  const moves = [
    { from: 'screenshots/pages', to: 'ui/screenshots/pages', label: 'screenshots/pages → ui/screenshots/pages' },
    { from: 'screenshots/spec', to: 'ui/screenshots/spec', label: 'screenshots/spec → ui/screenshots/spec' },
  ];
  assert.deepEqual(
    [isEmptiedBy(moves, ['.gitkeep', 'pages', 'spec']), isEmptiedBy(moves, ['pages', 'spec', 'wireframes']), isEmptiedBy(moves, ['pages', 'a.png']), isEmptiedBy([], ['.gitkeep']), isEmptiedBy([], []), isEmptiedBy([], ['pages'])],
    [true, false, false, true, true, false],
  );
  // a move from the root of the design is not one from the screenshots folder
  assert.equal(isEmptiedBy([{ from: 'pages', to: 'ui/pages', label: 'pages' }], ['pages']), false);
});
