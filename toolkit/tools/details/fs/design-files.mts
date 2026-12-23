// The DesignFiles port (app/ports.mts) on the file system, rooted at one folder: the design folder, or the toolkit's own for its
// read-only files. A path is checked against the port's grammar before anything is done with it, then where its symbolic links
// lead (links.mts): outside the root, in git's folder, or to a private file the path does not name, it is nothing there to read
// and is refused to write.
import { mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileNotUtf8Error } from '../../core/errors.mjs';
import { isPortPath } from '../../core/layout.mjs';
import { mayReach } from './links.mjs';
import { replaceFile } from './replace-file.mjs';
import type { DesignFiles, ListedEntry, PathKind, ToolkitFiles } from '../../app/ports.mjs';

// what "there is no such file or folder" looks like: ENOENT, ENOTDIR when a part of the path is a file, ENAMETOOLONG for
// a name the system cannot hold
const NOTHING_THERE = new Set<string | undefined>(['ENOENT', 'ENOTDIR', 'ENAMETOOLONG']);

/** `fallback` when the error says nothing is there, else the error again. */
export const nothingThere = <T,>(fallback: T) => (error: NodeJS.ErrnoException): T => {
  if (NOTHING_THERE.has(error.code)) return fallback;
  throw error;
};

/** The `.catch` of a read: a folder is not a file, so reading it gives null like a missing file (app/ports.mts). */
export const noSuchFile = (error: NodeJS.ErrnoException) => (error.code === 'EISDIR' ? null : nothingThere(null)(error));

export const pathNotAllowed = (path: unknown) => new Error(`Path not allowed: ${String(path)}`);

// the text of bytes that are UTF-8, the byte order mark kept; only the decoding error is worded, another one is thrown again
function decodeUtf8(path: string, bytes: Uint8Array) {
  const text = decodeStrictly(path, bytes);
  // UTF-16 without a byte order mark is valid UTF-8 full of NULs, which no text file holds
  if (text.includes('\0')) throw fileNotUtf8Error(path);
  return text;
}

function decodeStrictly(path: string, bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw error;
    throw fileNotUtf8Error(path, { cause: error });
  }
}

export interface FileOptions {
  /** links are followed wherever they lead: for the user's own repository, which `init`, `adopt` and `skills` set up */
  followLinks?: boolean;
}

export class FsDesignFiles implements DesignFiles {
  readonly root: string;
  readonly followLinks: boolean;

  /** @param root the absolute folder every path is relative to */
  constructor(root: string, { followLinks = false }: FileOptions = {}) {
    this.root = root;
    this.followLinks = followLinks;
  }

  /** The absolute path of a port path, or an error when the grammar refuses it. */
  absolute(path: string): string {
    if (typeof path !== 'string' || !isPortPath(path)) throw pathNotAllowed(path);
    return join(this.root, path);
  }

  /** Whether the path may be read and written (links.mts); always, when the links are followed. */
  async #reaches(target: string) {
    return this.followLinks || mayReach(this.root, target);
  }

  /** The absolute path to read, or null when the path is not to be reached: nothing is there. */
  async readablePath(path: string): Promise<string | null> {
    const target = this.absolute(path);
    return (await this.#reaches(target)) ? target : null;
  }

  /** The absolute path to write, or an error when the path is not to be reached. */
  async writablePath(path: string): Promise<string> {
    const target = this.absolute(path);
    if (!(await this.#reaches(target))) throw pathNotAllowed(path);
    return target;
  }

  /**
   * The absolute path of an entry to remove or to rename: a link is removed or renamed itself, so only the folder it is in must
   * be writable.
   */
  async entryPath(path: string): Promise<string> {
    const target = this.absolute(path);
    if (path !== '' && !(await this.#reaches(dirname(target)))) throw pathNotAllowed(path);
    return target;
  }

  async read(path: string): Promise<string | null> {
    const target = await this.readablePath(path);
    return target === null ? null : readFile(target, 'utf8').catch(noSuchFile);
  }

  async readToEdit(path: string): Promise<string | null> {
    const target = await this.readablePath(path);
    const bytes = target === null ? null : await readFile(target).catch(noSuchFile);
    return bytes === null ? null : decodeUtf8(path, bytes);
  }

  async write(path: string, text: string): Promise<void> {
    await replaceFile(await this.writablePath(path), text);
  }

  async makeFolder(path: string): Promise<void> {
    await mkdir(await this.writablePath(path), { recursive: true });
  }

  // a link is never a folder here (the entry says what it is itself, not what it points at), so a walk cannot loop on it
  async list(path: string): Promise<ListedEntry[]> {
    const target = await this.readablePath(path);
    if (target === null) return [];
    const entries = await readdir(target, { withFileTypes: true }).catch(nothingThere([]));
    return entries.map((entry) => ({ name: entry.name, folder: entry.isDirectory() }));
  }

  async kind(path: string): Promise<PathKind> {
    const target = await this.readablePath(path);
    const info = target === null ? null : await stat(target).catch(nothingThere(null));
    if (!info) return null;
    return info.isDirectory() ? 'folder' : 'file';
  }

  async removeFile(path: string): Promise<void> {
    // force: a missing file is not an error; a folder is refused (no recursion)
    await rm(await this.entryPath(path), { force: true }).catch(nothingThere(undefined));
  }

  async removeFolder(path: string): Promise<void> {
    // a path under a file is nothing there too (ENOTDIR, which `force` does not ignore)
    await rm(await this.entryPath(path), { recursive: true, force: true }).catch(nothingThere(undefined));
  }

  async move(from: string, to: string): Promise<void> {
    await rename(await this.entryPath(from), await this.entryPath(to));
  }
}

/** The read-only part of the port (ToolkitFiles) on a folder. */
export function readOnlyFiles(root: string): ToolkitFiles {
  const files = new FsDesignFiles(root);
  return { read: (path) => files.read(path), list: (path) => files.list(path), kind: (path) => files.kind(path) };
}
