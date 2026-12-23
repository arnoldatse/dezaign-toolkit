// The in-memory fake of the ProjectFiles port (toolkit/tools/app/ports.mts) and of TempFolders, for the tests of the app layer.
// It gives no more than the port promises: a write into a folder that is missing rejects, a folder made over a file is ENOTDIR, a move
// needs its source, the folder of its target and no target, a file is not removed as a folder nor a folder as a file, a list has no
// order (insertion order here, never sorted), a path the port does not allow (helpers/confined.mjs) is refused, and a temporary folder
// that was removed (MemoryTempFolders) refuses every later call. Files are kept as bytes: the text methods decode and encode UTF-8 and
// keep a byte order mark. Records the paths given to `read`/`readToEdit`/`readBytes` (`reads`) and to `write`/`writeBytes` (`writes`), in call order,
// so that a test can prove what a use case read or wrote, and in which order (CR-17).
import { fileNotUtf8Error } from '../../../dist/toolkit/tools/core/errors.mjs';
import { confined, inGit, pathNotAllowed } from './confined.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const toBytes = (content) => (typeof content === 'string' ? encoder.encode(content) : Uint8Array.from(content));
const isUtf8 = (bytes) => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
};

/** The fake folder tree: `files` is { 'a/b.txt': 'text' | Uint8Array }, the folders above the files exist; `root` is what `locate('')` gives. */
export class MemoryProjectFiles {
  /** `followLinks`: the user's own repository (init, adopt, skills), where git's folder is reached like any other */
  constructor(files = {}, root = 'R:/root', { followLinks = false } = {}) {
    this.root = root;
    this.followLinks = followLinks;
    /** @type {Map<string, Uint8Array>} */
    this.files = new Map();
    this.folders = new Set(['']);
    /** @type {string[]} the paths given to `read`, `readToEdit` and `readBytes`, in call order */
    this.reads = [];
    /** @type {string[]} the paths given to `write` and `writeBytes`, in call order (refused writes included) */
    this.writes = [];
    for (const [path, content] of Object.entries(files)) {
      this.#makeParents(path);
      this.files.set(path, toBytes(content));
    }
  }

