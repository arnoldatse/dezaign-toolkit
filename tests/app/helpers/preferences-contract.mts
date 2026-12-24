// The promises of the Preferences port (toolkit/lib/app/preferences/ports.ts), run on every implementation. `empty` gives one
// with nothing kept; `unreadable` one whose kept JSON cannot be read.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Preferences } from '../../../dist/toolkit/lib/app/preferences/ports.js';

export function preferencesContract(name: string, empty: () => Preferences, unreadable: () => Preferences): void {
  test(`${name}: a list or a set that cannot be read is empty, and a toolbar place throws`, () => {
    const kept = unreadable();
    assert.deepEqual([kept.hiddenParts(), kept.closedSpaces(), kept.closedFolders('pages')], [[], new Set(), new Set()]);
    assert.throws(() => kept.toolbarPlace());
  });

  const read = (kept: Preferences) => [kept.designLanguage(), kept.previewTheme(), kept.toolkitLanguage(), kept.toolkitAppearance(), kept.toolbarPosition(), kept.toolbarPlace(),
    kept.toolbarCollapsed(), kept.toolbarKeys(), kept.toolbarIntroSeen(), kept.hiddenParts(), kept.closedSpaces(), kept.closedFolders('pages'), kept.wireframeRecognise()];

  test(`${name}: what each read gives when nothing is kept`, () => {
    assert.deepEqual(read(empty()), [null, null, null, null, null, null, false, true, false, [], new Set(), new Set(), true]);
  });

  test(`${name}: each write is read back`, () => {
    const kept = empty();
    kept.setDesignLanguage('fr');
    kept.setPreviewTheme('dark');
    kept.setToolkitLanguage('es');
    kept.setToolkitAppearance('light');
    kept.setToolbarPosition('top');
    kept.setToolbarPlace({ x: 3, y: 4 });
    kept.setToolbarCollapsed(true);
    kept.setToolbarKeys(false);
    kept.markToolbarIntroSeen();
    kept.setHiddenParts(['ui']);
    kept.setClosedSpaces(new Set(['', 'client']));
    kept.setClosedFolders('pages', new Set(['mobile']));
    kept.setWireframeRecognise(false);
    assert.deepEqual(read(kept), ['fr', 'dark', 'es', 'light', 'top', { x: 3, y: 4 }, true, false, true, ['ui'], new Set(['', 'client']), new Set(['mobile']), false]);
    kept.setToolbarCollapsed(false);
    kept.setToolbarKeys(true);
    kept.setWireframeRecognise(true);
    assert.deepEqual([kept.toolbarCollapsed(), kept.toolbarKeys(), kept.wireframeRecognise()], [false, true, true]);
  });

  test(`${name}: the preview theme and the toolbar place are cleared`, () => {
    const kept = empty();
    kept.setPreviewTheme('dark');
    kept.setToolbarPlace({ x: 3, y: 4 });
    kept.clearPreviewTheme();
    kept.clearToolbarPlace();
    assert.deepEqual([kept.previewTheme(), kept.toolbarPlace()], [null, null]);
  });

  test(`${name}: the closed folders of each area are apart, and each read gives a new list`, () => {
    const kept = empty();
    kept.setClosedFolders('pages:client', new Set(['a']));
    assert.deepEqual([kept.closedFolders('pages'), kept.closedFolders('pages:client')], [new Set(), new Set(['a'])]);
    kept.closedFolders('pages:client').add('b');
    kept.closedSpaces().add('c');
    kept.hiddenParts().push('ui');
    assert.deepEqual([kept.closedFolders('pages:client'), kept.closedSpaces(), kept.hiddenParts()], [new Set(['a']), new Set(), []]);
  });
}
