// The owner's wireframes, for an agent (content/ui/wireframes/; drawn in the toolkit at /wireframes/).
//   npm run wireframes                 every wireframe: id, title, the page it is for, size, notes
//   npm run wireframes -- <id>         one wireframe in reading order (top to bottom): each element, its text and the owner's
//                                      note, then the files to look at (the JSON, the SVG image, the PNG of npm run shoot)
//   npm run wireframes -- svg          makes every <id>.svg again from its JSON (after the JSON was edited by hand)
import { DESIGN_DIR } from './paths.mjs';
import { listWireframes, readWireframe, writeSvg } from './wireframes-store.mjs';
import { numbered, readingOrder } from '../lib/core/wireframe.js';

const [command] = process.argv.slice(2);

if (!command) {
  const all = await listWireframes();
  if (!all.length) console.log('No wireframe yet (the owner draws them at /wireframes/ with npm run serve).');
  for (const item of all) {
    console.log(`${item.id}  "${item.title}"  ${item.page ? `page: ${item.page}` : 'no page named'}  ${item.width} × ${item.height}  ${item.elements} element(s), ${item.notes} note(s)  (${item.updated})`);
  }
  if (all.length) console.log('\nDetails: npm run wireframes -- <id>');
} else if (command === 'svg') {
  const all = await listWireframes();
  for (const item of all) await writeSvg(item.id);
  console.log(`${all.length} image(s) made again in ${DESIGN_DIR}/ui/wireframes/`);
} else {
  const wireframe = await readWireframe(command);
  const numbers = new Map(numbered(wireframe).map(({ number, element }) => [element.id, number]));
  console.log(`Wireframe ${wireframe.id}: "${wireframe.title}"  ${wireframe.page ? `for the page ${wireframe.page}` : 'no page named'}  ${wireframe.width} × ${wireframe.height}  (${wireframe.updated})`);
  if (wireframe.note) console.log(`The owner says about the screen: ${wireframe.note}`);
  console.log('\nElements, top to bottom (x, y, width × height):');
  for (const element of readingOrder(wireframe.elements)) {
    const number = numbers.has(element.id) ? `[${numbers.get(element.id)}] ` : '';
    const text = element.text && element.type !== 'note' ? ` "${element.text.replace(/\n/g, ' | ')}"` : '';
    const note = element.type === 'note' ? ` NOTE: ${element.text}` : element.note ? `  NOTE: ${element.note}` : '';
    console.log(`  ${number}${element.type}${text}  at ${element.x}, ${element.y}  ${element.w} × ${element.h}${note}`);
  }
  console.log(`\nFiles: ${DESIGN_DIR}/ui/wireframes/${wireframe.id}.json (exact), ${DESIGN_DIR}/ui/wireframes/${wireframe.id}.svg (the image, notes numbered under it), ${DESIGN_DIR}/ui/screenshots/wireframes/${wireframe.id}.png (after npm run shoot -- wireframes)`);
}
