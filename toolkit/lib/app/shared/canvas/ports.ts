// What the two canvases (the wireframes and the architecture diagrams) ask of the outside.

/**
 * The drawings of one canvas. A write rejects with RefusedError or UnreachableError, except `remove`, whose refusal is not
 * heard. An answer that cannot be read rejects the lists, `read` and `save` with the error of the reading; `create`, `move`
 * and `remove` read no answer.
 */
export interface CanvasRepository<Doc, Row, New> {
  /** the first read of the list: [] when the server refuses or cannot be reached */
  listAtStart(): Promise<Row[]>;
  /** the list read again: what the server answers, whatever its status; rejects when it cannot be reached */
  list(): Promise<Row[]>;
  /** null when the server refuses; rejects when it cannot be reached */
  read(id: string): Promise<Doc | null>;
  /** Gives the drawing as it was saved. */
  save(drawing: Doc): Promise<Doc>;
  /** The answer is not read. */
  create(drawing: New): Promise<void>;
  /** Moves or renames; the answer is not read. */
  move(from: string, to: string): Promise<void>;
  /** A refusal resolves all the same. */
  remove(id: string): Promise<void>;
}

/** What the person typed to name a new drawing. */
export interface AskedName {
  title: string;
  /** the folder, cleaned; '' for the root */
  folder: string;
  /** the name made of the title */
  slug: string;
}

/** The questions a canvas asks the person; false or null when they cancel. */
export interface CanvasQuestions {
  /** the drawing has changes not saved: leave it all the same? */
  confirmLeave(): Promise<boolean>;
  /** `id` is the drawing that is removed on a yes: the question names it */
  confirmDelete(id: string): Promise<boolean>;
  /** the title and the folder of a new drawing, `folders` offered and `folder` already typed */
  askNew(folders: readonly string[], folder: string): Promise<AskedName | null>;
}

/** The address of the screen, which names the open drawing; what else it holds is kept. */
export interface CanvasAddress {
  /** Names the drawing `id`, or none. */
  show(id: string | null): void;
}
