// The paths of the documents of a screen (`root`: their folder under content/), and the addresses of
// what a document shows.
import { followedId, folderOf } from './folder-tree.js';
import type { FolderChange } from './folder-tree.js';
import { EMBED_FILES, slugOf } from './markdown.js';
import type { Embed, EmbedKind } from './markdown.js';
import { trimPath } from './spaces.js';

export type DocumentsRoot = 'documents' | 'architecture/docs';

/** The area of the folders of a root. */
export const areaOf = (root: DocumentsRoot): 'documents' | 'architecture-docs' => (root === 'documents' ? 'documents' : 'architecture-docs');

/** What follows the root in the path of a document: its folders and its file. */
export const placeOf = (root: DocumentsRoot, path: string): string => path.slice(root.length + 1);

/** The folder of a document under its root: where a new one is proposed. '' at the root, or when there is none of this root. */
export const folderWithin = (root: DocumentsRoot, path: string | undefined): string => (path?.startsWith(`${root}/`) ? folderOf(placeOf(root, path)) : '');

/** A folder as typed for a new document: without the spaces around it nor the slashes at its ends. */
export const typedFolder: (value: string) => string = trimPath;

/** The file of a new document. Each name is a slug of markdown.slugOf: an empty one is "section". */
export const newDocumentPath = (root: DocumentsRoot, folder: string, name: string): string =>
  `${root}/${folder ? `${folder.split('/').map(slugOf).join('/')}/` : ''}${slugOf(name)}.md`;

/** The path a document moves to, as typed in the inspector (not checked: the server does). */
export function moveTarget(root: DocumentsRoot, value: string): string {
  const place = value.trim().replace(/^\/+/, '');
  return `${root}/${place.endsWith('.md') ? place : `${place}.md`}`;
}

/**
 * The new path of the open document when it, or a folder that holds it, has moved; else null. A folder is named under the
 * root, a document by its whole path.
 */
export const followedPath = (root: DocumentsRoot, path: string, { from, to, folder }: FolderChange): string | null =>
  // `!`: a move has both its ends
  from ? followedId(path, folder ? { from: `${root}/${from}`, to: `${root}/${to}`, folder } : { from, to: to! }) : null;

/** The address of a page from its reference, which holds its space (client/web/home). */
export const pageUrlOf = (ref: string): string => `/${EMBED_FILES.page(ref).replace(/^ui\//, '').replace(/index\.html$/, '')}`;

/** Where a canvas shown in a document is edited, or the page it shows. */
export const editorUrlOf = (embed: Pick<Embed, 'kind' | 'id' | 'query'>): string =>
  embed.kind === 'diagram' ? `/architecture/?diagram=${encodeURIComponent(embed.id)}`
  : embed.kind === 'wireframe' ? `/wireframes/?id=${encodeURIComponent(embed.id)}`
  : `${pageUrlOf(embed.id)}${embed.query}`;

/** The address of the image of a diagram or a wireframe. */
export const imageUrlOf = (kind: Exclude<EmbedKind, 'page'>, id: string): string => `/${EMBED_FILES[kind](id).replace(/^ui\//, '')}`;
