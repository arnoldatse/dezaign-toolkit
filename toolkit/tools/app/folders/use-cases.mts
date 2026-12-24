// The use cases of the folders of the design, managed for themselves (created empty, renamed, deleted, items moved into them),
// in every part of the toolkit (behavior of folders-store.mjs of 0.1.x). A folder is a path of kebab-case names:
// client-front-end, mobile/onboarding. The parts and their rules are in core/folders.mts:
//   wireframes, diagrams, documents, architecture-docs   folders of the design (ui/wireframes/, architecture/diagrams/, ...)
//   pages, components   design.json: "folder" of each page or component, "folders" keeps the empty ones (per space)
// Moving a wireframe, a diagram or a document goes through its own use case, given by the constructor: their JSON holds their
// id, their image is made again, the documents that show them follow.
import { FOLDER, areaOf, checkFolder, designText, entriesOf, holderOf, inside, pruneEmptyFolders, targetId, withParents } from '../../core/folders.mjs';
import { moved as movedPath } from '../../core/tree.mjs';
import { countFiles, filesAmong, foldersUnder, filesUnder, parentOf, pathIn, readDesign, readDesignToEdit } from '../shared/files.mjs';
import { keepFolder } from '../shared/folders.mjs';
import { LAYOUT, isReadablePath } from '../../core/layout.mjs';
import { folderExistsError, folderInUseError, folderIntoItselfError, folderItemMissingError, folderMissingError, folderNotAFolderError, folderNotEmptyError, folderUnreadableNameError } from './errors.mjs';

import type { FolderPart } from '../../core/layout.mjs';
import type { DesignConfig } from '../../../lib/core/design-config.js';
import type { DesignFiles, FilesPorts } from '../ports.mjs';
import type { ImageKind } from '../../core/shots.mjs';
// The use cases injected here are typed by their real classes (type-only imports: no feature imports another at runtime).
import type { MoveWireframeUseCase } from '../wireframes/use-cases.mjs';
import type { MoveDiagramUseCase } from '../diagrams/use-cases.mjs';
import type { FixEmbedPathsUseCase, MoveDocumentUseCase, RelinkEmbedsUseCase } from '../documents/use-cases.mjs';

export interface ListFoldersInput {
  area: string;
  space?: string | undefined;
}

export interface FolderInput extends ListFoldersInput {
  path: string;
}

export interface RenameFolderInput extends FolderInput {
  to: string;
}

export interface MoveItemInput extends ListFoldersInput {
  id: string;
  to: string;
}

export interface FolderResult {
  folder: string;
}

export interface MovedItem {
  /** its new id (its path, for a document) */
  id: string;
}

export interface RenameFolderPorts extends FilesPorts {
  moveWireframe: MoveWireframeUseCase;
  moveDiagram: MoveDiagramUseCase;
  fixEmbedPaths: FixEmbedPathsUseCase;
  relinkEmbeds: RelinkEmbedsUseCase;
}

export interface MoveItemPorts extends FilesPorts {
  moveWireframe: MoveWireframeUseCase;
  moveDiagram: MoveDiagramUseCase;
  moveDocument: MoveDocumentUseCase;
}

const DESIGN = LAYOUT.designFile;

function writeDesign(files: DesignFiles, design: DesignConfig) {
  pruneEmptyFolders(design);
  return files.write(DESIGN, designText(design));
}

/**
 * The folders of a part (of a space, for the pages and the components), with their parents, in alphabetical order. A use case that
 * writes design.json after it gives the strict read as `load`: it then refuses the file before it parses it.
 */
async function listFolders(files: DesignFiles, name: string, space: string, load: (files: DesignFiles) => Promise<DesignConfig> = readDesign): Promise<string[]> {
  const area = areaOf(name);
  if (area.design) {
    const design = await load(files);
    return withParents([...(holderOf(design, space).folders?.[area.design] ?? []), ...entriesOf(design, area.design, space).map((item) => item.folder ?? '')]);
  }
  return (await foldersUnder(files, area.dir)).filter((path) => FOLDER.test(path));
}

export class ListFoldersUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /** Gives the folders: ['client-front-end', 'mobile', 'mobile/onboarding']. */
  execute({ area, space = '' }: ListFoldersInput): Promise<string[]> {
    return listFolders(this.files, area, space);
  }
}

