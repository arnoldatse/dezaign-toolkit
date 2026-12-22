// How the check looks at the design: a lenient view of the DesignFiles port, and the files below folders by extension. Paths are
// relative to the design folder, with `/`. (The walk of a folder, in the order of 0.1.x, is app/shared/files.mts.)
import { cleanSegments, isPortPath, joinPath } from '../../core/layout.mjs';
import { walk } from '../shared/files.mjs';

import type { DesignFiles } from '../ports.mjs';

/** The reading part of the design's files. */
export type Reads = Pick<DesignFiles, 'read' | 'list' | 'kind'>;

/**
 * The design as the check reads it. A path built from design.json (a space id, a page id, a language) may be one the port refuses
 * (`a/../b`): the check has to report it, not stop on it, so such a path is a file that is not there (0.1.x joined it and looked
 * where it led). Its `.` and empty segments are dropped first, as the join of 0.1.x did ("pages/./zz" is "pages/zz").
 */
export const lenient = (files: Reads): Reads => {
  const ask = <Method extends keyof Reads>(method: Method, missing: Awaited<ReturnType<Reads[Method]>>) => (path: string) => {
    const clean = cleanSegments(path);
    // `as` (both): what the method named gives
    return isPortPath(clean) ? (files[method](clean) as ReturnType<Reads[Method]>) : (Promise.resolve(missing) as ReturnType<Reads[Method]>);
  };
  return { read: ask('read', null), list: ask('list', []), kind: ask('kind', null) };
};

/**
 * The files (not the folders) below each folder whose name ends with one of the extensions, as paths relative to the design. The `.`
 * and empty segments of a folder are dropped first, so that every path given back is one the ports accept (0.1.x joined them).
 */
export async function filesWith(files: Pick<DesignFiles, 'list'>, folders: string[], extensions: string[]) {
  const found: string[] = [];
  for (const folder of folders.map(cleanSegments)) {
    for (const entry of await walk(files, folder)) {
      if (!entry.folder && extensions.some((extension) => entry.name.endsWith(extension))) found.push(joinPath(folder, entry.path));
    }
  }
  return found;
}
