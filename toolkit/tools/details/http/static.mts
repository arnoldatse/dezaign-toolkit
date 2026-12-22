// The files a URL serves: looked up in toolkit/, then in the design's ui/, then in the design (a folder serves its index.html).
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { send } from './wire.mjs';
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

/**
 * @param bases the folders to look in, in order
 */
export function staticFiles(bases: string[]) {
  const resolvePath = async (urlPath: string) => {
    for (const base of bases) {
      const path = await resolveIn(base, urlPath);
      if (path) return path;
    }
    return null;
  };
  return async (response: ServerResponse, pathname: string): Promise<void> => {
    // The toolkit's icon, for the browsers that ask /favicon.ico whatever the page says (unless the design has its own)
    const path = (await resolvePath(pathname)) ?? (pathname === '/favicon.ico' ? await resolvePath('/lib/favicon.svg') : null);
    if (!path) return send(response, 404, 'Not found');
    // read before the answer starts: a file that cannot be read is a 500, never a half answer
    const bytes = await readFile(path);
    response.writeHead(200, { 'content-type': contentType(extname(path)), 'cache-control': 'no-store' });
    response.end(bytes);
  };
}
