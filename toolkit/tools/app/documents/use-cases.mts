// The use cases of the Markdown documents of the design (documents/ and architecture/docs/, in folders as deep as wanted;
// behavior of documents-store.mjs of 0.1.x): list, read, write, move, delete, and the links of the documents to their canvases
// and pages made again when a document, a canvas or a page moves. The rules are in core/documents.mts; a path is relative to
// the design folder (documents/mobile/onboarding.md).
import { renderMarkdown } from '../../../lib/core/markdown.js';
import * as core from '../../core/documents.mjs';
import { checkNotDamaged } from '../../core/damaged.mjs';
import { fileMissingError } from '../../core/errors.mjs';
import { isPrivatePath } from '../../core/layout.mjs';
import { filesAmong, filesUnder, isNotUtf8, parentOf, readExisting, readExistingToEdit } from '../shared/files.mjs';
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

/** A file or a canvas that moves: where it is, where it goes. */
export interface Moved {
  from: string;
  to: string;
}

export interface RelinkEmbedsInput {
  kind: Exclude<EmbedKind, 'page'>;
  /** the canvases that move, by id */
  moves: readonly Moved[];
}

export interface FixEmbedPathsInput {
  /** the documents that move, by path */
  moves: readonly Moved[];
}

/** A document that `plan` found to rewrite: its path once everything has moved, and what its text becomes. */
export interface PlannedRewrite {
  path: string;
  change: (text: string) => string;
}

/** What `plan` gives and `execute` takes: `execute` reads each text again, so that what changed since the plan is kept. */
export interface PlannedWrites {
  writes: readonly PlannedRewrite[];
}

export interface RelinkPagesInput {
  /** gives the new reference of a page, or the same one */
  rename: (ref: string) => string;
}

/** One step of the list of every document. */
export type DocumentStep = { root: string; document?: undefined; embeds?: undefined } | { root: string; document: DocumentRow; embeds: Embed[] };

/** The paths of the documents of a root, in alphabetical order (a link that is not a file is left out, and a private file). */
async function documentPaths(files: DesignFiles, root: string) {
  const paths = (await filesUnder(files, root)).filter((path) => path.endsWith('.md') && !isPrivatePath(path));
  return (await filesAmong(files, paths)).sort((a, b) => a.localeCompare(b));
}

/**
 * The text `change` gives of the document at `path` when it is another one, else null; nothing is written. A document that is
 * not UTF-8 is refused only if `change` would alter it: one that is left as it is does not stop the operation.
 */
async function rewritten(files: DesignFiles, path: string, change: (text: string) => string): Promise<string | null> {
  let text: string;
  try {
    text = await readExistingToEdit(files, path);
  } catch (error) {
    if (!isNotUtf8(error)) throw error;
    const damaged = await readExisting(files, path);
    if (change(damaged) !== damaged) throw error;
    return null;
  }
  const next = change(text);
  return next === text ? null : next;
}

/** The rewrite of the document at `from`, made at `to` once moved, or null when `change` leaves it as it is. */
async function planRewrite(files: DesignFiles, from: string, to: string, change: (text: string) => string): Promise<PlannedRewrite | null> {
  return (await rewritten(files, from, change)) === null ? null : { path: to, change };
}

/** The rewrites that make the links of every document again, `rename(kind, id)` giving the new id of a target that moved (or null). */
async function planRelinkAll(files: DesignFiles, rename: Rename) {
  const writes: PlannedRewrite[] = [];
  for (const root of core.ROOTS) {
    for (const path of await documentPaths(files, root)) {
      const write = await planRewrite(files, path, path, (text) => core.relink(text, path, rename));
      if (write) writes.push(write);
    }
  }
  return writes;
}

/**
 * Reads each planned document again and writes what changes. One that is no longer a file is left out (a relative link may break
 * when it is moved); one that is not UTF-8 any more is left as it is, the others are written, then it is refused.
 */
async function writeAll(files: DesignFiles, writes: readonly PlannedRewrite[]) {
  const refused: unknown[] = [];
  for (const { path, change } of writes) {
    if ((await files.kind(path)) !== 'file') continue;
    try {
      const next = await rewritten(files, path, change);
      if (next !== null) await files.write(path, next);
    } catch (error) {
      if (!isNotUtf8(error)) throw error;
      refused.push(error);
    }
  }
  if (refused.length) throw refused[0];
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
    // the editor was given a damaged text when the file it saves over is not UTF-8, or was not when it was opened
    checkNotDamaged(clean, body, await this.files.readToEdit(clean));
    await this.files.makeFolder(parentOf(clean));
    await fillFolder(this.files, parentOf(clean));
    await this.files.write(clean, body);
    return { path: clean };
  }
}

/** Documents that move: their own links to their canvases start from their new folder. Planned before the move, written after. */
export class FixEmbedPathsUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /** Reads each document where it is, and gives the rewrites to make at its new path. */
  async plan({ moves }: FixEmbedPathsInput): Promise<PlannedRewrite[]> {
    const writes: PlannedRewrite[] = [];
    for (const { from, to } of moves) {
      const target = core.checkPath(to);
      const write = await planRewrite(this.files, core.checkPath(from), target, (text) => core.relink(text, target));
      if (write) writes.push(write);
    }
    return writes;
  }

  execute({ writes }: PlannedWrites): Promise<void> {
    return writeAll(this.files, writes);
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
    const writes = await this.fixEmbedPaths.plan({ moves: [{ from: source, to: target }] });
    await this.files.makeFolder(parentOf(target));
    await fillFolder(this.files, parentOf(target));
    await this.files.move(source, target);
    await this.fixEmbedPaths.execute({ writes });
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

  plan({ kind, moves }: RelinkEmbedsInput): Promise<PlannedRewrite[]> {
    const targets = new Map(moves.map(({ from, to }) => [from, to]));
    return planRelinkAll(this.files, (embedKind, id) => (embedKind === kind ? (targets.get(id) ?? null) : null));
  }

  execute({ writes }: PlannedWrites): Promise<void> {
    return writeAll(this.files, writes);
  }
}

/** A page moved into another space, or its space renamed: `rename(ref)` gives its new reference (or the same one). */
export class RelinkPagesUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  plan({ rename }: RelinkPagesInput): Promise<PlannedRewrite[]> {
    return planRelinkAll(this.files, (kind, id) => (kind === 'page' && rename(id) !== id ? rename(id) : null));
  }

  execute({ writes }: PlannedWrites): Promise<void> {
    return writeAll(this.files, writes);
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
