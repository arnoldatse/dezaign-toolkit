// The architecture diagrams, for an agent (content/architecture/diagrams/; drawn in the toolkit at /architecture/).
//   npm run diagrams                   every diagram: id, title, how many elements, links and notes
//   npm run diagrams -- <id>           one diagram in words: each element (shape, label, zone, note), each link (A → B: label)
//   npm run diagrams -- shapes         the shapes a diagram can use (the base ones and the project's own)
//   npm run diagrams -- svg            makes every <id>.svg again from its JSON (after a hand edit, or a new or changed shape)
import { CONTENT, DESIGN_DIR, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runDiagrams } from './details/cli/diagrams.mjs';

await runCommand(CONTENT, () => runDiagrams({ content: CONTENT, toolkit: TOOLKIT, designDir: DESIGN_DIR, args: process.argv.slice(2) }));
