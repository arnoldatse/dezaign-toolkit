// The promises of the TabMemory port (toolkit/lib/app/preferences/ports.ts), run on every implementation. `empty` gives one
// with nothing kept; `unreadable` one whose kept JSON cannot be read.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { TabMemory } from '../../../dist/toolkit/lib/app/preferences/ports.js';

export function tabMemoryContract(name: string, empty: () => TabMemory, unreadable: () => TabMemory): void {
  test(`${name}: a board view or edit groups that cannot be read throw`, () => {
    const tab = unreadable();
    assert.throws(() => tab.boardView());
    assert.throws(() => tab.editGroups());
  });

  const read = (tab: TabMemory) => [tab.mode(), tab.boardView(), tab.boardSpace(), tab.spaceNote(), tab.editGroups()];

  test(`${name}: nothing is kept at first, then each write is read back`, () => {
    const tab = empty();
    assert.deepEqual(read(tab), [null, null, null, null, null]);
    tab.setMode('edit');
    tab.setBoardView({ x: 1, y: 2, zoom: 0.5 });
    tab.setBoardSpace('client');
    tab.setSpaceNote('Moved.');
    tab.setEditGroups(new Set(['texts']));
    assert.deepEqual(read(tab), ['edit', { x: 1, y: 2, zoom: 0.5 }, 'client', 'Moved.', new Set(['texts'])]);
    tab.clearSpaceNote();
    assert.equal(tab.spaceNote(), null);
    tab.editGroups()?.add('fill');
    assert.deepEqual(tab.editGroups(), new Set(['texts']));
  });
}
