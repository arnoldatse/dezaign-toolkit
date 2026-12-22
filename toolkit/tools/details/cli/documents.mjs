// `npm run documents`: every Markdown document of the design (its path, its title, the canvases it shows), for an agent. The
// documents are plain Markdown files: agents read and write them directly; this list is the map.
import { LAYOUT } from '../../core/layout.mjs';
import { composeCanvases } from '../composition.mjs';

/** @param {{ content: string, toolkit: string, designDir: string, output?: import('../../app/ports.mjs').Output }} options */
export async function runDocuments({ content, toolkit, designDir, output }) {
  const { listEveryDocument, output: said } = composeCanvases({ content, toolkit, output });
  let count = 0;
  for await (const { root, document, embeds } of listEveryDocument.execute()) {
    if (!document) {
      said.write(`${designDir}/${root}/`);
      continue;
    }
    count += 1;
    said.write(`  ${document.path.slice(root.length + 1).padEnd(40)} "${document.title}"${embeds.length ? `  shows: ${embeds.map((embed) => `${embed.kind} ${embed.id}${embed.query}`).join(', ')}` : ''}  (${document.updated})`);
  }
  if (!count) said.write(`No document yet: ${designDir}/${LAYOUT.documents}/ (features, plans…) and ${designDir}/${LAYOUT.architectureDocs}/ hold the Markdown documents.`);
}
