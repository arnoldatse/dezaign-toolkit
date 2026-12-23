// What the use cases of every feature share about the files of the design (the DesignFiles port, paths relative to the design
// folder, with `/`; behavior of the stores of 0.1.x): the paths, the read of a file that must be there, the walk of a folder,
// design.json, the JSON written with the line endings of the file it replaces. A feature imports these, never another feature.
import { DesignError, fileMissingError } from '../../core/errors.mjs';
import { jsonText, newlineOf, parsedJson } from '../../core/tree.mjs';
import { LAYOUT, UI_LAYOUT, isGitFolder, isReadablePath, joinPath } from '../../core/layout.mjs';
import { byName, byPath } from './names.mjs';
import type { DesignFiles, ListedEntry, ProjectFiles } from '../ports.mjs';
import type { DesignConfig } from '../../../lib/core/design-config.js';

/** An entry of a walk: its path and its parent's, relative to the folder walked. */
export interface Entry extends ListedEntry {
  path: string;
  parent: string;
}

const DESIGN = LAYOUT.designFile;

/** The folder a path is in ('' for a path at the root of the design). */
export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');

/** A path inside a folder ('' is the root of the design). */
export const pathIn = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** Whether something (a file or a folder) is at the path. */
export const exists = async (files: Pick<DesignFiles, 'kind'>, path: string) => (await files.kind(path)) !== null;

/** The paths that can be reached, in the order given: a listed link that is broken or leads outside the design is nothing there. */
export async function reachable(files: Pick<DesignFiles, 'kind'>, paths: readonly string[]) {
  const found = await Promise.all(paths.map(async (path) => ((await exists(files, path)) ? path : null)));
  return found.filter((path) => path !== null);
}

/**
 * The paths that are files, in the order given: what a list of paths to be read keeps. A link is listed as a file and may be a
 * folder or nothing there. A path the file system cannot be asked about (a backslash in a name) is not one, and is not asked.
 */
export async function filesAmong(files: Pick<DesignFiles, 'kind'>, paths: readonly string[]) {
  const asked = paths.filter(isReadablePath);
  const kinds = await Promise.all(asked.map((path) => files.kind(path)));
  return asked.filter((_, index) => kinds[index] === 'file');
}

/** The text of a file that must be there, or the file-missing error (0.1.x let the file system error escape). */
export async function readExisting(files: Pick<DesignFiles, 'read'>, path: string) {
  return present(await files.read(path), path);
}

// the text read, or the file-missing error when there was no file
function present(text: string | null, path: string) {
  if (text === null) throw fileMissingError(path);
  return text;
}

/** `readExisting` for a file whose text is written back or copied into a written file: it must also be UTF-8 (`readToEdit`). */
export async function readExistingToEdit(files: Pick<DesignFiles, 'readToEdit'>, path: string) {
  return present(await files.readToEdit(path), path);
}

/** Whether an error is the refusal of `readToEdit`: the file is not UTF-8. */
export const isNotUtf8 = (error: unknown): error is DesignError => error instanceof DesignError && error.code === 'file-not-utf8';

/** Whether an error is the refusal of `parsedJson`: the file is not JSON. */
export const isNotJson = (error: unknown): error is DesignError => error instanceof DesignError && error.code === 'file-not-json';

/** The names the registry of a space's component scripts may have, in the order they are looked for. */
export const SCRIPT_REGISTRIES = Object.freeze([UI_LAYOUT.componentsIndex, UI_LAYOUT.componentsIndexTyped] as const);

/**
 * The registry of a space's component scripts, read by `read` from its file name: index.js, else index.ts. `name` is the file
 * read, index.js when neither is there (`text` null).
 */
export async function readScriptRegistry(read: (file: string) => Promise<string | null>) {
  const [name, typedName] = SCRIPT_REGISTRIES;
  const text = await read(name);
  const typed = text === null ? await read(typedName) : null;
  return typed === null ? { name, text } : { name: typedName, text: typed };
}

/**
 * The bytes of a file that must be there, or the file-missing error: a use case never hands a null to `writeBytes`.
 * The error says where the file is (`params.file`, absolute).
 */
export async function readExistingBytes(files: Pick<ProjectFiles, 'readBytes' | 'locate'>, path: string): Promise<Uint8Array> {
  const bytes = await files.readBytes(path);
  if (bytes === null) throw fileMissingError(path, { file: files.locate(path) });
  return bytes;
}

