// The architecture diagrams, for an agent (content/architecture/diagrams/; drawn in the toolkit at /architecture/).
//   npm run diagrams                   every diagram: id, title, how many elements, links and notes
//   npm run diagrams -- <id>           one diagram in words: each element (shape, label, zone, note), each link (A → B: label)
//   npm run diagrams -- shapes         the shapes a diagram can use (the base ones and the project's own)
//   npm run diagrams -- svg            makes every <id>.svg again from its JSON (after a hand edit, or a new or changed shape)
import { DESIGN_DIR } from './paths.mjs';
import { listDiagrams, listShapes, readDiagram, writeSvg } from './diagrams-store.mjs';
import { describe } from '../lib/core/diagram.js';

const [command] = process.argv.slice(2);

if (!command) {
  const all = await listDiagrams();
  if (!all.length) console.log('No diagram yet (drawn at /architecture/ with npm run serve, or written as JSON: npm run diagrams -- shapes).');
  for (const item of all) console.log(`${item.id}  "${item.title}"  ${item.nodes} element(s), ${item.links} link(s), ${item.notes} note(s)  (${item.updated})`);
  if (all.length) console.log('\nDetails: npm run diagrams -- <id>');
} else if (command === 'shapes') {
  const shapes = await listShapes();
  for (const shape of shapes.values()) console.log(`${shape.id.padEnd(12)} ${shape.title}  (label ${shape.text}${shape.zone ? ', holds others' : ''}; ${shape.source === 'project' ? `${DESIGN_DIR}/architecture/shapes` : 'toolkit/shapes'}/${shape.id}.svg)`);
  console.log(`\nA new shape: an SVG in ${DESIGN_DIR}/architecture/shapes/<id>.svg (format: skill design-toolkit, "Diagrams").`);
} else if (command === 'svg') {
  const all = await listDiagrams();
  for (const item of all) await writeSvg(item.id);
  console.log(`${all.length} image(s) made again in ${DESIGN_DIR}/architecture/diagrams/`);
} else {
  const diagram = await readDiagram(command);
  console.log(describe(diagram, await listShapes()));
  console.log(`\nFiles: ${DESIGN_DIR}/architecture/diagrams/${diagram.id}.json (exact), ${DESIGN_DIR}/architecture/diagrams/${diagram.id}.svg (the image, notes numbered under it), ${DESIGN_DIR}/architecture/screenshots/diagrams/${diagram.id}.png (after npm run shoot -- diagrams)`);
}
