// Where the design a toolkit works on is (paths.mjs is the entry point and says the layouts): the DEZAIGN_CONTENT variable, else
// the first folder from the current one up that holds a design, else the content/ folder next to the toolkit.
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { designDirName, designFolderIn } from '../../core/design-location.mjs';
import { LAYOUT } from '../../core/layout.mjs';

function findContent(environment, current, fallback) {
  if (environment.DEZAIGN_CONTENT) return resolve(environment.DEZAIGN_CONTENT);
  for (let dir = current; ; dir = dirname(dir)) {
    const folder = designFolderIn((path) => existsSync(join(dir, path)));
    if (folder !== null) return join(dir, folder);
    if (dirname(dir) === dir) break;
  }
  return fallback;
}

/**
 * @param {{ toolkit: string, environment: NodeJS.ProcessEnv, current: string }} where the toolkit folder, the environment and
 *   the current folder
 */
export function discoverDesign({ toolkit, environment, current }) {
  // the folder that holds toolkit/: the package (node_modules/dezaign-toolkit) or the cloned repository
  const packageFolder = dirname(toolkit);
  const ownContent = join(packageFolder, 'content');
  const content = findContent(environment, current, ownContent);
  // installed as a package: the design is not next to the engine (npm update changes the engine only)
  const packaged = content !== ownContent;
  // the repository the design belongs to: the folder that holds the design folder (the cloned layout: the toolkit's folder)
  const root = packaged ? dirname(content) : packageFolder;
  return {
    package: packageFolder,
    content,
    ui: join(content, LAYOUT.ui),
    architecture: join(content, LAYOUT.architecture),
    documents: join(content, LAYOUT.documents),
    packaged,
    root,
    // the design folder as messages name it: content (cloned), design (a package; another name if the project chose one)
    designDir: designDirName(packaged, relative(root, content).split(sep).join('/')),
  };
}
