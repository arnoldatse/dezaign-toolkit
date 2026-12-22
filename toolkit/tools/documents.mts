// The Markdown documents of the design, for an agent: content/documents/ (features, plans…) and content/architecture/docs/.
//   npm run documents                  every document: its path, its title, the canvases it shows
// Agents read and write these files directly (they are plain Markdown); this list is the map. A canvas is shown in a
// document with an image or a link whose title starts with "dezaign:" (skill design-toolkit, "Documents").
import { CONTENT, DESIGN_DIR, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runDocuments } from './details/cli/documents.mjs';

await runCommand(CONTENT, () => runDocuments({ content: CONTENT, toolkit: TOOLKIT, designDir: DESIGN_DIR }));
