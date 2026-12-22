// `npm run diagrams`: the architecture diagrams, for an agent. No argument: every diagram; <id>: one in words; shapes: the shapes
// a diagram can use; svg: makes every <id>.svg again from its JSON.
import { describe } from '../../../lib/core/diagram.js';
import { LAYOUT } from '../../core/layout.mjs';
import { imageFile } from '../../core/shots.mjs';
import { composeCanvases } from '../composition.mjs';
import type { Output } from '../../app/ports.mjs';
import type { CanvasUseCases, DesignWiring } from '../composition.mjs';

export interface DiagramsCommandInput extends DesignWiring {
  designDir: string;
  args: string[];
}

export async function runDiagrams({ content, toolkit, designDir, args, output }: DiagramsCommandInput): Promise<void> {
  const useCases = composeCanvases({ content, toolkit, output });
  const said = useCases.output;
  const [command] = args;
  if (!command) return list(useCases, said);
  if (command === 'shapes') return shapes(useCases, designDir, said);
  if (command === 'svg') return said.write(`${await useCases.redrawDiagrams.execute()} image(s) made again in ${designDir}/${LAYOUT.diagrams}/`);
  const diagram = await useCases.readDiagram.execute({ id: command });
  said.write(describe(diagram, (await useCases.listShapes.execute()).shapes));
  const file = `${designDir}/${LAYOUT.diagrams}/${diagram.id}`;
  said.write(`\nFiles: ${file}.json (exact), ${file}.svg (the image, notes numbered under it), ${designDir}/${imageFile('diagrams', diagram.id)} (after npm run shoot -- diagrams)`);
}

async function list({ listDiagrams }: CanvasUseCases, output: Output) {
  const all = await listDiagrams.execute();
  if (!all.length) output.write('No diagram yet (drawn at /architecture/ with npm run serve, or written as JSON: npm run diagrams -- shapes).');
  for (const item of all) output.write(`${item.id}  "${item.title}"  ${item.nodes} element(s), ${item.links} link(s), ${item.notes} note(s)  (${item.updated})`);
  if (all.length) output.write('\nDetails: npm run diagrams -- <id>');
}

async function shapes({ listShapes }: CanvasUseCases, designDir: string, output: Output) {
  for (const shape of (await listShapes.execute()).shapes.values()) {
    const folder = shape.source === 'project' ? `${designDir}/${LAYOUT.shapes}` : `toolkit/${LAYOUT.baseShapes}`;
    output.write(`${shape.id.padEnd(12)} ${shape.title}  (label ${shape.text}${shape.zone ? ', holds others' : ''}; ${folder}/${shape.id}.svg)`);
  }
  output.write(`\nA new shape: an SVG in ${designDir}/${LAYOUT.shapes}/<id>.svg (format: skill design-toolkit, "Diagrams").`);
}