/**
 * The `.catch` of a list that leaves out the files it cannot read (0.1.x: a wireframe or a diagram that cannot be read is not
 * listed): null for the errors of the data (a missing file, a text that is not JSON, the plain Error of a lib/core `normalize`,
 * a DesignError of a rule); any other error (a TypeError, a defect) is thrown again (CR-06).
 */
export function unreadable(error: unknown): null {
  if (error instanceof SyntaxError || error instanceof DesignError || (error instanceof Error && error.constructor === Error)) return null;
  throw error;
}

/** design.json, parsed, not checked (file-missing when there is none; file-not-json when it is not JSON). */
export const readDesign = async (files: Pick<DesignFiles, 'read'>): Promise<DesignConfig> => (await readDesignAndText(files)).config;

/** `readDesign` with the text it was parsed from, for what looks at the file as it is written. */
export async function readDesignAndText(files: Pick<DesignFiles, 'read'>): Promise<{ config: DesignConfig; text: string }> {
  const text = await readExisting(files, DESIGN);
  return { config: parsedJson(DESIGN, text), text };
}

/** `readDesign` for a use case that writes design.json back or copies from it: it must also be UTF-8 (`readToEdit`). */
export const readDesignToEdit = async (files: Pick<DesignFiles, 'readToEdit'>): Promise<DesignConfig> => parsedJson(DESIGN, await readExistingToEdit(files, DESIGN));

/** Refuses a file that is there and is not UTF-8 (a missing one passes), before an operation that writes over it or copies it. */
export async function checkUtf8(files: Pick<DesignFiles, 'readToEdit'>, path: string) {
  await files.readToEdit(path);
}

export { jsonText };

/** The names in a folder that pass the test, sorted by code unit ([] when the folder is missing). */
export async function namesIn(files: Pick<DesignFiles, 'list'>, folder: string, test: (name: string) => boolean = () => true) {
  return (await files.list(folder)).map((entry) => entry.name).filter(test).sort();
}

/** Writes a JSON file, keeping the CRLF line endings of the file it replaces (LF for a new one). */
export async function writeJson(files: Pick<DesignFiles, 'readToEdit' | 'write'>, path: string, value: unknown) {
  await files.write(path, jsonText(value, newlineOf((await files.readToEdit(path)) ?? '')));
}

/**
 * Every file below a folder (at any depth), as paths relative to the design, in the order of the listings; [] when the folder does
 * not exist. A folder that cannot be listed (a backslash in its name, git's own folder) stands for its content, so that it is
 * never counted as empty.
 */
export async function filesUnder(files: Pick<DesignFiles, 'list'>, folder: string) {
  const out: string[] = [];
  for (const entry of await files.list(folder)) {
    const path = pathIn(folder, entry.name);
    if (entry.folder && isReadablePath(path) && !isGitFolder(entry.name)) out.push(...(await filesUnder(files, path)));
    else out.push(path);
  }
  return out;
}

/**
 * Every entry below a folder, at any depth ([] when it does not exist), in the order of Node's recursive `readdir` of
 * `node:fs/promises`, which 0.1.x used: the folder's own entries first, then the contents of its folders, the LAST folder met
 * first (Node keeps the folders in a stack and pops the last one; the synchronous `readdirSync` does the opposite). Each listing
 * is sorted with `byName` (the port gives no order). Paths are relative to the folder walked, with `/`.
 */
export async function walk(files: Pick<ProjectFiles, 'list'>, folder: string): Promise<Entry[]> {
  const listed = async (parent: string) => [...(await files.list(joinPath(folder, parent)))].sort(byName);
  const out: Entry[] = [];
  const stack = [{ parent: '', entries: await listed('') }];
  while (stack.length) {
    // `!`: the stack is not empty
    const { parent, entries } = stack.pop()!;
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
export async function walkFiles(files: Pick<ProjectFiles, 'list'>, folder: string) {
  return (await walk(files, folder)).filter((entry) => !entry.folder).map((entry) => pathIn(folder, entry.path)).sort(byPath);
}

/** How many files are below a folder, at any depth, but the .gitkeep files. */
export async function countFiles(files: Pick<DesignFiles, 'list'>, folder: string) {
  return (await filesUnder(files, folder)).filter((path) => path.split('/').pop() !== '.gitkeep').length;
}

/** Every folder below a folder, as paths relative to it, each one before the folders it holds, in alphabetical order. */
export async function foldersUnder(files: Pick<DesignFiles, 'list'>, base: string, prefix = ''): Promise<string[]> {
  const entries = (await files.list(prefix ? pathIn(base, prefix) : base)).filter((entry) => entry.folder).sort(byName);
  const out: string[] = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push(path, ...(await foldersUnder(files, base, path)));
  }
  return out;
}
