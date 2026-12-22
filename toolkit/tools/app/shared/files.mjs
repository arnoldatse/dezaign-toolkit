// What the use cases of every feature share about the files of the design (the DesignFiles port, paths relative to the design
// folder, with `/`; behavior of the stores of 0.1.x): the paths, the read of a file that must be there, the walk of a folder,
// design.json, the JSON written with the line endings of the file it replaces. A feature imports these, never another feature.
import { DesignError, fileMissingError } from '../../core/errors.mjs';
import { newlineOf } from '../../core/tree.mjs';
import { LAYOUT, joinPath } from '../../core/layout.mjs';
import { byName, byPath } from './names.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
/** @typedef {import('../ports.mjs').ProjectFiles} ProjectFiles */
/** @typedef {{ path: string, name: string, parent: string, folder: boolean }} Entry an entry of a walk: its path and its parent's, relative to the folder walked */

const DESIGN = LAYOUT.designFile;

/** The folder a path is in ('' for a path at the root of the design). */
export const parentOf = (path) => path.split('/').slice(0, -1).join('/');

/** A path inside a folder ('' is the root of the design). */
export const pathIn = (folder, name) => (folder ? `${folder}/${name}` : name);

/** Whether something (a file or a folder) is at the path. @param {Pick<DesignFiles, 'kind'>} files */
export const exists = async (files, path) => (await files.kind(path)) !== null;

/** The text of a file that must be there, or the file-missing error (0.1.x let the file system error escape). */
export async function readExisting(files, path) {
  const text = await files.read(path);
  if (text === null) throw fileMissingError(path);
  return text;
}

/**
 * The bytes of a file that must be there, or the file-missing error: a use case never hands a null to `writeBytes`.
 * @param {Pick<ProjectFiles, 'readBytes' | 'locate'>} files the error says where the file is (`params.file`, absolute)
 * @returns {Promise<Uint8Array>}
 */
export async function readExistingBytes(files, path) {
  const bytes = await files.readBytes(path);
  if (bytes === null) throw fileMissingError(path, { file: files.locate(path) });
  return bytes;
}

/**
 * The `.catch` of a list that leaves out the files it cannot read (0.1.x: a wireframe or a diagram that cannot be read is not
 * listed): null for the errors of the data (a missing file, a text that is not JSON, the plain Error of a lib/core `normalize`,
 * a DesignError of a rule); any other error (a TypeError, a defect) is thrown again (CR-06).
 * @param {unknown} error
 * @returns {null}
 */
export function unreadable(error) {
  if (error instanceof SyntaxError || error instanceof DesignError || (error instanceof Error && error.constructor === Error)) return null;
  throw error;
}

/** design.json, parsed (file-missing when there is none; its SyntaxError when it is not JSON, as in 0.1.x). */
export const readDesign = async (files) => JSON.parse(await readExisting(files, DESIGN));

/** A value as the design keeps its JSON files: 2 spaces, a final newline, with the line ending given (LF by default). */
export const jsonText = (value, newline = '\n') => `${JSON.stringify(value, null, 2).replace(/\n/g, newline)}${newline}`;

/** Writes a JSON file, keeping the CRLF line endings of the file it replaces (LF for a new one). */
export async function writeJson(files, path, value) {
  await files.write(path, jsonText(value, newlineOf((await files.read(path)) ?? '')));
}

/** Every file below a folder (at any depth), as paths relative to the design, in the order of the listings; [] when the folder does not exist. */
export async function filesUnder(files, folder) {
  const out = [];
  for (const entry of await files.list(folder)) {
    const path = pathIn(folder, entry.name);
    if (entry.folder) out.push(...(await filesUnder(files, path)));
    else out.push(path);
  }
  return out;
}

/**
 * Every entry below a folder, at any depth ([] when it does not exist), in the order of Node's recursive `readdir` of
 * `node:fs/promises`, which 0.1.x used: the folder's own entries first, then the contents of its folders, the LAST folder met
 * first (Node keeps the folders in a stack and pops the last one; the synchronous `readdirSync` does the opposite). Each listing
 * is sorted with `byName` (the port gives no order). Paths are relative to the folder walked, with `/`.
 * @param {Pick<ProjectFiles, 'list'>} files
 * @returns {Promise<Entry[]>}
 */
export async function walk(files, folder) {
  const listed = async (parent) => [...(await files.list(joinPath(folder, parent)))].sort(byName);
  /** @type {Entry[]} */
  const out = [];
  const stack = [{ parent: '', entries: await listed('') }];
  while (stack.length) {
    const { parent, entries } = /** @type {{ parent: string, entries: { name: string, folder: boolean }[] }} */ (stack.pop());
    for (const entry of entries) {
      const path = pathIn(parent, entry.name);
      out.push({ path, name: entry.name, parent, folder: entry.folder });
      if (entry.folder) stack.push({ parent: path, entries: await listed(path) });
    }
  }
  return out;
}

/**
 * Every file below a folder, at any depth, as paths relative to the root of `files` (the folder included), in the order of the
 * sorted names with each folder's files together (the depth-first order the delivery of 0.1.x gave, which its baselines keep).
 */
export async function walkFiles(files, folder) {
  return (await walk(files, folder)).filter((entry) => !entry.folder).map((entry) => pathIn(folder, entry.path)).sort(byPath);
}

/** How many files are below a folder, at any depth, but the .gitkeep files. */
export async function countFiles(files, folder) {
  return (await filesUnder(files, folder)).filter((path) => path.split('/').pop() !== '.gitkeep').length;
}

/** Every folder below a folder, as paths relative to it, each one before the folders it holds, in alphabetical order. */
export async function foldersUnder(files, base, prefix = '') {
  const entries = (await files.list(prefix ? pathIn(base, prefix) : base)).filter((entry) => entry.folder).sort(byName);
  const out = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push(path, ...(await foldersUnder(files, base, path)));
  }
  return out;
}
