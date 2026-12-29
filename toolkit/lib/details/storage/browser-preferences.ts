// What this browser keeps for good, one key of the Storage given (`localStorage`) per value of the Preferences port. What was
// kept is parsed, not checked (DT-132).
import type { Preferences, ToolbarPlace } from '../../app/preferences/ports.js';

const KEYS = {
  designLanguage: 'design.lang',
  previewTheme: 'design.theme',
  toolkitLanguage: 'design.toolkit-lang',
  toolkitAppearance: 'design.toolkit-appearance',
  toolbarPosition: 'design.toolbar-position',
  toolbarPlace: 'design.toolbar-place',
  toolbarCollapsed: 'design.toolbar-collapsed',
  toolbarKeys: 'design.toolbar-keys',
  toolbarIntro: 'design.toolbar-intro',
  hiddenParts: 'design.hidden-parts',
  closedSpaces: 'design.spaces-closed',
  closedFolders: 'design.folders-closed.',
  wireframeRecognise: 'design.wireframe-recognise',
} as const;

/** The keys of the two switches of the toolbar, which also name them in the markup of the preferences. */
export const TOOLBAR_SWITCH_KEYS = { collapsed: KEYS.toolbarCollapsed, keys: KEYS.toolbarKeys } as const;

/** The keys of the toolkit's own appearance and language, for the modules that read them as they load (dom/). */
export const TOOLKIT_KEYS = { appearance: KEYS.toolkitAppearance, language: KEYS.toolkitLanguage } as const;

export class BrowserPreferences implements Preferences {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    this.#storage = storage;
  }

  designLanguage() { return this.#storage.getItem(KEYS.designLanguage); }
  setDesignLanguage(language: string) { this.#storage.setItem(KEYS.designLanguage, language); }
  previewTheme() { return this.#storage.getItem(KEYS.previewTheme); }
  setPreviewTheme(theme: string) { this.#storage.setItem(KEYS.previewTheme, theme); }
  clearPreviewTheme() { this.#storage.removeItem(KEYS.previewTheme); }
  toolkitLanguage() { return this.#storage.getItem(KEYS.toolkitLanguage); }
  setToolkitLanguage(language: string) { this.#storage.setItem(KEYS.toolkitLanguage, language); }
  toolkitAppearance() { return this.#storage.getItem(KEYS.toolkitAppearance); }
  setToolkitAppearance(appearance: string) { this.#storage.setItem(KEYS.toolkitAppearance, appearance); }
  toolbarPosition() { return this.#storage.getItem(KEYS.toolbarPosition); }
  setToolbarPosition(position: string) { this.#storage.setItem(KEYS.toolbarPosition, position); }

  toolbarPlace(): ToolbarPlace | null {
    return JSON.parse(this.#storage.getItem(KEYS.toolbarPlace) ?? 'null');
  }

  setToolbarPlace(place: ToolbarPlace) { this.#storage.setItem(KEYS.toolbarPlace, JSON.stringify(place)); }
  clearToolbarPlace() { this.#storage.removeItem(KEYS.toolbarPlace); }
  toolbarCollapsed() { return this.#storage.getItem(KEYS.toolbarCollapsed) === '1'; }
  setToolbarCollapsed(collapsed: boolean) { this.#storage.setItem(KEYS.toolbarCollapsed, collapsed ? '1' : '0'); }
  toolbarKeys() { return this.#storage.getItem(KEYS.toolbarKeys) !== 'off'; }
  setToolbarKeys(on: boolean) { this.#storage.setItem(KEYS.toolbarKeys, on ? 'on' : 'off'); }
  toolbarIntroSeen() { return Boolean(this.#storage.getItem(KEYS.toolbarIntro)); }
  markToolbarIntroSeen() { this.#storage.setItem(KEYS.toolbarIntro, 'seen'); }

  // the kept value as it is, a list or not (DT-132)
  hiddenParts(): string[] { return this.#list(KEYS.hiddenParts, (kept) => kept as string[], []); }

  setHiddenParts(parts: readonly string[]) { this.#storage.setItem(KEYS.hiddenParts, JSON.stringify(parts)); }
  closedSpaces() { return this.#set(KEYS.closedSpaces); }
  setClosedSpaces(spaces: ReadonlySet<string>) { this.#storage.setItem(KEYS.closedSpaces, JSON.stringify([...spaces])); }
  closedFolders(area: string) { return this.#set(KEYS.closedFolders + area); }
  setClosedFolders(area: string, folders: ReadonlySet<string>) { this.#storage.setItem(KEYS.closedFolders + area, JSON.stringify([...folders])); }
  wireframeRecognise() { return this.#storage.getItem(KEYS.wireframeRecognise) !== 'off'; }
  setWireframeRecognise(on: boolean) { this.#storage.setItem(KEYS.wireframeRecognise, on ? 'on' : 'off'); }

  #set(key: string): Set<string> {
    return this.#list(key, (kept) => new Set(kept as string[]), new Set<string>());
  }

  // a kept list, read again each time; `empty` when what is kept cannot be read or `made` refuses it
  #list<Value>(key: string, made: (kept: unknown) => Value, empty: Value): Value {
    try {
      return made(JSON.parse(this.#storage.getItem(key) ?? '[]'));
    } catch {
      return empty;
    }
  }
}
