// The folders of the design, managed for themselves (created empty, renamed, deleted, items moved into them), in every
// part of the toolkit. A folder is a path of kebab-case names: client-front-end, mobile/onboarding.
//   wireframes          content/ui/wireframes/<folders>/          (the id of a wireframe holds its folders)
//   diagrams            content/architecture/diagrams/<folders>/  (the id of a diagram holds its folders)
//   documents           content/documents/<folders>/
//   architecture-docs   content/architecture/docs/<folders>/
//   pages, components   design.json: "folder" of each page or component (their files stay flat: their id is also their
//                       CSS block, text key prefix, element name and URL), "folders": { pages: [], components: [] } keeps
//                       the empty ones. A page's folder is a folder of its space (lib/spaces.js): the folders of a space are
//                       its entry's "folders" in design.json "spaces", the shared space's are design.json "folders".
//                       Every function takes the space last (space: '' for the shared one).
// An empty folder on disk holds a .gitkeep, so that git keeps it too. Read and written by the screens through serve.mjs.
//   listFolders(area)                    ['client-front-end', 'mobile', 'mobile/onboarding']
//   createFolder(area, path)
//   renameFolder(area, from, to)         moves everything inside (refuses to overwrite)
//   deleteFolder(area, path)             only an empty one (its empty sub-folders go with it)
//   moveItem(area, id, folder)           { id } its new id (or path, for a document)
//   keepFolder(dir)                      writes a .gitkeep in a folder left empty (the stores call it after a move or a deletion)
//   fillFolder(dir)                      removes the .gitkeep of a folder something is written in (the stores call it)
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { CONTENT } from './paths.mjs';
import { dirname, join } from 'node:path';

const DESIGN = join(CONTENT, 'design.json');
export const AREAS = {
  wireframes: { dir: 'ui/wireframes', extension: '.json' },
  diagrams: { dir: 'architecture/diagrams', extension: '.json' },
  documents: { dir: 'documents', extension: '.md' },
  'architecture-docs': { dir: 'architecture/docs', extension: '.md' },
  pages: { design: 'pages' },
  components: { design: 'components' },
};
const FOLDER = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;

function areaOf(name) {
  const area = AREAS[name];
  if (!area) throw new Error(`Not a part with folders: ${name} (${Object.keys(AREAS).join(', ')})`);
  return area;
}
function checkFolder(path, { root = false } = {}) {
  const clean = String(path ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (root && clean === '') return '';
  if (!FOLDER.test(clean)) throw new Error(`A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): ${path}`);
  return clean;
}
const exists = async (path) => Boolean(await stat(path).catch(() => null));
const inside = (path, folder) => path === folder || path.startsWith(`${folder}/`);

// every folder under a directory, as paths relative to it
async function walkFolders(base, prefix = '') {
  const entries = await readdir(join(base, prefix), { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push(path, ...(await walkFolders(base, path)));
  }
  return out;
}
async function filesUnder(dir, extension) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith(extension));
}

const readDesign = async () => JSON.parse(await readFile(DESIGN, 'utf8'));
const writeDesign = (design) => {
  // "folders" keeps only what holds an empty folder
  for (const holder of [design, ...(design.spaces ?? [])]) {
    for (const [name, list] of Object.entries(holder.folders ?? {})) if (!list.length) delete holder.folders[name];
    if (holder.folders && !Object.keys(holder.folders).length) delete holder.folders;
  }
  return writeFile(DESIGN, `${JSON.stringify(design, null, 2)}\n`, 'utf8');
};
const withParents = (paths) => [...new Set(paths.filter(Boolean).flatMap((path) => path.split('/').map((x, index, parts) => parts.slice(0, index + 1).join('/'))))].sort();

// the object of design.json that keeps a space's folders, and the pages or components of that space
function holderOf(design, space) {
  if (!space) return design;
  const holder = (design.spaces ?? []).find((item) => item.id === space);
  if (!holder) throw new Error(`No space ${space}`);
  return holder;
}
const entriesOf = (design, kind, space) => (design[kind] ?? []).filter((item) => (item.space ?? '') === space);

export async function listFolders(name, space = '') {
  const area = areaOf(name);
  if (area.design) {
    const design = await readDesign();
    return withParents([...(holderOf(design, space).folders?.[area.design] ?? []), ...entriesOf(design, area.design, space).map((item) => item.folder ?? '')]);
  }
  return (await walkFolders(join(CONTENT, area.dir))).filter((path) => FOLDER.test(path));
}

export async function createFolder(name, path, space = '') {
  const area = areaOf(name);
  const folder = checkFolder(path);
  if ((await listFolders(name, space)).includes(folder)) throw new Error(`The folder ${folder} already exists`);
  if (area.design) {
    const design = await readDesign();
    const holder = holderOf(design, space);
    holder.folders = { ...holder.folders, [area.design]: [...new Set([...(holder.folders?.[area.design] ?? []), folder])].sort() };
    await writeDesign(design);
  } else {
    await mkdir(join(CONTENT, area.dir, folder), { recursive: true });
    await keepFolder(join(CONTENT, area.dir, folder));
  }
  return { folder };
}

