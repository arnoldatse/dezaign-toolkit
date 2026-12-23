// Where a path really is once its symbolic links are followed: a design, or the clone of a delivery, may come from other people,
// and a link in it must not lead the toolkit to read or write outside. The root is resolved too, so a linked design folder, an
// `npm link`ed or pnpm package and the macOS temporary folder work as any other. A link can change between this check and the
// use of the path (accepted: it needs write access to this machine).
import { lstat, realpath } from 'node:fs/promises';
import nodePath from 'node:path';
import { isGitFolder, isPrivateName } from '../../core/layout.mjs';

// there is nothing at the path, or it cannot be looked at: the folder above tells where it would be
const NOT_RESOLVED = new Set<string | undefined>(['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'EACCES', 'EPERM']);

/**
 * The path with its links followed; for a path that is not there, or cannot be read, that of the folder above and the rest.
 * Null for a link that reaches nothing that can be read (broken, a loop, a refused access): its target is never named.
 */
export async function realPathOf(path: string): Promise<string | null> {
  try {
    return await realpath(path);
  } catch (error) {
    // `as`: what the file system rejects with
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ELOOP') return null;
    if (!NOT_RESOLVED.has(code)) throw error;
  }
  const entry = await lstat(path).catch(() => null);
  if (entry?.isSymbolicLink()) return null;
  const parent = nodePath.dirname(path);
  // a drive that is not there has no folder above
  if (parent === path) return path;
  const above = await realPathOf(parent);
  return above === null ? null : nodePath.join(above, nodePath.basename(path));
}

/**
 * The segments from a real root to a real path, or null when the path is not below the root.
 * @param paths the path functions of the system that wrote the two (node's own by default)
 */
export function segmentsBetween(realRoot: string, real: string, paths: Pick<typeof nodePath, 'relative' | 'isAbsolute' | 'sep'> = nodePath): string[] | null {
  const below = paths.relative(realRoot, real);
  const segments = below.split(paths.sep);
  // on Windows, a path on another drive or share has no relative form: it stays absolute
  return segments[0] === '..' || paths.isAbsolute(below) ? null : segments;
}

/** The segments from the root to the path, both with their links followed; null when a link leads outside the root, or nowhere. */
export async function segmentsBelow(root: string, path: string): Promise<string[] | null> {
  const [realRoot, real] = await Promise.all([realPathOf(root), realPathOf(path)]);
  return realRoot === null || real === null ? null : segmentsBetween(realRoot, real);
}

/** Whether a link on the way to `path` leads outside `root`, or nowhere. */
export const leadsOutside = async (root: string, path: string) => (await segmentsBelow(root, path)) === null;

/**
 * Whether `path` may be read and written under `root`: it stays in it, and out of git's folder, which holds the address of the
 * repository (a link committed by others could point there). A private file, or one in a private folder (core isPrivateName), is
 * reached only by a path that names it so: a link of another name, or a short name of Windows, would have it delivered or served.
 */
export async function mayReach(root: string, path: string) {
  const segments = await segmentsBelow(root, path);
  if (segments === null || segments.some(isGitFolder)) return false;
  return !segments.some(isPrivateName) || nodePath.relative(root, path).split(nodePath.sep).some(isPrivateName);
}
