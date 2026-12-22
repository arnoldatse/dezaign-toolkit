// The use cases of the folders of the design, managed for themselves (created empty, renamed, deleted, items moved into them),
// in every part of the toolkit (behavior of folders-store.mjs of 0.1.x). A folder is a path of kebab-case names:
// client-front-end, mobile/onboarding. The parts and their rules are in core/folders.mjs:
//   wireframes, diagrams, documents, architecture-docs   folders of the design (ui/wireframes/, architecture/diagrams/, ...)
//   pages, components   design.json: "folder" of each page or component, "folders" keeps the empty ones (per space)
// Moving a wireframe, a diagram or a document goes through its own use case, given by the constructor: their JSON holds their
// id, their image is made again, the documents that show them follow.
import { FOLDER, areaOf, checkFolder, designText, entriesOf, holderOf, inside, pruneEmptyFolders, targetId, withParents } from '../../core/folders.mjs';
import { moved as movedPath } from '../../core/tree.mjs';
import { countFiles, foldersUnder, filesUnder, parentOf, pathIn, readDesign } from '../shared/files.mjs';
import { keepFolder } from '../shared/folders.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { folderExistsError, folderInUseError, folderIntoItselfError, folderItemMissingError, folderMissingError, folderNotAFolderError, folderNotEmptyError } from './errors.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
// The use cases injected here are typed by their real classes (type-only imports: no feature imports another at runtime).
/** @typedef {import('../wireframes/use-cases.mjs').MoveWireframeUseCase} MoveWireframeUseCase */
/** @typedef {import('../diagrams/use-cases.mjs').MoveDiagramUseCase} MoveDiagramUseCase */
/** @typedef {import('../documents/use-cases.mjs').MoveDocumentUseCase} MoveDocumentUseCase */
/** @typedef {import('../documents/use-cases.mjs').FixEmbedPathsUseCase} FixEmbedPathsUseCase */

const DESIGN = LAYOUT.designFile;

function writeDesign(files, design) {
  pruneEmptyFolders(design);
  return files.write(DESIGN, designText(design));
}

/** The folders of a part (of a space, for the pages and the components), with their parents, in alphabetical order. */
async function listFolders(files, name, space) {
  const area = areaOf(name);
  if (area.design) {
    const design = await readDesign(files);
    return withParents([...(holderOf(design, space).folders?.[area.design] ?? []), ...entriesOf(design, area.design, space).map((item) => item.folder ?? '')]);
  }
  return (await foldersUnder(files, area.dir)).filter((path) => FOLDER.test(path));
}

export class ListFoldersUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ area: string, space?: string }} input @returns {Promise<string[]>} ['client-front-end', 'mobile', 'mobile/onboarding'] */
  execute({ area, space = '' }) {
    return listFolders(this.files, area, space);
  }
}

export class CreateFolderUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ area: string, path: string, space?: string }} input @returns {Promise<{ folder: string }>} */
  async execute({ area: name, path, space = '' }) {
    const area = areaOf(name);
    const folder = checkFolder(path);
    if ((await listFolders(this.files, name, space)).includes(folder)) throw folderExistsError(folder);
    if (area.design) {
      const design = await readDesign(this.files);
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
  /**
   * @param {{ files: DesignFiles, moveWireframe: MoveWireframeUseCase, moveDiagram: MoveDiagramUseCase, fixEmbedPaths: FixEmbedPathsUseCase }} ports
   */
  constructor({ files, moveWireframe, moveDiagram, fixEmbedPaths }) {
    this.files = files;
    this.moveWireframe = moveWireframe;
    this.moveDiagram = moveDiagram;
    this.fixEmbedPaths = fixEmbedPaths;
  }

  /** @param {{ area: string, path: string, to: string, space?: string }} input @returns {Promise<{ folder: string }>} */
  async execute({ area: name, path, to, space = '' }) {
    const area = areaOf(name);
    const [source, target] = [checkFolder(path), checkFolder(to)];
    if (source === target) return { folder: target };
    if (inside(target, source)) throw folderIntoItselfError(source, target);
    const folders = await listFolders(this.files, name, space);
    if (!folders.includes(source)) throw folderMissingError(source);
    if (folders.includes(target)) throw folderExistsError(target);
    const moved = (item) => movedPath(item, source, target);
    if (area.design) {
      const design = await readDesign(this.files);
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
  async #filesOfKind(folder, extension) {
    const out = [];
    for (const path of await filesUnder(this.files, folder)) {
      if (path.endsWith(extension) && (await this.files.kind(path)) === 'file') out.push(path);
    }
    return out;
  }

  // their JSON holds their id, and their image is made again: each one moves through its use case
  async #moveCanvases(name, base, folders, source, moved) {
    const moveOne = name === 'wireframes' ? this.moveWireframe : this.moveDiagram;
    for (const file of await this.#filesOfKind(`${base}/${source}`, '.json')) {
      const id = file.slice(base.length + 1, -5);
      await moveOne.execute({ from: id, to: moved(id) });
    }
    for (const folder of folders.filter((item) => inside(item, source))) {
      await this.files.makeFolder(`${base}/${moved(folder)}`);
      await keepFolder(this.files, `${base}/${moved(folder)}`);
    }
    await this.files.removeFolder(`${base}/${source}`);
  }

  // the documents of the folder may be deeper or higher now: their links to their canvases follow
  async #moveDocuments(base, source, target) {
    await this.files.makeFolder(parentOf(`${base}/${target}`));
    await this.files.move(`${base}/${source}`, `${base}/${target}`);
    for (const file of await this.#filesOfKind(`${base}/${target}`, '.md')) {
      await this.fixEmbedPaths.execute({ path: file });
    }
  }
}

/** Deletes an empty folder only (its empty sub-folders go with it). */
export class DeleteFolderUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ area: string, path: string, space?: string }} input @returns {Promise<{ folder: string }>} */
  async execute({ area: name, path, space = '' }) {
    const area = areaOf(name);
    const folder = checkFolder(path);
    if (area.design) {
      const design = await readDesign(this.files);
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
  /**
   * @param {{ files: DesignFiles, moveWireframe: MoveWireframeUseCase, moveDiagram: MoveDiagramUseCase, moveDocument: MoveDocumentUseCase }} ports
   */
  constructor({ files, moveWireframe, moveDiagram, moveDocument }) {
    this.files = files;
    this.moveWireframe = moveWireframe;
    this.moveDiagram = moveDiagram;
    this.moveDocument = moveDocument;
  }

  /** @param {{ area: string, id: string, to: string, space?: string }} input @returns {Promise<{ id: string }>} its new id (its path, for a document) */
  async execute({ area: name, id, to, space = '' }) {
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

  async #moveEntry(kind, id, folder, space) {
    const design = await readDesign(this.files);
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