export async function renameFolder(name, from, to, space = '') {
  const area = areaOf(name);
  const [source, target] = [checkFolder(from), checkFolder(to)];
  if (source === target) return { folder: target };
  if (inside(target, source)) throw new Error(`A folder cannot go into itself: ${source} → ${target}`);
  const folders = await listFolders(name, space);
  if (!folders.includes(source)) throw new Error(`No folder ${source}`);
  if (folders.includes(target)) throw new Error(`The folder ${target} already exists`);
  const moved = (path) => (inside(path, source) ? target + path.slice(source.length) : path);
  if (area.design) {
    const design = await readDesign();
    const holder = holderOf(design, space);
    for (const item of entriesOf(design, area.design, space)) if (item.folder && inside(item.folder, source)) item.folder = moved(item.folder);
    holder.folders = { ...holder.folders, [area.design]: [...new Set((holder.folders?.[area.design] ?? []).map(moved))].sort() };
    await writeDesign(design);
    return { folder: target };
  }
  const base = join(CONTENT, area.dir);
  if (name === 'wireframes' || name === 'diagrams') {
    // their JSON holds their id, and their image is made again: each one moves through its store
    const { moveWireframe } = await import('./wireframes-store.mjs');
    const { moveDiagram } = await import('./diagrams-store.mjs');
    const moveOne = name === 'wireframes' ? moveWireframe : moveDiagram;
    for (const entry of await filesUnder(join(base, source), '.json')) {
      const id = `${source}/${join(entry.parentPath ?? entry.path, entry.name).slice(join(base, source).length + 1).replace(/\\/g, '/').slice(0, -5)}`;
      await moveOne(id, moved(id));
    }
    for (const folder of folders.filter((path) => inside(path, source))) {
      await mkdir(join(base, moved(folder)), { recursive: true });
      await keepFolder(join(base, moved(folder)));
    }
    await rm(join(base, source), { recursive: true, force: true });
  } else {
    await mkdir(dirname(join(base, target)), { recursive: true });
    await rename(join(base, source), join(base, target));
    // the documents of the folder may be deeper or higher now: their links to their canvases follow
    const { fixEmbedPaths } = await import('./documents-store.mjs');
    for (const entry of await filesUnder(join(base, target), '.md')) {
      await fixEmbedPaths(`${area.dir}/${target}/${join(entry.parentPath ?? entry.path, entry.name).slice(join(base, target).length + 1).replace(/\\/g, '/')}`);
    }
  }
  await keepFolder(dirname(join(base, source)), base);
  return { folder: target };
}

export async function deleteFolder(name, path, space = '') {
  const area = areaOf(name);
  const folder = checkFolder(path);
  if (area.design) {
    const design = await readDesign();
    const holder = holderOf(design, space);
    const used = entriesOf(design, area.design, space).filter((item) => item.folder && inside(item.folder, folder));
    if (used.length) throw new Error(`The folder ${folder} is not empty: ${used.map((item) => item.id).join(', ')}`);
    holder.folders = { ...holder.folders, [area.design]: (holder.folders?.[area.design] ?? []).filter((item) => !inside(item, folder)) };
    await writeDesign(design);
    return { folder };
  }
  const dir = join(CONTENT, area.dir, folder);
  if (!(await exists(dir))) throw new Error(`No folder ${folder}`);
  const files = (await readdir(dir, { withFileTypes: true, recursive: true })).filter((entry) => entry.isFile() && entry.name !== '.gitkeep');
  if (files.length) throw new Error(`The folder ${folder} is not empty (${files.length} file(s)): move or delete what it holds first`);
  await rm(dir, { recursive: true, force: true });
  await keepFolder(dirname(dir), join(CONTENT, area.dir));
  return { folder };
}

export async function moveItem(name, id, to, space = '') {
  const area = areaOf(name);
  const folder = checkFolder(to, { root: true });
  if (area.design) {
    const design = await readDesign();
    const holder = holderOf(design, space);
    const item = entriesOf(design, area.design, space).find((entry) => entry.id === id);
    if (!item) throw new Error(`No ${area.design.slice(0, -1)} ${id} in design.json`);
    if (folder) item.folder = folder;
    else delete item.folder;
    if (folder && !(holder.folders?.[area.design] ?? []).includes(folder)) holder.folders = { ...holder.folders, [area.design]: [...(holder.folders?.[area.design] ?? []), folder].sort() };
    await writeDesign(design);
    return { id };
  }
  if (name === 'wireframes' || name === 'diagrams') {
    const target = `${folder ? `${folder}/` : ''}${id.split('/').pop()}`;
    if (target === id) return { id };
    const store = name === 'wireframes' ? await import('./wireframes-store.mjs') : await import('./diagrams-store.mjs');
    await (name === 'wireframes' ? store.moveWireframe : store.moveDiagram)(id, target);
    return { id: target };
  }
  const { moveDocument } = await import('./documents-store.mjs');
  const target = `${area.dir}/${folder ? `${folder}/` : ''}${id.split('/').pop()}`;
  if (target === id) return { id };
  await moveDocument(id, target);
  return { id: target };
}

export async function fillFolder(dir) {
  await rm(join(dir, '.gitkeep'), { force: true });
}

// A folder left empty keeps a .gitkeep (so that git keeps it)
export async function keepFolder(dir, root = null) {
  if (root && dir.replace(/[\\/]$/, '').length <= root.replace(/[\\/]$/, '').length) return;
  const entries = await readdir(dir).catch(() => null);
  if (!entries) return;
  if (!entries.length) await writeFile(join(dir, '.gitkeep'), '', 'utf8');
}
