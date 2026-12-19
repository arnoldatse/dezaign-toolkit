// How the check looks at the design: a lenient view of the DesignFiles port, and the files below folders by extension. Paths are
// relative to the design folder, with `/`. (The walk of a folder, in the order of 0.1.x, is app/shared/files.mjs.)
import { isPortPath, joinPath } from '../../core/layout.mjs';
import { walk } from '../shared/files.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */

/**
 * The design as the check reads it. A path built from design.json (a space id, a page id, a language) may be one the port refuses
 * (`a/../b`): the check has to report it, not stop on it, so such a path is a file that is not there (0.1.x joined it and looked
 * where it led).
 * @param {Pick<DesignFiles, 'read' | 'list' | 'kind'>} files
 * @returns {Pick<DesignFiles, 'read' | 'list' | 'kind'>}
 */
export const lenient = (files) => ({
  read: (path) => (isPortPath(path) ? files.read(path) : Promise.resolve(null)),
  list: (path) => (isPortPath(path) ? files.list(path) : Promise.resolve([])),
  kind: (path) => (isPortPath(path) ? files.kind(path) : Promise.resolve(null)),
});

/** The files (not the folders) below each folder whose name ends with one of the extensions, as paths relative to the design. */
export async function filesWith(files, folders, extensions) {
  const found = [];
  for (const folder of folders) {
    for (const entry of await walk(files, folder)) {
      if (!entry.folder && extensions.some((extension) => entry.name.endsWith(extension))) found.push(joinPath(folder, entry.path));
    }
  }
  return found;
}
