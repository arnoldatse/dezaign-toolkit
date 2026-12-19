// The in-memory fake of the DesignFiles port (toolkit/tools/app/ports.mjs) and a fixed clock, for the tests of the app layer.
// It behaves as the file-system adapter does: a write into a folder that is missing rejects, a move needs the folder of its target.
// A path is relative to the design folder, with `/` and no leading slash; the root is ''.

/** The fake design folder: `files` is { 'design.json': '...' }, the folders above the files exist. */
export class MemoryDesignFiles {
  constructor(files = {}) {
    this.files = new Map();
    this.folders = new Set(['']);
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

  async read(path) {
    return this.files.get(path) ?? null;
  }

  async write(path, text) {
    if (!this.folders.has(this.#parent(path))) throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    if (this.folders.has(path)) throw new Error(`EISDIR: illegal operation on a directory, open '${path}'`);
    this.files.set(path, text);
  }

  async makeFolder(path) {
    this.#makeParents(`${path}/x`);
    this.folders.add(path);
  }

  async list(path) {
    const prefix = path ? `${path}/` : '';
    const names = new Map();
    for (const file of this.files.keys()) if (file.startsWith(prefix) && file.length > prefix.length) names.set(file.slice(prefix.length).split('/')[0], file.slice(prefix.length).includes('/'));
    for (const folder of this.folders) if (folder.startsWith(prefix) && folder.length > prefix.length) names.set(folder.slice(prefix.length).split('/')[0], true);
    return [...names].map(([name, folder]) => ({ name, folder })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async kind(path) {
    if (this.files.has(path)) return 'file';
    return this.folders.has(path) ? 'folder' : null;
  }

  async remove(path) {
    for (const file of [...this.files.keys()]) if (file === path || file.startsWith(`${path}/`)) this.files.delete(file);
    for (const folder of [...this.folders]) if (folder === path || folder.startsWith(`${path}/`)) this.folders.delete(folder);
  }

  async move(from, to) {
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

/** The fake of the ToolkitFiles port: the same in-memory folder, read through the read-only part of the port only. */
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
  constructor(today = '2026-12-18', now = Date.UTC(2026, 11, 18)) {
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
