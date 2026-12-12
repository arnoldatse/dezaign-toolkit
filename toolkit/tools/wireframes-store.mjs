// The wireframes of the design (content/ui/wireframes/<id>.json and the image made from it, <id>.svg), read and written by
// the wireframe editor (/wireframes/, through serve.mjs) and by `npm run wireframes`.
//   listWireframes()        [{ id, title, page, width, height, elements, notes, updated }]
//   readWireframe(id)       the wireframe
//   saveWireframe(input)    normalizes it, writes <id>.json and <id>.svg
//   deleteWireframe(id)     removes both files (the editor asks the owner first)
//   writeSvg(id)            makes <id>.svg again from <id>.json (after a hand or agent edit of the JSON)
//   moveWireframe(from, to) moves or renames it (an id holds its folders: mobile/onboarding)
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { UI } from './paths.mjs';
import { fillFolder, keepFolder } from './folders-store.mjs';
import { dirname, join, relative, sep } from 'node:path';
import { normalize, numbered, renderSvg } from '../lib/wireframe.js';

export const FOLDER = join(UI, 'wireframes');
const ID = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/; // folders allowed
const pathOf = (id, extension) => {
  if (!ID.test(id ?? '')) throw new Error(`Not a wireframe id: ${id}`);
  return join(FOLDER, `${id}.${extension}`);
};

export async function listWireframes() {
  const files = (await walk(FOLDER)).filter((file) => file.endsWith('.json')).map((file) => relative(FOLDER, file).split(sep).join('/')).sort();
  const all = await Promise.all(files.map((file) => readWireframe(file.slice(0, -5)).catch(() => null)));
  return all.filter(Boolean).map((wireframe) => ({
    id: wireframe.id,
    title: wireframe.title,
    page: wireframe.page,
    width: wireframe.width,
    height: wireframe.height,
    elements: wireframe.elements.length,
    notes: numbered(wireframe).length + (wireframe.note ? 1 : 0),
    updated: wireframe.updated,
  }));
}

export async function readWireframe(id) {
  return normalize(JSON.parse(await readFile(pathOf(id, 'json'), 'utf8')));
}

export async function saveWireframe(input) {
  const wireframe = normalize({ ...input, updated: new Date().toISOString().slice(0, 10) });
  await mkdir(dirname(pathOf(wireframe.id, 'json')), { recursive: true });
  await fillFolder(dirname(pathOf(wireframe.id, 'json')));
  await writeFile(pathOf(wireframe.id, 'json'), `${JSON.stringify(wireframe, null, 2)}\n`, 'utf8');
  await writeFile(pathOf(wireframe.id, 'svg'), renderSvg(wireframe), 'utf8');
  return wireframe;
}

export async function deleteWireframe(id) {
  await rm(pathOf(id, 'json'), { force: true });
  await rm(pathOf(id, 'svg'), { force: true });
  await keepFolder(dirname(pathOf(id, 'json')), FOLDER.replace(/[\\/]$/, ''));
  return { id };
}

export async function writeSvg(id) {
  const wireframe = await readWireframe(id);
  await writeFile(pathOf(id, 'svg'), renderSvg(wireframe), 'utf8');
  return wireframe;
}

// Moves or renames one (its JSON and its image) into another folder or name; refuses to overwrite
export async function moveWireframe(from, to) {
  const target = pathOf(to, 'json');
  if (await stat(target).catch(() => null)) throw new Error(`${to} already exists`);
  const item = await readWireframe(from);
  await mkdir(dirname(target), { recursive: true });
  await rename(pathOf(from, 'json'), target);
  await rm(pathOf(from, 'svg'), { force: true });
  await keepFolder(dirname(pathOf(from, 'json')), FOLDER.replace(/[\\/]$/, ''));
  const moved = await saveWireframe({ ...item, id: to });
  // the documents that show it follow
  const { relinkEmbeds } = await import('./documents-store.mjs');
  await relinkEmbeds('wireframe', from, to);
  return moved;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])));
  return nested.flat();
}

