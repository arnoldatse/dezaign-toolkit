// The architecture diagrams (content/architecture/diagrams/<id>.json and the image made from it, <id>.svg) and the shapes
// they use (toolkit/shapes/*.svg, the base ones, and content/architecture/shapes/*.svg, the project's own: a project shape
// with the id of a base one replaces it). Read and written by the diagram editor (through serve.mjs) and npm run diagrams.
//   listShapes()            Map id -> shape (parseShape of lib/diagram.js), with its source (toolkit | project)
//   listDiagrams()          [{ id, title, nodes, links, notes, updated }]
//   readDiagram(id)         the diagram
//   saveDiagram(input)      normalizes it, writes <id>.json and <id>.svg
//   deleteDiagram(id)       removes both files (the editor asks first)
//   writeSvg(id)            makes <id>.svg again from <id>.json (after a hand or agent edit of the JSON, or a new shape)
//   moveDiagram(from, to)   moves or renames it (an id holds its folders: backend/payments)
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ARCHITECTURE } from './paths.mjs';
import { fillFolder, keepFolder } from './folders-store.mjs';
import { dirname, join, relative, sep } from 'node:path';
import { normalize, parseShape, renderSvg } from '../lib/core/diagram.js';
import { checkDiagramId, idOfFile, diagramRow, isShapeId, shapeNameError, shapeReadError } from './core/canvases.mjs';
import { legacy } from './legacy-error.mjs';

export const FOLDER = join(ARCHITECTURE, 'diagrams');
const today = () => new Date().toISOString().slice(0, 10); // the clock; a Clock port in unit 3a
export const PROJECT_SHAPES = join(ARCHITECTURE, 'shapes');
const BASE_SHAPES = fileURLToPath(new URL('../shapes/', import.meta.url));
const pathOf = (id, extension) => join(FOLDER, `${legacy(() => checkDiagramId(id))}.${extension}`);

// Shapes that cannot be read are reported, not fatal: the check lists them
export async function listShapes({ errors = [] } = {}) {
  const shapes = new Map();
  for (const [folder, source] of [[BASE_SHAPES, 'toolkit'], [PROJECT_SHAPES, 'project']]) {
    for (const file of (await readdir(folder).catch(() => [])).filter((name) => name.endsWith('.svg')).sort()) {
      const id = file.slice(0, -4);
      if (!isShapeId(id)) {
        errors.push(shapeNameError(source, file));
        continue;
      }
      try {
        shapes.set(id, { ...parseShape(id, await readFile(join(folder, file), 'utf8')), source });
      } catch (error) {
        errors.push(shapeReadError(source, error.message));
      }
    }
  }
  return shapes;
}

export async function listDiagrams() {
  const shapes = await listShapes();
  const files = (await walk(FOLDER)).filter((file) => file.endsWith('.json')).map((file) => relative(FOLDER, file).split(sep).join('/')).sort();
  const all = await Promise.all(files.map((file) => readDiagram(idOfFile(file)).catch(() => null)));
  return all.filter(Boolean).map((diagram) => diagramRow(diagram, shapes));
}

export async function readDiagram(id) {
  return normalize(JSON.parse(await readFile(pathOf(id, 'json'), 'utf8')), null, today());
}

export async function saveDiagram(input) {
  const shapes = await listShapes();
  const diagram = normalize({ ...input, updated: today() }, new Set(shapes.keys()), today());
  await mkdir(dirname(pathOf(diagram.id, 'json')), { recursive: true });
  await fillFolder(dirname(pathOf(diagram.id, 'json')));
  await writeFile(pathOf(diagram.id, 'json'), `${JSON.stringify(diagram, null, 2)}\n`, 'utf8');
  await writeFile(pathOf(diagram.id, 'svg'), renderSvg(diagram, shapes), 'utf8');
  return diagram;
}

export async function deleteDiagram(id) {
  await rm(pathOf(id, 'json'), { force: true });
  await rm(pathOf(id, 'svg'), { force: true });
  await keepFolder(dirname(pathOf(id, 'json')), FOLDER.replace(/[\\/]$/, ''));
  return { id };
}

export async function writeSvg(id) {
  const diagram = await readDiagram(id);
  await writeFile(pathOf(id, 'svg'), renderSvg(diagram, await listShapes()), 'utf8');
  return diagram;
}

// Moves or renames one (its JSON and its image) into another folder or name; refuses to overwrite
export async function moveDiagram(from, to) {
  const target = pathOf(to, 'json');
  if (await stat(target).catch(() => null)) throw new Error(`${to} already exists`);
  const item = await readDiagram(from);
  await mkdir(dirname(target), { recursive: true });
  await rename(pathOf(from, 'json'), target);
  await rm(pathOf(from, 'svg'), { force: true });
  await keepFolder(dirname(pathOf(from, 'json')), FOLDER.replace(/[\\/]$/, ''));
  const moved = await saveDiagram({ ...item, id: to });
  // the documents that show it follow
  const { relinkEmbeds } = await import('./documents-store.mjs');
  await relinkEmbeds('diagram', from, to);
  return moved;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])));
  return nested.flat();
}