  #makeParents(path) {
    const parts = path.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i += 1) this.folders.add(parts.slice(0, i).join('/'));
  }

  // the folder was removed (a temporary folder): nothing can be done in it any more
  gone = false;

  // git's own folder: nothing there to read, refused to write (a removal or a rename: its folder only)
  #hidden = (path) => !this.followLinks && inGit(path);

  #refuse(path, checked = path) {
    if (this.#hidden(checked)) throw pathNotAllowed(path);
  }

  #use(path) {
    confined(path);
    if (this.gone) throw new Error(`ENOENT: no such file or directory, '${path}' (the folder was removed)`);
  }

  #parent = (path) => path.split('/').slice(0, -1).join('/');

  /** The text of a file, for the assertions of a test (undefined when there is none). */
  text(path) {
    const bytes = this.files.get(path);
    return bytes && decoder.decode(bytes);
  }

  /** Every file path, sorted, for the assertions of a test. */
  paths() {
    return [...this.files.keys()].sort();
  }

  async read(path) {
    this.#use(path);
    this.reads.push(path);
    if (this.#hidden(path)) return null;
    return this.text(path) ?? null;
  }

  async readToEdit(path) {
    const text = await this.read(path);
    const bytes = this.#hidden(path) ? undefined : this.files.get(path);
    if (bytes && (!isUtf8(bytes) || text.includes('\0'))) throw fileNotUtf8Error(path);
    return text;
  }

  async readBytes(path) {
    this.#use(path);
    this.reads.push(path);
    const bytes = this.#hidden(path) ? undefined : this.files.get(path);
    return bytes ? bytes.slice() : null;
  }

  async write(path, text) {
    return this.#put(path, encoder.encode(text));
  }

  async writeBytes(path, bytes) {
    return this.#put(path, Uint8Array.from(bytes));
  }

  #put(path, bytes) {
    this.#use(path);
    this.writes.push(path);
    this.#refuse(path);
    if (!this.folders.has(this.#parent(path))) throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    if (this.folders.has(path)) throw new Error(`EISDIR: illegal operation on a directory, open '${path}'`);
    this.files.set(path, bytes);
  }

  async makeFolder(path) {
    this.#use(path);
    this.#refuse(path);
    if (this.files.has(path)) throw new Error(`EEXIST: file already exists, mkdir '${path}'`);
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i += 1) if (this.files.has(parts.slice(0, i).join('/'))) throw new Error(`ENOTDIR: not a directory, mkdir '${path}'`);
    this.#makeParents(`${path}/x`);
    this.folders.add(path);
  }

  async list(path) {
    this.#use(path);
    if (this.files.has(path) || this.#hidden(path)) return [];
    const prefix = path ? `${path}/` : '';
    const names = new Map();
    for (const file of this.files.keys()) if (file.startsWith(prefix) && file.length > prefix.length) names.set(file.slice(prefix.length).split('/')[0], file.slice(prefix.length).includes('/'));
    for (const folder of this.folders) if (folder.startsWith(prefix) && folder.length > prefix.length) names.set(folder.slice(prefix.length).split('/')[0], true);
    return [...names].map(([name, folder]) => ({ name, folder }));
  }

  async kind(path) {
    this.#use(path);
    if (this.#hidden(path)) return null;
    if (this.files.has(path)) return 'file';
    return this.folders.has(path) ? 'folder' : null;
  }

  async removeFile(path) {
    this.#use(path);
    this.#refuse(path, this.#parent(path));
    if (this.folders.has(path)) throw new Error(`EISDIR: illegal operation on a directory, rm '${path}'`);
    this.files.delete(path);
  }

  async removeFolder(path) {
    this.#use(path);
    this.#refuse(path, this.#parent(path));
    if (this.files.has(path)) throw new Error(`ENOTDIR: not a directory, rm '${path}'`);
    for (const file of [...this.files.keys()]) if (file.startsWith(`${path}/`)) this.files.delete(file);
    for (const folder of [...this.folders]) if (folder === path || folder.startsWith(`${path}/`)) this.folders.delete(folder);
  }

  async move(from, to) {
    this.#use(from);
    this.#use(to);
    this.#refuse(from, this.#parent(from));
    this.#refuse(to, this.#parent(to));
    if (!this.files.has(from) && !this.folders.has(from)) throw new Error(`ENOENT: no such file or directory, rename '${from}' -> '${to}'`);
    if (!this.folders.has(this.#parent(to))) throw new Error(`ENOENT: no such file or directory, rename '${from}' -> '${to}'`);
    if (this.files.has(to) || this.folders.has(to)) throw new Error(`EEXIST: file already exists, rename '${from}' -> '${to}'`);
    for (const [file, bytes] of [...this.files]) {
      if (file === from || file.startsWith(`${from}/`)) {
        this.files.delete(file);
        this.files.set(`${to}${file.slice(from.length)}`, bytes);
      }
    }
    for (const folder of [...this.folders]) {
      if (folder === from || folder.startsWith(`${from}/`)) {
        this.folders.delete(folder);
        this.folders.add(`${to}${folder.slice(from.length)}`);
      }
    }
  }

  locate(path) {
    confined(path);
    return path ? `${this.root}/${path}` : this.root;
  }
}

/** The fake of the TempFolders port: each `make` gives an empty MemoryProjectFiles rooted at its own fake path; `removed` tells which went. */
export class MemoryTempFolders {
  constructor() {
    /** @type {{ prefix: string, files: MemoryProjectFiles, removed: boolean }[]} */
    this.made = [];
  }

  async make(prefix) {
    const folder = { prefix, files: new MemoryProjectFiles({}, `T:/tmp/${prefix}${this.made.length + 1}`), removed: false };
    this.made.push(folder);
    return {
      files: folder.files,
      remove: async () => {
        folder.removed = true;
        folder.files.files.clear();
        folder.files.folders.clear();
        folder.files.gone = true;
      },
    };
  }
}