export class CreateFolderUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ area: name, path, space = '' }: FolderInput): Promise<FolderResult> {
    const area = areaOf(name);
    const folder = checkFolder(path);
    if ((await listFolders(this.files, name, space, readDesignToEdit)).includes(folder)) throw folderExistsError(folder);
    if (area.design) {
      const design = await readDesignToEdit(this.files);
      const holder = holderOf(design, space);
      holder.folders = { ...holder.folders, [area.design]: [...new Set([...(holder.folders?.[area.design] ?? []), folder])].sort() };
      await writeDesign(this.files, design);
    } else {
      await this.files.makeFolder(`${area.dir}/${folder}`);
      await keepFolder(this.files, `${area.dir}/${folder}`);
    }
    return { folder };
  }
}

/** Renames a folder and moves everything inside (refuses to overwrite). */
export class RenameFolderUseCase {
  readonly files: DesignFiles;
  readonly moveWireframe: MoveWireframeUseCase;
  readonly moveDiagram: MoveDiagramUseCase;
  readonly fixEmbedPaths: FixEmbedPathsUseCase;
  readonly relinkEmbeds: RelinkEmbedsUseCase;

  constructor({ files, moveWireframe, moveDiagram, fixEmbedPaths, relinkEmbeds }: RenameFolderPorts) {
    this.files = files;
    this.moveWireframe = moveWireframe;
    this.moveDiagram = moveDiagram;
    this.fixEmbedPaths = fixEmbedPaths;
    this.relinkEmbeds = relinkEmbeds;
  }

  async execute({ area: name, path, to, space = '' }: RenameFolderInput): Promise<FolderResult> {
    const area = areaOf(name);
    const [source, target] = [checkFolder(path), checkFolder(to)];
    if (source === target) return { folder: target };
    if (inside(target, source)) throw folderIntoItselfError(source, target);
    const folders = await listFolders(this.files, name, space, readDesignToEdit);
    if (!folders.includes(source)) throw folderMissingError(source);
    if (folders.includes(target)) throw folderExistsError(target);
    const moved = (item: string) => movedPath(item, source, target);
    if (area.design) {
      const design = await readDesignToEdit(this.files);
      const holder = holderOf(design, space);
      for (const item of entriesOf(design, area.design, space)) if (item.folder && inside(item.folder, source)) item.folder = moved(item.folder);
      holder.folders = { ...holder.folders, [area.design]: [...new Set((holder.folders?.[area.design] ?? []).map(moved))].sort() };
      await writeDesign(this.files, design);
      return { folder: target };
    }
    const base = area.dir;
    if (name === 'wireframes' || name === 'diagrams') await this.#moveCanvases(name, base, folders, source, moved);
    else await this.#moveDocuments(base, source, target);
    await keepFolder(this.files, parentOf(`${base}/${source}`), base);
    return { folder: target };
  }

  // The files below a folder with the extension. A listing gives a link as a file: one that is broken or leads to a folder is
  // left out, as 0.1.x left it; one that leads to a file is handled.
  async #filesOfKind(folder: string, extension: string) {
    const paths = (await filesUnder(this.files, folder)).filter((path) => path.endsWith(extension));
    return filesAmong(this.files, paths);
  }

  // CR-61: the source folder is removed once its canvases are moved, so a file that would be left out stops the rename before
  // the first move
  async #refuseUnreadableNames(folder: string) {
    const path = (await filesUnder(this.files, folder)).find((file) => !isReadablePath(file));
    if (path !== undefined) throw folderUnreadableNameError(path);
  }

  // their JSON holds their id, and their image is made again: each one moves through its use case
  async #moveCanvases(name: ImageKind, base: string, folders: string[], source: string, moved: (item: string) => string) {
    await this.#refuseUnreadableNames(`${base}/${source}`);
    const moveOne = name === 'wireframes' ? this.moveWireframe : this.moveDiagram;
    const moves = (await this.#filesOfKind(`${base}/${source}`, '.json')).map((file) => {
      const id = file.slice(base.length + 1, -5);
      return { from: id, to: moved(id) };
    });
    // every canvas and every document is checked before the first move
    for (const move of moves) await moveOne.check(move);
    await this.relinkEmbeds.plan({ kind: name === 'wireframes' ? 'wireframe' : 'diagram', moves });
    for (const move of moves) await moveOne.execute(move);
    for (const folder of folders.filter((item) => inside(item, source))) {
      await this.files.makeFolder(`${base}/${moved(folder)}`);
      await keepFolder(this.files, `${base}/${moved(folder)}`);
    }
    await this.files.removeFolder(`${base}/${source}`);
  }

  // the documents of the folder may be deeper or higher now: their links to their canvases follow
  async #moveDocuments(base: string, source: string, target: string) {
    const [from, to] = [`${base}/${source}`, `${base}/${target}`];
    const moves = (await this.#filesOfKind(from, '.md')).map((file) => ({ from: file, to: `${to}${file.slice(from.length)}` }));
    const writes = await this.fixEmbedPaths.plan({ moves });
    await this.files.makeFolder(parentOf(to));
    await this.files.move(from, to);
    await this.fixEmbedPaths.execute({ writes });
  }
}

