// The owner's wireframes, for an agent (content/ui/wireframes/; drawn in the toolkit at /wireframes/).
//   npm run wireframes                 every wireframe: id, title, the page it is for, size, notes
//   npm run wireframes -- <id>         one wireframe in reading order (top to bottom): each element, its text and the owner's
//                                      note, then the files to look at (the JSON, the SVG image, the PNG of npm run shoot)
//   npm run wireframes -- svg          makes every <id>.svg again from its JSON (after the JSON was edited by hand)
import { CONTENT, DESIGN_DIR, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runWireframes } from './details/cli/wireframes.mjs';

await runCommand(CONTENT, () => runWireframes({ content: CONTENT, toolkit: TOOLKIT, designDir: DESIGN_DIR, args: process.argv.slice(2) }));
