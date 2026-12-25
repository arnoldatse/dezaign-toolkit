// The spaces of the UI design, as the person manages them from the screens.

/** A page or a component moved onto another space. */
export interface EntryMove {
  kind: 'pages' | 'components';
  id: string;
  /** '' for the shared space */
  from: string;
  to: string;
}

export interface MovedEntry {
  /** how many texts followed, 0 when none had to; absent when the space did not change */
  texts?: number | undefined;
  /** the texts left where they were, because the new space has their keys: [] when none; absent as texts */
  kept?: string[] | undefined;
}

/**
 * Every method rejects with RefusedError or UnreachableError. An answer that is accepted but cannot be read (not JSON) rejects
 * with the error of the reading.
 */
export interface SpaceRepository {
  /** Refused when the space is there already. */
  create(id: string, title: string): Promise<void>;
  /** Refused when the space is not there. */
  setTitle(id: string, title: string): Promise<void>;
  /** Moves a space, with the spaces inside it: its new id is its new path; refused when the space is not there, or the path is taken or inside itself. A space renamed to its own id changes nothing and is accepted. */
  rename(id: string, to: string): Promise<void>;
  /** Removes an empty space: no space, page, component nor file (its spec) in it; refused otherwise, or when it is not there. */
  remove(id: string): Promise<void>;
  /** Refused when the space is not there or has its spec already. */
  createSpec(id: string): Promise<void>;
  /** Refused when the page or component is not in `from`, or `to` is not a space. */
  moveEntry(move: EntryMove): Promise<MovedEntry>;
}

/** The questions about the spaces; null or false when the person cancels. */
export interface SpaceQuestions {
  /** the name of a new space inside `parent` ('' for the root) */
  askName(parent: string): Promise<string | null>;
  askTitle(current: string): Promise<string | null>;
  askPath(id: string): Promise<string | null>;
  confirmDelete(id: string): Promise<boolean>;
}

/** What the view words for the spaces. */
export interface SpaceWording {
  /** the sentence of a move, written now and shown once the screen is drawn again */
  movedNote(key: 'spaces.kept' | 'spaces.moved', space: string, n: number | undefined): string;
}
