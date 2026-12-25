// What this browser keeps for the tab, one key of the Storage given (`sessionStorage`) per value of the TabMemory port. What
// was kept is parsed, not checked (DT-132).
import type { TabMemory } from '../../app/preferences/ports.js';
import type { View } from '../../core/view-zoom.js';

const KEYS = {
  mode: 'design.mode',
  boardView: 'design.board',
  boardSpace: 'design.board-space',
  spaceNote: 'design.space-note',
  editGroups: 'design.edit-groups',
} as const;

export class BrowserTabMemory implements TabMemory {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    this.#storage = storage;
  }

  mode() { return this.#storage.getItem(KEYS.mode); }
  setMode(mode: string) { this.#storage.setItem(KEYS.mode, mode); }

  boardView(): View | null {
    return JSON.parse(this.#storage.getItem(KEYS.boardView) ?? 'null');
  }

  setBoardView(view: View) { this.#storage.setItem(KEYS.boardView, JSON.stringify(view)); }
  boardSpace() { return this.#storage.getItem(KEYS.boardSpace); }
  setBoardSpace(space: string) { this.#storage.setItem(KEYS.boardSpace, space); }
  spaceNote() { return this.#storage.getItem(KEYS.spaceNote); }
  setSpaceNote(note: string) { this.#storage.setItem(KEYS.spaceNote, note); }
  clearSpaceNote() { this.#storage.removeItem(KEYS.spaceNote); }

  editGroups(): Set<string> | null {
    const kept = this.#storage.getItem(KEYS.editGroups);
    return kept === null ? null : new Set(JSON.parse(kept));
  }

  setEditGroups(groups: ReadonlySet<string>) { this.#storage.setItem(KEYS.editGroups, JSON.stringify([...groups])); }
}
