// The files a URL serves: looked up in toolkit/, then in the design's ui/, then in the design (a folder serves its index.html).
// A file a link leads to outside the toolkit and the design is not there, nor is a private file (core isPrivateName), which may
// hold a secret.
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { isPrivateName } from '../../core/layout.mjs';
import { leadsOutside, segmentsBelow } from '../fs/links.mjs';
import type { ServerResponse } from 'node:http';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const contentType = (extension: string) => TYPES[extension] ?? 'application/octet-stream';

async function resolveIn(base: string, urlPath: string) {
  const path = normalize(join(base, urlPath));
  if (path !== base && !path.startsWith(base + sep)) return null;
  const info = await stat(path).catch(() => null);
  if (!info) return null;
  if (!info.isDirectory()) return path;
  const index = join(path, 'index.html');
  return (await stat(index).catch(() => null)) ? index : null;
}

// Told by the real name of the file, below each root it is in: the asked name may be that of a link, or a short name of Windows
// (`DEZAIG~1`); following the links (links.mts) gives the name as the disk holds it
async function isPrivate(roots: string[], path: string) {
  const below = await Promise.all(roots.map((root) => segmentsBelow(root, path)));
  return below.some((segments) => segments?.some(isPrivateName));
}

/**
 * The file a URL path names, null when there is none.
 * @param bases the folders to look in, in order
 * @param roots the folders a file must stay in once its links are followed: apart from the bases, so that a base that is itself
 *   a link (the design's ui/) does not make what it leads to part of the design
 */
export function fileFinder(bases: string[], roots: string[]) {
  // against every root: a link from ui/ to elsewhere in the design stays served
  const isInARoot = async (path: string) => (await Promise.all(roots.map((root) => leadsOutside(root, path)))).includes(false);
  return async (urlPath: string) => {
    for (const base of bases) {
      const path = await resolveIn(base, urlPath);
      if (path && (await isInARoot(path)) && !(await isPrivate(roots, path))) return path;
    }
    return null;
  };
}

/** The static file a URL path asks, null when there is none (the folders: see fileFinder). */
export function staticFinder(bases: string[], roots: string[]) {
  const resolvePath = fileFinder(bases, roots);
  // The toolkit's icon, for the browsers that ask /favicon.ico whatever the page says (unless the design has its own)
  return async (pathname: string) => (await resolvePath(pathname)) ?? (pathname === '/favicon.ico' ? await resolvePath('/lib/favicon.svg') : null);
}

// no-store: a file of the design changes while the server runs
function answerWith(response: ServerResponse, extension: string, content: Buffer | string) {
  response.writeHead(200, { 'content-type': contentType(extension), 'cache-control': 'no-store' });
  response.end(content);
}

/** Answers with a file found (staticFinder). */
export async function sendFile(response: ServerResponse, path: string): Promise<void> {
  // read before the answer starts: a file that cannot be read is a 500, never a half answer
  answerWith(response, extname(path), await readFile(path));
}

/** Answers with a script that is not a file (compiled from its TypeScript source). */
export const sendScript = (response: ServerResponse, code: string) => answerWith(response, '.js', code);
