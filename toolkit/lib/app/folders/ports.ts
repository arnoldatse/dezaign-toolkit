// The folders of a part (wireframes, diagrams, documents, pages, components…); `space` is '' for the shared one, and only
// pages and components have others.

/**
 * A write rejects with RefusedError or UnreachableError. An answer that is accepted but cannot be read (not JSON) rejects with
 * the error of the reading, for the list and for every write.
 */
export interface FolderRepository {
  /** every folder of the part; [] when the server refuses or cannot be reached */
  list(area: string, space: string): Promise<string[]>;
  /** Gives the folder made; refused when it is there already. */
  create(area: string, space: string, path: string): Promise<string>;
  /**
   * Moves a folder and what it holds; refused when it is not there, when the path is taken, or goes into the folder itself. A
   * folder renamed to its own path changes nothing and is accepted.
   */
  rename(area: string, space: string, path: string, to: string): Promise<void>;
  /** Removes an empty folder; refused when it holds an item, or is not there (pages and components: then nothing changes). */
  remove(area: string, space: string, path: string): Promise<void>;
  /**
   * Moves an item into a folder ('' for the root) and gives its new id (a page or a component keeps its id); refused when the
   * item is not there, except a wireframe, a diagram or a document asked into the folder of its id: nothing changes.
   */
  moveItem(area: string, space: string, id: string, to: string): Promise<string>;
}

/** The questions the folders ask the person; null or false when they cancel. */
export interface FolderQuestions {
  /** the name of a new folder inside `parent` ('' for the root) */
  askName(parent: string): Promise<string | null>;
  /** the new path of a folder */
  askPath(from: string): Promise<string | null>;
  confirmDelete(path: string): Promise<boolean>;
}

/** What the view words for the folders. */
export interface FolderWording {
  /** how the person reads the root in a notice */
  rootName(): string;
}
