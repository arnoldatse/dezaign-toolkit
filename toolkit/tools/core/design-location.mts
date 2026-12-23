// Pure rules of where the design is (paths.mts finds it on disk): which folder of a repository holds the design, how messages
// name the design folder, whether the toolkit is an installed package, and the refusal when there is no design. No I/O.
import { DesignError } from './errors.mjs';
import { LAYOUT } from './layout.mjs';

/** The folder of the design in a project that uses the toolkit as a package: the one found without being named. */
export const PACKAGED_DESIGN_DIR = 'design';

/**
 * The folder of the design in a directory, from what the directory holds: `design` (design/design.json), `content` (content/design.json
 * next to a toolkit/), `` (design.json itself, the directory is the design), or null when none of them is there.
 * @param has whether a path of the directory exists
 */
export function designFolderIn(has: (path: string) => boolean): 'design' | 'content' | '' | null {
  if (has(`${PACKAGED_DESIGN_DIR}/${LAYOUT.designFile}`)) return PACKAGED_DESIGN_DIR;
  if (has(`content/${LAYOUT.designFile}`) && has('toolkit')) return 'content';
  if (has(LAYOUT.designFile)) return '';
  return null;
}

/**
 * The design folder as messages name it: `content` (cloned layout), else its path from the repository root with `/` ("." when it is the root).
 * @param relativePath the design folder from the repository root, with `/`
 */
export const designDirName = (packaged: boolean, relativePath: string) => (packaged ? relativePath || '.' : 'content');

/**
 * Whether the toolkit runs from an installed package: a folder of its path is `node_modules` (npm, pnpm, the npx cache, a global
 * install). A linked toolkit (`npm link`, `file:`) resolves to its own folder, so it counts as cloned.
 * @param packagePath the folder of the package, with `/`
 */
export const isInstalledPackage = (packagePath: string): boolean => packagePath.split('/').includes('node_modules');

/** The refusal of an installed toolkit that finds no design (its own example design is not the project's). */
export const designNotFoundError = () => new DesignError('design-not-found', 'no design found in this folder nor in the ones above: name its folder with dezaign --content <folder> <command> (in the scripts of package.json too), or create a design with dezaign init');
