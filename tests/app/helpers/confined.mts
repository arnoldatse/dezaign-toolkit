// The confinement the DesignFiles and ToolkitFiles ports promise (toolkit/tools/app/ports.mts, ADR-0001 D6), checked by the
// in-memory fakes on every call: a path is written with `/`, has no leading slash, no empty segment, no `.`, no `..` and no
// backslash; the root is ''. Anything else is refused with a plain Error, as an adapter would refuse it.
import { isGitFolder, isPortPath } from '../../../dist/toolkit/tools/core/layout.mjs';

/** The path when the ports allow it, else an Error('Path not allowed: <path>'). */
export function confined(path: string): string {
  if (typeof path !== 'string' || !isPortPath(path)) throw new Error(`Path not allowed: ${String(path)}`);
  // the file system of Node refuses it too
  if (path.includes('\0')) throw new TypeError(`Path with a null byte: ${path}`);
  return path;
}

/** Whether a path is in git's own folder: nothing is there to read for an adapter that does not follow links. */
export const inGit = (path: string): boolean => path.split('/').some(isGitFolder);

export const pathNotAllowed = (path: string): Error => new Error(`Path not allowed: ${path}`);
