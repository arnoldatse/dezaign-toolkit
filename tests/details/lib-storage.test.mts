// What the browser keeps, through the adapters on a Storage: the contracts of the two ports, then the key and the value written
// for each method.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserPreferences } from '../../dist/toolkit/lib/details/storage/browser-preferences.js';
import { BrowserTabMemory } from '../../dist/toolkit/lib/details/storage/tab-memory.js';
import { preferencesContract } from '../app/helpers/preferences-contract.mts';
import { tabMemoryContract } from '../app/helpers/tab-memory-contract.mts';

/** A Storage in memory, as the browser's: texts only, null for a key that is not there. */
class MemoryStorage implements Storage {
  readonly values: Map<string, string>;

  constructor(values: Record<string, string> = {}) {
    this.values = new Map(Object.entries(values));
  }

  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
}

const broken = (...keys: string[]) => new MemoryStorage(Object.fromEntries(keys.map((key) => [key, '{'])));

preferencesContract('the kept preferences', () => new BrowserPreferences(new MemoryStorage()),
  () => new BrowserPreferences(broken('design.hidden-parts', 'design.spaces-closed', 'design.folders-closed.pages', 'design.toolbar-place')));
tabMemoryContract('the memory of the tab', () => new BrowserTabMemory(new MemoryStorage()),
  () => new BrowserTabMemory(broken('design.board', 'design.edit-groups')));

/** What one call leaves in an empty storage. */
function written<Port>(Adapter: new (storage: Storage) => Port, call: (port: Port) => void) {
  const storage = new MemoryStorage();
  call(new Adapter(storage));
  return Object.fromEntries(storage.values);
}

test('a kept value that is not a list gives no closed name; the hidden parts are given as kept (DT-132)', () => {
  const keys = ['design.spaces-closed', 'design.folders-closed.pages', 'design.hidden-parts'];
  const preferences = new BrowserPreferences(new MemoryStorage(Object.fromEntries(keys.map((key) => [key, '5']))));
  assert.deepEqual(preferences.closedSpaces(), new Set());
  assert.deepEqual(preferences.closedFolders('pages'), new Set());
  assert.equal(preferences.hiddenParts() as unknown, 5);
});

test('each write of a preference has its key and its value', () => {
  const kept = (call: (preferences: BrowserPreferences) => void) => written(BrowserPreferences, call);
  assert.deepEqual(kept((p) => p.setDesignLanguage('fr')), { 'design.lang': 'fr' });
  assert.deepEqual(kept((p) => p.setPreviewTheme('dark')), { 'design.theme': 'dark' });
  assert.deepEqual(kept((p) => p.setToolkitLanguage('es')), { 'design.toolkit-lang': 'es' });
  assert.deepEqual(kept((p) => p.setToolkitAppearance('system')), { 'design.toolkit-appearance': 'system' });
  assert.deepEqual(kept((p) => p.setToolbarPosition('top')), { 'design.toolbar-position': 'top' });
  assert.deepEqual(kept((p) => p.setToolbarPlace({ x: 3, y: 4 })), { 'design.toolbar-place': '{"x":3,"y":4}' });
  assert.deepEqual(kept((p) => p.setToolbarCollapsed(true)), { 'design.toolbar-collapsed': '1' });
  assert.deepEqual(kept((p) => p.setToolbarCollapsed(false)), { 'design.toolbar-collapsed': '0' });
  assert.deepEqual(kept((p) => p.setToolbarKeys(true)), { 'design.toolbar-keys': 'on' });
  assert.deepEqual(kept((p) => p.setToolbarKeys(false)), { 'design.toolbar-keys': 'off' });
  assert.deepEqual(kept((p) => p.markToolbarIntroSeen()), { 'design.toolbar-intro': 'seen' });
  assert.deepEqual(kept((p) => p.setHiddenParts(['ui', 'documents'])), { 'design.hidden-parts': '["ui","documents"]' });
  assert.deepEqual(kept((p) => p.setClosedSpaces(new Set(['', 'client']))), { 'design.spaces-closed': '["","client"]' });
  assert.deepEqual(kept((p) => p.setClosedFolders('pages:client', new Set(['a']))), { 'design.folders-closed.pages:client': '["a"]' });
  assert.deepEqual(kept((p) => p.setWireframeRecognise(true)), { 'design.wireframe-recognise': 'on' });
  assert.deepEqual(kept((p) => p.setWireframeRecognise(false)), { 'design.wireframe-recognise': 'off' });
});

test('each write of the tab has its key and its value', () => {
  const kept = (call: (tab: BrowserTabMemory) => void) => written(BrowserTabMemory, call);
  assert.deepEqual(kept((t) => t.setMode('edit')), { 'design.mode': 'edit' });
  assert.deepEqual(kept((t) => t.setBoardView({ x: 1, y: 2, zoom: 0.5 })), { 'design.board': '{"x":1,"y":2,"zoom":0.5}' });
  assert.deepEqual(kept((t) => t.setBoardSpace('client')), { 'design.board-space': 'client' });
  assert.deepEqual(kept((t) => t.setSpaceNote('Moved.')), { 'design.space-note': 'Moved.' });
  assert.deepEqual(kept((t) => t.setEditGroups(new Set(['texts', 'fill']))), { 'design.edit-groups': '["texts","fill"]' });
});

test('the clears remove their key', () => {
  const local = new MemoryStorage({ 'design.theme': 'dark', 'design.toolbar-place': '{}', other: '1' });
  const preferences = new BrowserPreferences(local);
  preferences.clearPreviewTheme();
  preferences.clearToolbarPlace();
  assert.deepEqual([...local.values.keys()], ['other']);
  const session = new MemoryStorage({ 'design.space-note': 'Moved.', 'design.mode': 'edit' });
  new BrowserTabMemory(session).clearSpaceNote();
  assert.deepEqual([...session.values.keys()], ['design.mode']);
});

test('what the screens wrote before is read the same way', () => {
  const read = (value: string) => new BrowserPreferences(new MemoryStorage({ 'design.toolbar-collapsed': value, 'design.toolbar-keys': value, 'design.wireframe-recognise': value, 'design.toolbar-intro': value }));
  const flags = (value: string) => [read(value).toolbarCollapsed(), read(value).toolbarKeys(), read(value).wireframeRecognise(), read(value).toolbarIntroSeen()];
  assert.deepEqual(flags('1'), [true, true, true, true]);
  assert.deepEqual(flags('off'), [false, false, false, true]);
  assert.deepEqual(flags(''), [false, true, true, false]);
});
