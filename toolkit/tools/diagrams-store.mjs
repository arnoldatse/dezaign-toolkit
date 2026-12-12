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
import { normalize, numbered, parseShape, renderSvg } from '../lib/diagram.js';

export const FOLDER = join(ARCHITECTURE, 'diagrams');
export const PROJECT_SHAPES = join(ARCHITECTURE, 'shapes');
const BASE_SHAPES = fileURLToPath(new URL('../shapes/', import.meta.url));
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/; // a shape's id
const ITEM = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/; // a diagram's id: folders allowed (backend/payments)
const pathOf = (id, extension) => {
  if (!ITEM.test(id ?? '')) throw new Error(`Not a diagram id: ${id}`);
  return join(FOLDER, `${id}.${extension}`);
};

// Shapes that cannot be read are reported, not fatal: the check lists them
export async function listShapes({ errors = [] } = {}) {
  const shapes = new Map();
  for (const [folder, source] of [[BASE_SHAPES, 'toolkit'], [PROJECT_SHAPES, 'project']]) {
    for (const file of (await readdir(folder).catch(() => [])).filter((name) => name.endsWith('.svg')).sort()) {
      const id = file.slice(0, -4);
      if (!ID.test(id)) {
        errors.push(`${source === 'project' ? 'architecture/shapes' : 'toolkit/shapes'}/${file}: the name must be kebab-case`);
        continue;
      }
      try {
        shapes.set(id, { ...parseShape(id, await readFile(join(folder, file), 'utf8')), source });
      } catch (error) {
        errors.push(`${source === 'project' ? 'architecture/shapes' : 'toolkit/shapes'}/${error.message}`);
      }
    }
  }
  return shapes;
}

export async function listDiagrams() {
  const shapes = await listShapes();
  const files = (await walk(FOLDER)).filter((file) => file.endsWith('.json')).map((file) => relative(FOLDER, file).split(sep).join('/')).sort();
  const all = await Promise.all(files.map((file) => readDiagram(file.slice(0, -5)).catch(() => null)));
  return all.filter(Boolean).map((diagram) => ({ id: diagram.id, title: diagram.title, nodes: diagram.nodes.length, links: diagram.links.length, notes: numbered(diagram, shapes).length + (diagram.note ? 1 : 0), updated: diagram.updated }));
}

export async function readDiagram(id) {
  return normalize(JSON.parse(await readFile(pathOf(id, 'json'), 'utf8')));
}

export async function saveDiagram(input) {
  const shapes = await listShapes();
  const diagram = normalize({ ...input, updated: new Date().toISOString().slice(0, 10) }, new Set(shapes.keys()));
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

