// The routes of the local server (the frozen HTTP API of docs/ARCHITECTURE.md): each one reads the request, calls a use case and
// writes the answer; they are grouped in routes/. The files of the design and of the toolkit are served as they are.
import { routeKinds } from './route.mjs';
import { canvasRoutes } from './routes/canvases.mjs';
import { commentRoute } from './routes/comments.mjs';
import { documentRoutes } from './routes/documents.mjs';
import { editRoutes } from './routes/edits.mjs';
import { spaceRoute } from './routes/spaces.mjs';
import { staticFiles } from './static.mjs';
import { urlOf } from './wire.mjs';

/**
 * @param {Awaited<ReturnType<typeof import('../composition.mjs').composeDesign>>} useCases
 * @param {{ content: string, bases: string[] }} folders the absolute design folder, and the folders a URL is looked up in
 * @returns {(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse) => Promise<void>}
 */
export function makeRoutes(useCases, { content, bases }) {
  const kinds = routeKinds(content);
  const files = staticFiles(bases);
  const comments = commentRoute(useCases, kinds);
  const routes = new Map(Object.entries({
    ...editRoutes(useCases, kinds),
    ...canvasRoutes(useCases, kinds),
    ...documentRoutes(useCases, kinds),
    '/__spaces': spaceRoute(useCases, kinds),
  }));

  return async function answer(request, response) {
    const { pathname } = urlOf(request);
    if (pathname.startsWith('/__comments')) return comments(request, response);
    const route = routes.get(pathname);
    if (route) return route(request, response);
    // a malformed percent-escape throws here: 500
    return files(response, decodeURIComponent(pathname));
  };
}
