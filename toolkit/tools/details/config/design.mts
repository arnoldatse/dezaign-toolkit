// Where the design a toolkit works on is (paths.mts is the entry point and says the layouts): the DEZAIGN_CONTENT variable, else
// the first folder from the current one up that holds a design, else the content/ folder next to a toolkit that is not installed
// (an installed one refuses: its content/ is the example design, not the project's).
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { designDirName, designFolderIn, designNotFoundError, isInstalledPackage } from '../../core/design-location.mjs';
import { LAYOUT } from '../../core/layout.mjs';

/** The toolkit folder, the environment and the current folder. */
export interface DiscoverInput {
  toolkit: string;
  environment: NodeJS.ProcessEnv;
  current: string;
}

/** Where the design and the folders around it are (absolute, but `designDir`). */
export interface DesignLocation {
  package: string;
  content: string;
  ui: string;
  architecture: string;
  documents: string;
  packaged: boolean;
  root: string;
  designDir: string;
}

/** The design folder named or found from the current one up, else null. */
function findContent(environment: NodeJS.ProcessEnv, current: string) {
  if (environment.DEZAIGN_CONTENT) return resolve(environment.DEZAIGN_CONTENT);
  for (let dir = current; ; dir = dirname(dir)) {
    const folder = designFolderIn((path) => existsSync(join(dir, path)));
    if (folder !== null) return join(dir, folder);
    if (dirname(dir) === dir) return null;
  }
}

export function discoverDesign({ toolkit, environment, current }: DiscoverInput): DesignLocation {
  // the folder that holds toolkit/: the package (node_modules/dezaign-toolkit) or the cloned repository
  const packageFolder = dirname(toolkit);
  const ownContent = join(packageFolder, 'content');
  const found = findContent(environment, current);
  if (found === null && isInstalledPackage(packageFolder.split(sep).join('/'))) throw designNotFoundError();
  const content = found ?? ownContent;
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
