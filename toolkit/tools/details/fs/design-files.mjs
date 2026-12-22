// The DesignFiles port (app/ports.mjs) on the file system, rooted at one folder: the design folder, or the toolkit's own for its
// read-only files. A path is checked against the port's grammar before anything is done with it (lexical confinement, as in 0.1.x).
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isPortPath } from '../../core/layout.mjs';

// what "there is no such file or folder" looks like: ENOENT, or ENOTDIR when a part of the path is a file
const NOTHING_THERE = new Set(['ENOENT', 'ENOTDIR']);

/** `fallback` when the error says nothing is there, else the error again. */
export const nothingThere = (fallback) => (error) => {
  if (NOTHING_THERE.has(error.code)) return fallback;
  throw error;
};

/** The `.catch` of a read: a folder is not a file, so reading it gives null like a missing file (app/ports.mjs). */
export const noSuchFile = (error) => (error.code === 'EISDIR' ? null : nothingThere(null)(error));

/** @implements {import('../../app/ports.mjs').DesignFiles} */
export class FsDesignFiles {
  /** @param {string} root the absolute folder every path is relative to */
  constructor(root) {
    this.root = root;
  }

  /** The absolute path of a port path, or an error when the grammar refuses it. */
  absolute(path) {
    if (typeof path !== 'string' || !isPortPath(path)) throw new Error(`Path not allowed: ${String(path)}`);
    return join(this.root, path);
  }

  async read(path) {
    return readFile(this.absolute(path), 'utf8').catch(noSuchFile);
  }

  async write(path, text) {
    await writeFile(this.absolute(path), text, 'utf8');
  }

  async makeFolder(path) {
    await mkdir(this.absolute(path), { recursive: true });
  }

  // a link is never a folder here (the entry says what it is itself, not what it points at), so a walk cannot loop on it
  async list(path) {
    const entries = await readdir(this.absolute(path), { withFileTypes: true }).catch(nothingThere([]));
    return entries.map((entry) => ({ name: entry.name, folder: entry.isDirectory() }));
  }

  async kind(path) {
    const info = await stat(this.absolute(path)).catch(nothingThere(null));
    if (!info) return null;
    return info.isDirectory() ? 'folder' : 'file';
  }

  async removeFile(path) {
    // force: a missing file is not an error; a folder is refused (no recursion)
    await rm(this.absolute(path), { force: true }).catch(nothingThere(undefined));
  }

  async removeFolder(path) {
    // a path under a file is nothing there too (ENOTDIR, which `force` does not ignore)
    await rm(this.absolute(path), { recursive: true, force: true }).catch(nothingThere(undefined));
  }

  async move(from, to) {
    await rename(this.absolute(from), this.absolute(to));
  }
}

/** The read-only part of the port (ToolkitFiles) on a folder. */
export function readOnlyFiles(root) {
  const files = new FsDesignFiles(root);
  return { read: (path) => files.read(path), list: (path) => files.list(path), kind: (path) => files.kind(path) };
}
