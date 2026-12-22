// Rules of `npm run migrate` (toolkit/tools/core/migration.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OLD_LAYOUT, isOnlyGitkeep, migrationReport, planMigration, probedPaths } from '../../dist/toolkit/tools/core/migration.mjs';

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
