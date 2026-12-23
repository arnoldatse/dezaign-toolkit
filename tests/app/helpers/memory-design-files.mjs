// The in-memory fake of the DesignFiles port (toolkit/tools/app/ports.mts) and a fixed clock, for the tests of the app layer.
// It gives no more than the port promises: a write into a folder that is missing rejects, a move needs its source and the folder of its
// target, a file is not removed as a folder nor a folder as a file, a list has no order (insertion order here, never sorted).
// A path is relative to the design folder, with `/` and no leading slash; the root is ''. Every method refuses a path the port
// does not allow (helpers/confined.mjs): a leading slash, an empty segment, `.`, `..` or a backslash.
// It records the paths given to `read` (`reads`) and to `write` (`writes`), in call order, so that a test can prove what a use
// case read or wrote, and in which order (CR-17).
import { fileNotUtf8Error } from '../../../dist/toolkit/tools/core/errors.mjs';
import { confined, inGit, pathNotAllowed } from './confined.mjs';

// a file given as bytes (one that is not UTF-8) is read as Node reads it, the byte order mark kept
const textOf = (content) => (content instanceof Uint8Array ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(content) : content);
const isUtf8 = (bytes) => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
};

/** The fake design folder: `files` is { 'design.json': '...' | Uint8Array }, the folders above the files exist. */
export class MemoryDesignFiles {
  constructor(files = {}) {
    this.files = new Map();
    this.folders = new Set(['']);
    /** @type {string[]} the paths given to `read` and `readToEdit`, in call order */
    this.reads = [];
    /** @type {string[]} the paths given to `write`, in call order (refused writes included) */
    this.writes = [];
    for (const [path, text] of Object.entries(files)) {
      this.#makeParents(path);
      this.files.set(path, text);
    }
  }

  #makeParents(path) {
    const parts = path.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i += 1) this.folders.add(parts.slice(0, i).join('/'));
  }

  #parent = (path) => path.split('/').slice(0, -1).join('/');

  // git's own folder: nothing there to read, refused to write (a removal or a rename: its folder only)
  #hidden = (path) => inGit(path);

  #refuse(path, checked = path) {
    if (this.#hidden(checked)) throw pathNotAllowed(path);
  }

  #contentAt(path) {
    confined(path);
    this.reads.push(path);
    return this.#hidden(path) ? null : (this.files.get(path) ?? null);
  }

  async read(path) {
    return textOf(this.#contentAt(path));
  }

  async readToEdit(path) {
    const content = this.#contentAt(path);
    const text = textOf(content);
    if ((content instanceof Uint8Array && !isUtf8(content)) || text?.includes('\0')) throw fileNotUtf8Error(path);
    return text;
  }

  async write(path, text) {
    confined(path);
    this.writes.push(path);
    this.#refuse(path);
    if (!this.folders.has(this.#parent(path))) throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    if (this.folders.has(path)) throw new Error(`EISDIR: illegal operation on a directory, open '${path}'`);
    this.files.set(path, text);
  }

  async makeFolder(path) {
    confined(path);
    this.#refuse(path);
    if (this.files.has(path)) throw new Error(`EEXIST: file already exists, mkdir '${path}'`);
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i += 1) if (this.files.has(parts.slice(0, i).join('/'))) throw new Error(`ENOTDIR: not a directory, mkdir '${path}'`);
    this.#makeParents(`${path}/x`);
    this.folders.add(path);
  }

  async list(path) {
    confined(path);
    if (this.files.has(path) || this.#hidden(path)) return [];
    const prefix = path ? `${path}/` : '';
    const names = new Map();
    for (const file of this.files.keys()) if (file.startsWith(prefix) && file.length > prefix.length) names.set(file.slice(prefix.length).split('/')[0], file.slice(prefix.length).includes('/'));
    for (const folder of this.folders) if (folder.startsWith(prefix) && folder.length > prefix.length) names.set(folder.slice(prefix.length).split('/')[0], true);
    return [...names].map(([name, folder]) => ({ name, folder }));
  }

  async kind(path) {
    confined(path);
    if (this.#hidden(path)) return null;
    if (this.files.has(path)) return 'file';
    return this.folders.has(path) ? 'folder' : null;
  }

  async removeFile(path) {
    confined(path);
    this.#refuse(path, this.#parent(path));
    if (this.folders.has(path)) throw new Error(`EISDIR: illegal operation on a directory, rm '${path}'`);
    this.files.delete(path);
  }

  async removeFolder(path) {
    confined(path);
    this.#refuse(path, this.#parent(path));
    for (const file of [...this.files.keys()]) if (file === path || file.startsWith(`${path}/`)) this.files.delete(file);
    for (const folder of [...this.folders]) if (folder === path || folder.startsWith(`${path}/`)) this.folders.delete(folder);
  }

  async move(from, to) {
    confined(from);
    confined(to);
    this.#refuse(from, this.#parent(from));
    this.#refuse(to, this.#parent(to));
    if (!this.files.has(from) && !this.folders.has(from)) throw new Error(`ENOENT: no such file or directory, rename '${from}' -> '${to}'`);
    if (!this.folders.has(this.#parent(to))) throw new Error(`ENOENT: no such file or directory, rename '${from}' -> '${to}'`);
    for (const [file, text] of [...this.files]) {
      if (file === from || file.startsWith(`${from}/`)) {
        this.files.delete(file);
        this.files.set(`${to}${file.slice(from.length)}`, text);
      }
    }
    for (const folder of [...this.folders]) {
      if (folder === from || folder.startsWith(`${from}/`)) {
        this.folders.delete(folder);
        this.folders.add(`${to}${folder.slice(from.length)}`);
      }
    }
  }
}

/** The fake of the ToolkitFiles port: the same in-memory folder (so the same confinement), read through the read-only part of the port only. */
export class MemoryToolkitFiles {
  constructor(files = {}) {
    const memory = new MemoryDesignFiles(files);
    this.read = (path) => memory.read(path);
    this.list = (path) => memory.list(path);
    this.kind = (path) => memory.kind(path);
  }
}

/** A clock that tells the same day and the same instant every time. */
export class FixedClock {
  // a day far from the real one, so that a use case that reads the real clock is caught
  constructor(today = '2031-03-04', now = Date.UTC(2031, 2, 4)) {
    this.todayText = today;
    this.nowMs = now;
  }

  today() {
    return this.todayText;
  }

  now() {
    return this.nowMs;
  }
}
