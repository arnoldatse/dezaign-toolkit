// Pure rules of the folders of the design: the parts that have folders and where they are, what a folder name is, how a path
// sits inside a folder, how design.json keeps the folders of pages and components. No I/O (folders-store.mjs reads and writes).
import { DesignError } from './errors.mjs';

/** The parts with folders: a directory of content/ and a file extension, or the list of design.json they live in. */
export const AREAS = {
  wireframes: { dir: 'ui/wireframes', extension: '.json' },
  diagrams: { dir: 'architecture/diagrams', extension: '.json' },
  documents: { dir: 'documents', extension: '.md' },
  'architecture-docs': { dir: 'architecture/docs', extension: '.md' },
  pages: { design: 'pages' },
  components: { design: 'components' },
};
/** A folder path: kebab-case names separated by /. */
export const FOLDER = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;

/** The area of a part, or an error. */
export function areaOf(name) {
  const area = AREAS[name];
  if (!area) throw new DesignError('folder-area', `Not a part with folders: ${name} (${Object.keys(AREAS).join(', ')})`, { name });
  return area;
}

/** The folder path cleaned (the root, an empty path, is allowed when `root`), or an error. */
export function checkFolder(path, { root = false } = {}) {
  const clean = String(path ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (root && clean === '') return '';
  if (!FOLDER.test(clean)) throw new DesignError('folder-name', `A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): ${path}`, { path });
  return clean;
}

/** Whether a path is the folder or under it. */
export const inside = (path, folder) => path === folder || path.startsWith(`${folder}/`);

/** The paths with every parent folder added, sorted, without duplicates. */
export const withParents = (paths) => [...new Set(paths.filter(Boolean).flatMap((path) => path.split('/').map((x, index, parts) => parts.slice(0, index + 1).join('/'))))].sort();

/** The object of design.json that keeps the folders of a space (the design itself for the shared space). */
export function holderOf(design, space) {
  if (!space) return design;
  const holder = (design.spaces ?? []).find((item) => item.id === space);
  if (!holder) throw new DesignError('space-unknown', `No space ${space}`, { space });
  return holder;
}

/** The pages or components of a space. */
export const entriesOf = (design, kind, space) => (design[kind] ?? []).filter((item) => (item.space ?? '') === space);

/** design.json "folders" keeps only what holds an empty folder: the design changed in place, as text. */
export function designText(design) {
  for (const holder of [design, ...(design.spaces ?? [])]) {
    for (const [name, list] of Object.entries(holder.folders ?? {})) if (!list.length) delete holder.folders[name];
    if (holder.folders && !Object.keys(holder.folders).length) delete holder.folders;
  }
  return `${JSON.stringify(design, null, 2)}\n`;
}

/** The id of an item of a folder tree once the folder `source` becomes `target`. */
export const movedPath = (path, source, target) => (inside(path, source) ? target + path.slice(source.length) : path);

/** The new id of an item moved to a folder (the root: ''), keeping its name. */
export const targetId = (id, folder) => `${folder ? `${folder}/` : ''}${id.split('/').pop()}`;
