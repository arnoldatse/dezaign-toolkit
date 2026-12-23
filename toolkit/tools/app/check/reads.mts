// How the check looks at the design: a lenient view of the DesignFiles port, the files below folders by extension, and the entries
// that are listed and cannot be reached. Paths are relative to the design folder, with `/`. (The walk of a folder, in the order of
// 0.1.x, is app/shared/files.mts.)
import { DESIGN_ENTRIES, cleanSegments, isGitFolder, isReadablePath, joinPath } from '../../core/layout.mjs';
import { filesAmong, reachable, walk } from '../shared/files.mjs';
import { byPath } from '../shared/names.mjs';

import type { DesignFiles } from '../ports.mjs';

/** The reading part of the design's files. */
export type Reads = Pick<DesignFiles, 'read' | 'readToEdit' | 'list' | 'kind'>;

/**
 * The design as the check reads it. A path built from design.json (a space id, a page id, a language) may be one the port refuses
 * (`a/../b`): the check has to report it, not stop on it, so such a path is a file that is not there (0.1.x joined it and looked
 * where it led). Its `.` and empty segments are dropped first, as the join of 0.1.x did ("pages/./zz" is "pages/zz").
 */
export const lenient = (files: Reads): Reads => {
  const ask = <Method extends keyof Reads>(method: Method, missing: Awaited<ReturnType<Reads[Method]>>) => (path: string) => {
    const clean = cleanSegments(path);
    // `as` (both): what the method named gives
    return isReadablePath(clean) ? (files[method](clean) as ReturnType<Reads[Method]>) : (Promise.resolve(missing) as ReturnType<Reads[Method]>);
  };
  return { read: ask('read', null), readToEdit: ask('readToEdit', null), list: ask('list', []), kind: ask('kind', null) };
};

/**
 * The files (not the folders, nor the links that are not a file) below each folder whose name ends
 * with one of the extensions, as paths relative to the design. The `.` and empty segments of a folder are dropped first, so that
 * every path given back is one the ports accept (0.1.x joined them).
 */
export async function filesWith(files: Pick<DesignFiles, 'list' | 'kind'>, folders: string[], extensions: string[]) {
  const found: string[] = [];
  for (const folder of folders.map(cleanSegments)) {
    for (const entry of await walk(files, folder)) {
      if (!entry.folder && extensions.some((extension) => entry.name.endsWith(extension))) found.push(joinPath(folder, entry.path));
    }
  }
  return filesAmong(files, found);
}

/**
 * The entries of the design that are listed and cannot be reached (a link that leads outside the design, or a broken link), in path
 * order, with the folders whose name the ports refuse. A link is listed as a file, so the walk of a folder never goes through one.
 * Git's own folder of a repository nested in the design (a file of that name for a submodule) is not part of the design.
 */
export async function unreachablePaths(files: Reads) {
  const listed: string[] = [];
  // `as`: widened to ask about any text
  for (const { name, folder } of (await files.list('')).filter((entry) => (DESIGN_ENTRIES as readonly string[]).includes(entry.name))) {
    if (!folder) listed.push(name);
    else listed.push(...(await walk(files, name)).map((entry) => ({ folder: entry.folder, path: joinPath(name, entry.path) })).filter((entry) => !entry.folder || !isReadablePath(entry.path)).map((entry) => entry.path));
  }
  const ofDesign = listed.filter((path) => !path.split('/').some(isGitFolder));
  const found = new Set(await reachable(files, ofDesign));
  return ofDesign.filter((path) => !found.has(path)).sort(byPath);
}
