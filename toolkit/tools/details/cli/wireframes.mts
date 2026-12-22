// `npm run wireframes`: the owner's wireframes, for an agent. No argument: every wireframe; <id>: one in reading order with the
// owner's notes, then the files to look at; svg: makes every <id>.svg again from its JSON.
import { numbered, readingOrder } from '../../../lib/core/wireframe.js';
import { LAYOUT } from '../../core/layout.mjs';
import { imageFile } from '../../core/shots.mjs';
import { composeCanvases } from '../composition.mjs';
import type { Wireframe } from '../../../lib/core/wireframe.js';
import type { Output } from '../../app/ports.mjs';
import type { CanvasUseCases, DesignWiring } from '../composition.mjs';

export interface WireframesCommandInput extends DesignWiring {
  designDir: string;
  args: string[];
}

export async function runWireframes({ content, toolkit, designDir, args, output }: WireframesCommandInput): Promise<void> {
  const useCases = composeCanvases({ content, toolkit, output });
  const said = useCases.output;
  const [command] = args;
  if (!command) return list(useCases, said);
  if (command === 'svg') return said.write(`${await useCases.redrawWireframes.execute()} image(s) made again in ${designDir}/${LAYOUT.wireframes}/`);
  tell(await useCases.readWireframe.execute({ id: command }), designDir, said);
}

async function list({ listWireframes }: CanvasUseCases, output: Output) {
  const all = await listWireframes.execute();
  if (!all.length) output.write('No wireframe yet (the owner draws them at /wireframes/ with npm run serve).');
  for (const item of all) {
    output.write(`${item.id}  "${item.title}"  ${item.page ? `page: ${item.page}` : 'no page named'}  ${item.width} × ${item.height}  ${item.elements} element(s), ${item.notes} note(s)  (${item.updated})`);
  }
  if (all.length) output.write('\nDetails: npm run wireframes -- <id>');
}

function tell(wireframe: Wireframe, designDir: string, output: Output) {
  const numbers = new Map(numbered(wireframe).map(({ number, element }) => [element.id, number]));
  output.write(`Wireframe ${wireframe.id}: "${wireframe.title}"  ${wireframe.page ? `for the page ${wireframe.page}` : 'no page named'}  ${wireframe.width} × ${wireframe.height}  (${wireframe.updated})`);
  if (wireframe.note) output.write(`The owner says about the screen: ${wireframe.note}`);
  output.write('\nElements, top to bottom (x, y, width × height):');
  for (const element of readingOrder(wireframe.elements)) {
    const number = numbers.has(element.id) ? `[${numbers.get(element.id)}] ` : '';
    const text = element.text && element.type !== 'note' ? ` "${element.text.replace(/\n/g, ' | ')}"` : '';
    const note = element.type === 'note' ? ` NOTE: ${element.text}` : element.note ? `  NOTE: ${element.note}` : '';
    output.write(`  ${number}${element.type}${text}  at ${element.x}, ${element.y}  ${element.w} × ${element.h}${note}`);
  }
  const file = `${designDir}/${LAYOUT.wireframes}/${wireframe.id}`;
  output.write(`\nFiles: ${file}.json (exact), ${file}.svg (the image, notes numbered under it), ${designDir}/${imageFile('wireframes', wireframe.id)} (after npm run shoot -- wireframes)`);
}
