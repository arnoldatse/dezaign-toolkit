// Pure rules of the Markdown documents of the design: which paths are documents, how a title is found, how the links of a
// document to its canvases are written again when something moves. No I/O (app/documents reads and writes the files).
import { DesignError } from './errors.mjs';
import { EMBED_FILES, relativePath } from '../../lib/core/markdown.js';
import type { EmbedKind } from '../../lib/core/markdown.js';
import { LAYOUT } from './layout.mjs';

/** The folders of content/ that hold documents. */
export const ROOTS = Object.freeze([LAYOUT.documents, LAYOUT.architectureDocs]);
/** The most characters a document holds. */
export const MAX_LENGTH = 2_000_000;
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The path (with /) of a document, or an error. */
export function checkPath(path: unknown): string {
  const clean = String(path ?? '').replace(/\\/g, '/');
  const root = ROOTS.find((name) => clean.startsWith(`${name}/`));
  const rest = root ? clean.slice(root.length + 1).split('/') : [];
  if (!root || !clean.endsWith('.md') || !rest.length || !rest.every((part) => SEGMENT.test(part) && !part.includes('..'))) {
    throw new DesignError('document-path', `Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`, { path });
  }
  return clean;
}

/** An error unless the root is a documents folder. */
export function checkRoot(root: string) {
  // `as`: widened to ask about any text
  if (!(ROOTS as readonly string[]).includes(root)) throw new DesignError('document-root', `Not a documents folder: ${root}`, { root });
}

/** The UTC day ("YYYY-MM-DD") of a time in milliseconds since 1970. */
export const dayOf = (milliseconds: number) => new Date(milliseconds).toISOString().slice(0, 10);

/** The root a document path is in. */
export const rootOf = (path: string) => (path.startsWith(`${LAYOUT.documents}/`) ? LAYOUT.documents : LAYOUT.architectureDocs);

/** The title of a document: its first heading, else its file name. */
// `!`: split always gives at least one part
export const titleOf = (text: string, path: string) => text.match(/^#\s+(.+?)\s*#*\s*$/m)?.[1] ?? path.split('/').pop()!.replace(/\.md$/, '');

/** The folder of a document inside its root ('' at the root). */
export const folderOf = (path: string, root: string) => path.slice(root.length + 1).split('/').slice(0, -1).join('/');

/** The body to write: a document is at most 2 MB and ends with a newline. */
export function bodyOf(text: unknown) {
  const body = String(text ?? '');
  if (body.length > MAX_LENGTH) throw new DesignError('document-size', 'A document is at most 2 MB');
  return body.endsWith('\n') ? body : `${body}\n`;
}

// ![alt](path "dezaign:kind/id?query") or [alt](path "dezaign:page/id?query"): the path is made again from the id
const EMBED_LINK = /(!?)\[([^\]]*)\]\(([^)\s]+)\s+"dezaign:(diagram|wireframe|page)\/([a-z0-9/-]+)(\?[^"\s]*)?"\)/g;

/**
 * The text with every link to a canvas or a page made again from the document's folder.
 * @param documentPath path of the document relative to content/
 * @param rename the new id of a target that moved, or null
 */
export function relink(text: string, documentPath: string, rename: (kind: EmbedKind, id: string) => string | null = () => null) {
  const folder = documentPath.split('/').slice(0, -1).join('/') || '.';
  // the groups of EMBED_LINK, its kind being one of the three it matches
  return text.replace(EMBED_LINK, (match: string, bang: string, alt: string, path: string, kind: EmbedKind, id: string, query: string = '') => {
    const next = rename(kind, id) ?? id;
    return `${bang}[${alt}](${relativePath(folder, EMBED_FILES[kind](next))} "dezaign:${kind}/${next}${query}")`;
  });
}
