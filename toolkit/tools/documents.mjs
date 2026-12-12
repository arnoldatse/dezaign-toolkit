// The Markdown documents of the design, for an agent: content/documents/ (features, plans…) and content/architecture/docs/.
//   npm run documents                  every document: its path, its title, the canvases it shows
// Agents read and write these files directly (they are plain Markdown); this list is the map. A canvas is shown in a
// document with an image or a link whose title starts with "dezaign:" (skill design-toolkit, "Documents").
import { DESIGN_DIR } from './paths.mjs';
import { ROOTS, listDocuments, readDocument, readEmbeds } from './documents-store.mjs';

let count = 0;
for (const root of ROOTS) {
  const documents = await listDocuments(root);
  if (!documents.length) continue;
  console.log(`${DESIGN_DIR}/${root}/`);
  for (const document of documents) {
    count += 1;
    const embeds = readEmbeds((await readDocument(document.path)).text);
    console.log(`  ${document.path.slice(root.length + 1).padEnd(40)} "${document.title}"${embeds.length ? `  shows: ${embeds.map((embed) => `${embed.kind} ${embed.id}${embed.query}`).join(', ')}` : ''}  (${document.updated})`);
  }
}
if (!count) console.log(`No document yet: ${DESIGN_DIR}/documents/ (features, plans…) and ${DESIGN_DIR}/architecture/docs/ hold the Markdown documents.`);