/** Deletes an empty folder only (its empty sub-folders go with it). */
export class DeleteFolderUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ area: name, path, space = '' }: FolderInput): Promise<FolderResult> {
    const area = areaOf(name);
    const folder = checkFolder(path);
    if (area.design) {
      const design = await readDesignToEdit(this.files);
      const holder = holderOf(design, space);
      const used = entriesOf(design, area.design, space).filter((item) => item.folder && inside(item.folder, folder)).map((item) => item.id);
      if (used.length) throw folderInUseError(folder, used);
      holder.folders = { ...holder.folders, [area.design]: (holder.folders?.[area.design] ?? []).filter((item) => !inside(item, folder)) };
      await writeDesign(this.files, design);
      return { folder };
    }
    const dir = `${area.dir}/${folder}`;
    const kind = await this.files.kind(dir);
    if (!kind) throw folderMissingError(folder);
    if (kind === 'file') throw folderNotAFolderError(dir);
    const count = await countFiles(this.files, dir);
    if (count) throw folderNotEmptyError(folder, count);
    await this.files.removeFolder(dir);
    await keepFolder(this.files, parentOf(dir), area.dir);
    return { folder };
  }
}

/** Moves a page, a component, a wireframe, a diagram or a document into a folder ('' is the root). */
export class MoveItemUseCase {
  readonly files: DesignFiles;
  readonly moveWireframe: MoveWireframeUseCase;
  readonly moveDiagram: MoveDiagramUseCase;
  readonly moveDocument: MoveDocumentUseCase;

  constructor({ files, moveWireframe, moveDiagram, moveDocument }: MoveItemPorts) {
    this.files = files;
    this.moveWireframe = moveWireframe;
    this.moveDiagram = moveDiagram;
    this.moveDocument = moveDocument;
  }

  async execute({ area: name, id, to, space = '' }: MoveItemInput): Promise<MovedItem> {
    const area = areaOf(name);
    const folder = checkFolder(to, { root: true });
    if (area.design) return this.#moveEntry(area.design, id, folder, space);
    if (name === 'wireframes' || name === 'diagrams') {
      const target = targetId(id, folder);
      if (target === id) return { id };
      await (name === 'wireframes' ? this.moveWireframe : this.moveDiagram).execute({ from: id, to: target });
      return { id: target };
    }
    const target = pathIn(area.dir, targetId(id, folder));
    if (target === id) return { id };
    await this.moveDocument.execute({ from: id, to: target });
    return { id: target };
  }

  async #moveEntry(kind: FolderPart, id: string, folder: string, space: string) {
    const design = await readDesignToEdit(this.files);
    const holder = holderOf(design, space);
    const item = entriesOf(design, kind, space).find((entry) => entry.id === id);
    if (!item) throw folderItemMissingError(kind.slice(0, -1), id);
    if (folder) item.folder = folder;
    else delete item.folder;
    if (folder && !(holder.folders?.[kind] ?? []).includes(folder)) holder.folders = { ...holder.folders, [kind]: [...(holder.folders?.[kind] ?? []), folder].sort() };
    await writeDesign(this.files, design);
    return { id };
  }
}
