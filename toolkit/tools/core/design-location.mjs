// Pure rules of where the design is (paths.mjs finds it on disk): which folder of a repository holds the design, and how messages
// name the design folder. No I/O.
import { LAYOUT } from './layout.mjs';

/**
 * The folder of the design in a directory, from what the directory holds: `design` (design/design.json), `content` (content/design.json
 * next to a toolkit/), `` (design.json itself, the directory is the design), or null when none of them is there.
 * @param {(path: string) => boolean} has whether a path of the directory exists
 * @returns {'design' | 'content' | '' | null}
 */
export function designFolderIn(has) {
  if (has(`design/${LAYOUT.designFile}`)) return 'design';
  if (has(`content/${LAYOUT.designFile}`) && has('toolkit')) return 'content';
  if (has(LAYOUT.designFile)) return '';
  return null;
}

/**
 * The design folder as messages name it: `content` (cloned layout), else its path from the repository root with `/` ("." when it is the root).
 * @param {boolean} packaged
 * @param {string} relativePath the design folder from the repository root, with `/`
 */
export const designDirName = (packaged, relativePath) => (packaged ? relativePath || '.' : 'content');
