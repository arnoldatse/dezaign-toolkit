// The Markdown documents of a screen (content/documents/ or content/architecture/docs/), the canvases they can show, and
// what the panel asks of the outside.
import type { EmbedKind } from '../../core/markdown.js';

/** What the list of documents shows of one. */
export interface DocumentRow {
  path: string;
  title: string;
  folder: string;
  /** YYYY-MM-DD */
  updated: string;
}

/**
 * A path is relative to the design folder (documents/guides/start.md). An answer that is accepted but cannot be read (not
 * JSON) rejects `list` and `read` with the error of the reading; the writes read no answer.
 */
export interface DocumentRepository {
  /** the documents under `root`; [] when the server refuses or cannot be reached */
  list(root: string): Promise<DocumentRow[]>;
  /** The text of a document; rejects with RefusedError (it is not there) or UnreachableError. */
  read(path: string): Promise<string>;
  /** Writes the text of a document. This one, `create` and `move` reject with RefusedError or UnreachableError. */
  save(path: string, text: string): Promise<void>;
  /** As `save`, refused too when the path is taken. */
  create(path: string, text: string): Promise<void>;
  /** Refused too when `to` is taken. */
  move(from: string, to: string): Promise<void>;
  /** A refusal resolves all the same; rejects with UnreachableError. */
  remove(path: string): Promise<void>;
}

/** A canvas or a page a document can show: `id` is a page's reference (its space and its id). */
export interface EmbedChoice {
  kind: EmbedKind;
  id: string;
  name: string;
}

export interface CanvasCatalog {
  /**
   * The diagrams, then the wireframes. Those of a list the server refuses are left out; rejects when it cannot be reached,
   * or with the error of the reading.
   */
  list(): Promise<EmbedChoice[]>;
}

/** What the person typed to name a new document. */
export interface AskedDocument {
  /** without the spaces around it; '' when nothing was typed */
  name: string;
  /** the folder under the root, '' for the root */
  folder: string;
}

/** What the person chose to show in the document. */
export interface AskedEmbed {
  choice: EmbedChoice;
  /** the state of a page, without the spaces around it; '' for none */
  state: string;
}

/** The questions the panel asks the person; false or null when they cancel. */
export interface DocumentQuestions {
  /** the document has changes not saved: leave it all the same? */
  confirmLeave(): Promise<boolean>;
  confirmDelete(path: string): Promise<boolean>;
  /** the title and the folder of a new document, `folders` offered and `folder` already typed */
  askNew(folders: readonly string[], folder: string): Promise<AskedDocument | null>;
  /** one of the choices, which are not empty: the first one is chosen at first */
  askCanvas(choices: readonly EmbedChoice[]): Promise<AskedEmbed | null>;
}

/** The address of the screen, which names the open document; what else it holds is kept, but for what `show` removes. */
export interface DocumentAddress {
  /** Names the document and no diagram any more (`diagram`, `id`). */
  show(path: string): void;
  /** Names the open document at its new place; nothing else changes. */
  follow(path: string): void;
  /** Loads the page again. */
  reload(): void;
}

/** The visual editor, which gives what is typed in it some time later. */
export interface DocumentEditor {
  /** Gives now what was typed and not given yet (DocumentsViewModel.readVisual); nothing when nothing waits. */
  flush(): void;
}
