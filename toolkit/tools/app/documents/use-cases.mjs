// The use cases of the Markdown documents of the design (documents/ and architecture/docs/, in folders as deep as wanted;
// behavior of documents-store.mjs of 0.1.x): list, read, write, move, delete, and the links of the documents to their canvases
// and pages made again when a document, a canvas or a page moves. The rules are in core/documents.mjs; a path is relative to
// the design folder (documents/mobile/onboarding.md).
import { renderMarkdown } from '../../../lib/core/markdown.js';
import * as core from '../../core/documents.mjs';
import { fileMissingError } from '../../core/errors.mjs';
import { filesUnder, parentOf, readExisting } from '../shared/files.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { documentExistsError } from './errors.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
/** @typedef {import('../ports.mjs').FileTimes} FileTimes */
/** @typedef {{ path: string, title: string, folder: string, updated: string }} DocumentRow */

/** The paths of the documents of a root, in alphabetical order. */
async function documentPaths(files, root) {
  return (await filesUnder(files, root)).filter((path) => path.endsWith('.md')).sort((a, b) => a.localeCompare(b));
}

/** Writes a document again when `change` gives another text. */
async function rewrite(files, path, change) {
  const text = await readExisting(files, path);
  const next = change(text);
  if (next !== text) await files.write(path, next);
}

/** Makes the links of every document again, `rename(kind, id)` giving the new id of a target that moved (or null). */
async function relinkAll(files, rename) {
  for (const root of core.ROOTS) {
    for (const path of await documentPaths(files, root)) await rewrite(files, path, (text) => core.relink(text, path, rename));
  }
}

export class ListDocumentsUseCase {
  /** @param {{ files: DesignFiles, times: FileTimes }} ports */
  constructor({ files, times }) {
    this.files = files;
    this.times = times;
  }

  /** @param {{ root: string }} input documents or architecture/docs @returns {Promise<DocumentRow[]>} */
  async execute({ root }) {
    core.checkRoot(root);
    // documentPaths sorts once; Promise.all keeps that order
    return Promise.all((await documentPaths(this.files, root)).map(async (path) => {
      const [text, time] = await Promise.all([readExisting(this.files, path), this.times.modifiedAt(path)]);
      if (time === null) throw fileMissingError(path);
      return { path, title: core.titleOf(text, path), folder: core.folderOf(path, root), updated: core.dayOf(time) };
    }));
  }
}

export class ReadDocumentUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ path: string }} input @returns {Promise<{ path: string, text: string }>} */
  async execute({ path }) {
    const clean = core.checkPath(path);
    return { path: clean, text: await readExisting(this.files, clean) };
  }
}

export class WriteDocumentUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ path: string, text: string, create?: boolean }} input create: refuses a path that is taken @returns {Promise<{ path: string }>} */
  async execute({ path, text, create = false }) {
    const clean = core.checkPath(path);
    if (create && (await this.files.kind(clean))) throw documentExistsError(clean);
    const body = core.bodyOf(text);
    await this.files.makeFolder(parentOf(clean));
    await fillFolder(this.files, parentOf(clean));
    await this.files.write(clean, body);
    return { path: clean };
  }
}

/** A document moved: its own links to its canvases start from its new folder. */
export class FixEmbedPathsUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ path: string }} input @returns {Promise<void>} */
  async execute({ path }) {
    await rewrite(this.files, core.checkPath(path), (text) => core.relink(text, path));
  }
}

export class MoveDocumentUseCase {
  /** @param {{ files: DesignFiles, fixEmbedPaths: FixEmbedPathsUseCase }} ports */
  constructor({ files, fixEmbedPaths }) {
    this.files = files;
    this.fixEmbedPaths = fixEmbedPaths;
  }

  /** @param {{ from: string, to: string }} input refuses to overwrite @returns {Promise<{ path: string }>} */
  async execute({ from, to }) {
    const [source, target] = [core.checkPath(from), core.checkPath(to)];
    if (await this.files.kind(target)) throw documentExistsError(target);
    // a missing document leaves nothing behind (0.1.x made the target folder first, then failed on the rename)
    if (!(await this.files.kind(source))) throw fileMissingError(source, { to: target });
    await this.files.makeFolder(parentOf(target));
    await fillFolder(this.files, parentOf(target));
    await this.files.move(source, target);
    await this.fixEmbedPaths.execute({ path: target });
    await keepFolder(this.files, parentOf(source), core.rootOf(source));
    return { path: target };
  }
}

export class DeleteDocumentUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ path: string }} input @returns {Promise<{ path: string }>} the path as it was given (0.1.x) */
  async execute({ path }) {
    const clean = core.checkPath(path);
    await this.files.removeFile(clean);
    await keepFolder(this.files, parentOf(clean), core.rootOf(clean));
    return { path };
  }
}

/** A canvas moved or renamed: every document that shows it follows (the wireframes and the diagrams are given this use case). */
export class RelinkEmbedsUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ kind: 'wireframe' | 'diagram', from: string, to: string }} input @returns {Promise<void>} */
  async execute({ kind, from, to }) {
    await relinkAll(this.files, (embedKind, id) => (embedKind === kind && id === from ? to : null));
  }
}

/** A page moved into another space, or its space renamed: `rename(ref)` gives its new reference (or the same one). */
export class RelinkPagesUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ rename: (ref: string) => string }} input @returns {Promise<void>} */
  async execute({ rename }) {
    await relinkAll(this.files, (kind, id) => (kind === 'page' && rename(id) !== id ? rename(id) : null));
  }
}

/**
 * Every document of the design with the canvases it shows, root by root, as they are read (a root with no document is left out):
 * first `{ root }`, then `{ root, document, embeds }` for each of its documents.
 */
export class ListEveryDocumentUseCase {
  /** @param {{ listDocuments: ListDocumentsUseCase, readDocument: ReadDocumentUseCase }} useCases */
  constructor({ listDocuments, readDocument }) {
    this.listDocuments = listDocuments;
    this.readDocument = readDocument;
  }

  /** @returns {AsyncGenerator<{ root: string, document?: DocumentRow, embeds?: { kind: string, id: string, query: string }[] }>} */
  async *execute() {
    for (const root of core.ROOTS) {
      const documents = await this.listDocuments.execute({ root });
      if (!documents.length) continue;
      yield { root };
      for (const document of documents) {
        const { text } = await this.readDocument.execute({ path: document.path });
        yield { root, document, embeds: renderMarkdown(text).embeds };
      }
    }
  }
}
