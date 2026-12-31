// What the person does with the Markdown documents.
import type { DesignEntry } from '../../core/design-config.js';
import { refOf, spaceOf } from '../../core/spaces.js';
import type { CanvasCatalog, DocumentRepository, DocumentRow, EmbedChoice } from './ports.js';

export class ListDocumentsUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  execute(root: string): Promise<DocumentRow[]> {
    return this.#documents.list(root);
  }
}

/** The document a screen opens when it arrives: the one asked, else the first of the list. */
export class FindFirstDocumentUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  /** The list is read even when a document is asked. Null when none is asked and there is none. */
  async execute(root: string, asked: string | null): Promise<string | null> {
    const first = (await this.#documents.list(root))[0]?.path;
    if (!asked && !first) return null;
    // an empty `asked` with a first document is kept as it is, and then refused
    // `!`: with nothing asked, the test above leaves a first document
    return asked ?? first!;
  }
}

export class ReadDocumentUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  execute(path: string): Promise<string> {
    return this.#documents.read(path);
  }
}

export class SaveDocumentUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  execute(path: string, text: string): Promise<void> {
    return this.#documents.save(path, text);
  }
}

export class CreateDocumentUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  execute(path: string, text: string): Promise<void> {
    return this.#documents.create(path, text);
  }
}

export class MoveDocumentUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  execute(from: string, to: string): Promise<void> {
    return this.#documents.move(from, to);
  }
}

export class DeleteDocumentUseCase {
  readonly #documents: DocumentRepository;

  constructor(documents: DocumentRepository) {
    this.#documents = documents;
  }

  execute(path: string): Promise<void> {
    return this.#documents.remove(path);
  }
}

/** What a document can show: the canvases of the design, then its pages, a page of a space named with it. */
export class ListCanvasChoicesUseCase {
  readonly #catalog: CanvasCatalog;

  constructor(catalog: CanvasCatalog) {
    this.#catalog = catalog;
  }

  async execute(pages: readonly Pick<DesignEntry, 'id' | 'space' | 'title'>[]): Promise<EmbedChoice[]> {
    return [
      ...(await this.#catalog.list()),
      // `!`: a page of a valid design has a title (not checked here)
      ...pages.map((page): EmbedChoice => ({ kind: 'page', id: refOf(page), name: spaceOf(page) ? `${page.title} (${spaceOf(page)})` : page.title! })),
    ];
  }
}
