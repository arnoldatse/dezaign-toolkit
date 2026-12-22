// The use cases of the Markdown documents of the design (documents/ and architecture/docs/, in folders as deep as wanted;
// behavior of documents-store.mjs of 0.1.x): list, read, write, move, delete, and the links of the documents to their canvases
// and pages made again when a document, a canvas or a page moves. The rules are in core/documents.mts; a path is relative to
// the design folder (documents/mobile/onboarding.md).
import { renderMarkdown } from '../../../lib/core/markdown.js';
import * as core from '../../core/documents.mjs';
import { fileMissingError } from '../../core/errors.mjs';
import { filesAmong, filesUnder, parentOf, readExisting } from '../shared/files.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { documentExistsError } from './errors.mjs';

import type { Embed, EmbedKind } from '../../../lib/core/markdown.js';
import type { DesignFiles, FileTimes, FilesPorts } from '../ports.mjs';

/** What the list of documents shows of one. */
export interface DocumentRow {
  path: string;
  title: string;
  folder: string;
  updated: string;
}

/** The new id of a target that moved, or null. */
type Rename = (kind: EmbedKind, id: string) => string | null;

export interface ListDocumentsInput {
  /** documents or architecture/docs */
  root: string;
}

/** A document by its path: what a use case is asked, and what one that removes or writes answers. */
export interface DocumentPath {
  path: string;
}

export interface DocumentText {
  path: string;
  text: string;
}

export interface WriteDocumentInput {
  path: string;
  text: unknown;
  /** refuses a path that is taken */
  create?: boolean;
}

export interface MoveDocumentInput {
  from: string;
  /** refuses to overwrite */
  to: string;
}

export interface RelinkEmbedsInput {
  kind: Exclude<EmbedKind, 'page'>;
  from: string;
  to: string;
}

export interface RelinkPagesInput {
  /** gives the new reference of a page, or the same one */
  rename: (ref: string) => string;
}

/** One step of the list of every document. */
export type DocumentStep = { root: string; document?: undefined; embeds?: undefined } | { root: string; document: DocumentRow; embeds: Embed[] };

/** The paths of the documents of a root, in alphabetical order (a link that is not a file is left out). */
async function documentPaths(files: DesignFiles, root: string) {
  const paths = (await filesUnder(files, root)).filter((path) => path.endsWith('.md'));
  return (await filesAmong(files, paths)).sort((a, b) => a.localeCompare(b));
}

/** Writes a document again when `change` gives another text. */
async function rewrite(files: DesignFiles, path: string, change: (text: string) => string) {
  const text = await readExisting(files, path);
  const next = change(text);
  if (next !== text) await files.write(path, next);
}

/** Makes the links of every document again, `rename(kind, id)` giving the new id of a target that moved (or null). */
async function relinkAll(files: DesignFiles, rename: Rename) {
  for (const root of core.ROOTS) {
    for (const path of await documentPaths(files, root)) await rewrite(files, path, (text) => core.relink(text, path, rename));
  }
}

export class ListDocumentsUseCase {
  readonly files: DesignFiles;
  readonly times: FileTimes;

  constructor({ files, times }: FilesPorts & { times: FileTimes }) {
    this.files = files;
    this.times = times;
  }

  async execute({ root }: ListDocumentsInput): Promise<DocumentRow[]> {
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
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ path }: DocumentPath): Promise<DocumentText> {
    const clean = core.checkPath(path);
    return { path: clean, text: await readExisting(this.files, clean) };
  }
}

export class WriteDocumentUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ path, text, create = false }: WriteDocumentInput): Promise<DocumentPath> {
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
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ path }: DocumentPath): Promise<void> {
    await rewrite(this.files, core.checkPath(path), (text) => core.relink(text, path));
  }
}

export class MoveDocumentUseCase {
  readonly files: DesignFiles;
  readonly fixEmbedPaths: FixEmbedPathsUseCase;

  constructor({ files, fixEmbedPaths }: FilesPorts & { fixEmbedPaths: FixEmbedPathsUseCase }) {
    this.files = files;
    this.fixEmbedPaths = fixEmbedPaths;
  }

  async execute({ from, to }: MoveDocumentInput): Promise<DocumentPath> {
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
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /** Gives the path as it was given (0.1.x). */
  async execute({ path }: DocumentPath): Promise<DocumentPath> {
    const clean = core.checkPath(path);
    await this.files.removeFile(clean);
    await keepFolder(this.files, parentOf(clean), core.rootOf(clean));
    return { path };
  }
}

/** A canvas moved or renamed: every document that shows it follows (the wireframes and the diagrams are given this use case). */
export class RelinkEmbedsUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ kind, from, to }: RelinkEmbedsInput): Promise<void> {
    await relinkAll(this.files, (embedKind, id) => (embedKind === kind && id === from ? to : null));
  }
}

/** A page moved into another space, or its space renamed: `rename(ref)` gives its new reference (or the same one). */
export class RelinkPagesUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ rename }: RelinkPagesInput): Promise<void> {
    await relinkAll(this.files, (kind, id) => (kind === 'page' && rename(id) !== id ? rename(id) : null));
  }
}

/**
 * Every document of the design with the canvases it shows, root by root, as they are read (a root with no document is left out):
 * first `{ root }`, then `{ root, document, embeds }` for each of its documents.
 */
export class ListEveryDocumentUseCase {
  readonly listDocuments: ListDocumentsUseCase;
  readonly readDocument: ReadDocumentUseCase;

  constructor({ listDocuments, readDocument }: { listDocuments: ListDocumentsUseCase; readDocument: ReadDocumentUseCase }) {
    this.listDocuments = listDocuments;
    this.readDocument = readDocument;
  }

  async *execute(): AsyncGenerator<DocumentStep> {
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
