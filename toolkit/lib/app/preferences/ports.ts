// What this browser keeps for the person: for good (Preferences) and for the tab (TabMemory). One method per key; what was
// kept is parsed, not checked (DT-132).

export interface ToolbarPlace {
  x: number;
  y: number;
}

export interface BoardView {
  x: number;
  y: number;
  zoom: number;
}

/** A read of a text gives null when nothing is kept; a read of a list or a set gives a new one each time. */
export interface Preferences {
  designLanguage(): string | null;
  setDesignLanguage(language: string): void;
  /** the theme previewed in this browser */
  previewTheme(): string | null;
  setPreviewTheme(theme: string): void;
  clearPreviewTheme(): void;
  toolkitLanguage(): string | null;
  setToolkitLanguage(language: string): void;
  toolkitAppearance(): string | null;
  setToolkitAppearance(appearance: string): void;
  toolbarPosition(): string | null;
  setToolbarPosition(position: string): void;
  /** null when nothing is kept; throws when what is kept cannot be read */
  toolbarPlace(): ToolbarPlace | null;
  setToolbarPlace(place: ToolbarPlace): void;
  clearToolbarPlace(): void;
  /** false until it is set */
  toolbarCollapsed(): boolean;
  setToolbarCollapsed(collapsed: boolean): void;
  /** true until it is set */
  toolbarKeys(): boolean;
  setToolbarKeys(on: boolean): void;
  /** false until the intro card was marked seen */
  toolbarIntroSeen(): boolean;
  markToolbarIntroSeen(): void;
  /** [] when nothing is kept, or when what is kept cannot be read */
  hiddenParts(): string[];
  setHiddenParts(parts: readonly string[]): void;
  /** empty when nothing is kept, or when what is kept cannot be read */
  closedSpaces(): Set<string>;
  setClosedSpaces(spaces: ReadonlySet<string>): void;
  /** `area` is the part, followed by ':space' for the folders of a space; empty as closedSpaces */
  closedFolders(area: string): Set<string>;
  setClosedFolders(area: string, folders: ReadonlySet<string>): void;
  /** true until it is set */
  wireframeRecognise(): boolean;
  setWireframeRecognise(on: boolean): void;
}

export interface TabMemory {
  mode(): string | null;
  setMode(mode: string): void;
  /** null when nothing is kept; throws when what is kept cannot be read */
  boardView(): BoardView | null;
  setBoardView(view: BoardView): void;
  boardSpace(): string | null;
  setBoardSpace(space: string): void;
  /** what the last move of a page to a space said, to show once the screen is drawn again */
  spaceNote(): string | null;
  setSpaceNote(note: string): void;
  clearSpaceNote(): void;
  /** the open groups of the Edit panel; null when nothing is kept; throws when what is kept cannot be read */
  editGroups(): Set<string> | null;
  setEditGroups(groups: ReadonlySet<string>): void;
}
