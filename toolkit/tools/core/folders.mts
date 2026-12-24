// Pure rules of the folders of the design: the parts that have folders and where they are, what a folder name is, how a path
// sits inside a folder, how design.json keeps the folders of pages and components. No I/O (app/folders reads and writes).
import { DesignError } from './errors.mjs';
import { LAYOUT, UI_LAYOUT } from './layout.mjs';
import type { FolderPart } from './layout.mjs';
import type { DesignConfig, DesignEntry, Folders } from '../../lib/core/design-config.js';
import { inside } from './tree.mjs';
import { unknownSpaceError } from './spaces-config.mjs';

export { inside };

/** A part with folders: a directory of content/ and its file extension, or a list of design.json. */
export type Area =
  | { readonly dir: string; readonly extension: string; readonly design?: undefined }
  | { readonly design: FolderPart; readonly dir?: undefined; readonly extension?: undefined };

/** The parts with folders: a directory of content/ and a file extension, or the list of design.json they live in. */
export const AREAS = Object.freeze({
  wireframes: Object.freeze({ dir: LAYOUT.wireframes, extension: '.json' }),
  diagrams: Object.freeze({ dir: LAYOUT.diagrams, extension: '.json' }),
  documents: Object.freeze({ dir: LAYOUT.documents, extension: '.md' }),
  'architecture-docs': Object.freeze({ dir: LAYOUT.architectureDocs, extension: '.md' }),
  pages: Object.freeze({ design: UI_LAYOUT.pages }),
  components: Object.freeze({ design: UI_LAYOUT.components }),
} satisfies Record<string, Area>);
/** A folder path: kebab-case names separated by /. */
export const FOLDER = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;

const isArea = (name: unknown): name is keyof typeof AREAS => typeof name === 'string' && Object.hasOwn(AREAS, name);

/** The area of a part, or an error. */
export function areaOf(name: unknown): Area {
  if (!isArea(name)) throw new DesignError('folder-area', `Not a part with folders: ${name} (${Object.keys(AREAS).join(', ')})`, { name });
  return AREAS[name];
}

/** The folder path cleaned (the root, an empty path, is allowed when `root`), or an error. */
export function checkFolder(path: unknown, { root = false } = {}) {
  const clean = String(path ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (root && clean === '') return '';
  if (!FOLDER.test(clean)) throw new DesignError('folder-name', `A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): ${path}`, { path });
  return clean;
}

/** The paths with every parent folder added, sorted, without duplicates. */
export const withParents = (paths: string[]) => [...new Set(paths.filter(Boolean).flatMap((path) => path.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'))))].sort();

/** The object of design.json that keeps the folders of a space (the design itself for the shared space). */
export function holderOf(design: Pick<DesignConfig, 'spaces' | 'folders'>, space: string): { folders?: Folders } {
  if (!space) return design;
  const holder = (design.spaces ?? []).find((item) => item.id === space);
  if (!holder) throw unknownSpaceError(space);
  return holder;
}

/** The pages or components of a space. */
export const entriesOf = (design: Pick<DesignConfig, 'pages' | 'components'>, kind: FolderPart, space: string): DesignEntry[] => (design[kind] ?? []).filter((item) => (item.space ?? '') === space);

/** design.json "folders" keeps only what holds an empty folder: removes the empty lists from the design, in place (0.1.x behavior). */
export function pruneEmptyFolders(design: Pick<DesignConfig, 'spaces' | 'folders'>) {
  for (const holder of [design, ...(design.spaces ?? [])]) {
    // `as`: the parts of Folders, each a list; `!`: there is a part to delete only when "folders" is there
    for (const [name, list] of Object.entries(holder.folders ?? {}) as [keyof Folders, string[]][]) if (!list.length) delete holder.folders![name];
    if (holder.folders && !Object.keys(holder.folders).length) delete holder.folders;
  }
}

/** The text of design.json for a design whose empty folder lists have been removed. */
export const designText = (design: unknown) => `${JSON.stringify(design, null, 2)}\n`;

/** The new id of an item moved to a folder (the root: ''), keeping its name. */
export const targetId = (id: string, folder: string) => `${folder ? `${folder}/` : ''}${id.split('/').pop()}`;
