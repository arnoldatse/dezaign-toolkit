// The DesignFiles port (app/ports.mts) on the file system, rooted at one folder: the design folder, or the toolkit's own for its
// read-only files. A path is checked against the port's grammar before anything is done with it (lexical confinement, as in 0.1.x).
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isPortPath } from '../../core/layout.mjs';
import type { DesignFiles, ListedEntry, PathKind, ToolkitFiles } from '../../app/ports.mjs';

// what "there is no such file or folder" looks like: ENOENT, or ENOTDIR when a part of the path is a file
const NOTHING_THERE = new Set<string | undefined>(['ENOENT', 'ENOTDIR']);

/** `fallback` when the error says nothing is there, else the error again. */
export const nothingThere = <T,>(fallback: T) => (error: NodeJS.ErrnoException): T => {
  if (NOTHING_THERE.has(error.code)) return fallback;
  throw error;
};

/** The `.catch` of a read: a folder is not a file, so reading it gives null like a missing file (app/ports.mts). */
export const noSuchFile = (error: NodeJS.ErrnoException) => (error.code === 'EISDIR' ? null : nothingThere(null)(error));

export class FsDesignFiles implements DesignFiles {
  readonly root: string;

  /** @param root the absolute folder every path is relative to */
  constructor(root: string) {
    this.root = root;
  }

  /** The absolute path of a port path, or an error when the grammar refuses it. */
  absolute(path: string): string {
    if (typeof path !== 'string' || !isPortPath(path)) throw new Error(`Path not allowed: ${String(path)}`);
    return join(this.root, path);
  }

  async read(path: string): Promise<string | null> {
    return readFile(this.absolute(path), 'utf8').catch(noSuchFile);
  }

  async write(path: string, text: string): Promise<void> {
    await writeFile(this.absolute(path), text, 'utf8');
  }

  async makeFolder(path: string): Promise<void> {
    await mkdir(this.absolute(path), { recursive: true });
  }

  // a link is never a folder here (the entry says what it is itself, not what it points at), so a walk cannot loop on it
  async list(path: string): Promise<ListedEntry[]> {
    const entries = await readdir(this.absolute(path), { withFileTypes: true }).catch(nothingThere([]));
    return entries.map((entry) => ({ name: entry.name, folder: entry.isDirectory() }));
  }

  async kind(path: string): Promise<PathKind> {
    const info = await stat(this.absolute(path)).catch(nothingThere(null));
    if (!info) return null;
    return info.isDirectory() ? 'folder' : 'file';
  }

  async removeFile(path: string): Promise<void> {
    // force: a missing file is not an error; a folder is refused (no recursion)
    await rm(this.absolute(path), { force: true }).catch(nothingThere(undefined));
  }

  async removeFolder(path: string): Promise<void> {
    // a path under a file is nothing there too (ENOTDIR, which `force` does not ignore)
    await rm(this.absolute(path), { recursive: true, force: true }).catch(nothingThere(undefined));
  }

  async move(from: string, to: string): Promise<void> {
    await rename(this.absolute(from), this.absolute(to));
  }
}

/** The read-only part of the port (ToolkitFiles) on a folder. */
export function readOnlyFiles(root: string): ToolkitFiles {
  const files = new FsDesignFiles(root);
  return { read: (path) => files.read(path), list: (path) => files.list(path), kind: (path) => files.kind(path) };
}
