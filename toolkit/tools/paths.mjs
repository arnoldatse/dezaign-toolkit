// Where the toolkit is, and where the design it works on is. Every tool takes its folders from here.
//
// The engine (this toolkit/ folder: the server, the screens, the tools) and the design (design.json and the folders ui/,
// architecture/, documents/ next to it) are found apart, so the same engine serves two layouts:
//   - installed as a package (npx dezaign-toolkit init): the engine in node_modules/dezaign-toolkit/toolkit/, the design in the project's
//     design/ folder (design/design.json, design/ui/, …);
//   - cloned (the toolkit's own repository, or a design/ folder copied from it): toolkit/ and content/ side by side.
// The design folder is, in this order: the DEZAIGN_CONTENT environment variable (set by the dezaign command's --content);
// the first folder, from the current one up, that has design/design.json, content/design.json next to a toolkit/, or
// design.json itself; else the content/ folder next to this toolkit (the cloned layout). The search is in details/config/design.mjs.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverDesign } from './details/config/design.mjs';

// the engine: toolkit/ (its lib/, screens and tools/)
export const TOOLKIT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const design = discoverDesign({ toolkit: TOOLKIT, environment: process.env, current: process.cwd() });
export const PACKAGE = design.package;
// the design: design.json, comments.json, ui/, architecture/, documents/
export const CONTENT = design.content;
export const UI = design.ui;
export const ARCHITECTURE = design.architecture;
export const DOCUMENTS = design.documents;
export const PACKAGED = design.packaged;
export const ROOT = design.root;
export const DESIGN_DIR = design.designDir;
