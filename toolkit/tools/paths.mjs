// Where the toolkit is, and where the design it works on is. Every tool takes its folders from here.
//
// The engine (this toolkit/ folder: the server, the screens, the tools) and the design (design.json and the folders ui/,
// architecture/, documents/ next to it) are found apart, so the same engine serves two layouts:
//   - installed as a package (npx dezaign-toolkit init): the engine in node_modules/dezaign-toolkit/toolkit/, the design in the project's
//     design/ folder (design/design.json, design/ui/, …);
//   - cloned (the toolkit's own repository, or a design/ folder copied from it): toolkit/ and content/ side by side.
// The design folder is, in this order: the DEZAIGN_CONTENT environment variable (set by the dezaign command's --content);
// the first folder, from the current one up, that has design/design.json, content/design.json next to a toolkit/, or
// design.json itself; else the content/ folder next to this toolkit (the cloned layout).
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// the engine: toolkit/ (its lib/, screens and tools/)
export const TOOLKIT = resolve(fileURLToPath(new URL('..', import.meta.url)));
// the folder that holds toolkit/: the package (node_modules/dezaign-toolkit) or the cloned repository
export const PACKAGE = dirname(TOOLKIT);

function findContent() {
  if (process.env.DEZAIGN_CONTENT) return resolve(process.env.DEZAIGN_CONTENT);
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'design', 'design.json'))) return join(dir, 'design');
    if (existsSync(join(dir, 'content', 'design.json')) && existsSync(join(dir, 'toolkit'))) return join(dir, 'content');
    if (existsSync(join(dir, 'design.json'))) return dir;
    if (dirname(dir) === dir) break;
  }
  return join(PACKAGE, 'content');
}

// the design: design.json, comments.json, ui/, architecture/, documents/
export const CONTENT = findContent();
export const UI = join(CONTENT, 'ui');
export const ARCHITECTURE = join(CONTENT, 'architecture');
export const DOCUMENTS = join(CONTENT, 'documents');
// installed as a package: the design is not next to the engine (npm update changes the engine only)
export const PACKAGED = CONTENT !== join(PACKAGE, 'content');
// the repository the design belongs to: the folder that holds the design folder (the cloned layout: the toolkit's folder)
export const ROOT = PACKAGED ? dirname(CONTENT) : PACKAGE;
// the design folder as messages name it: content (cloned), design (a package; another name if the project chose one)
export const DESIGN_DIR = PACKAGED ? relative(ROOT, CONTENT).split(sep).join('/') || '.' : 'content';
