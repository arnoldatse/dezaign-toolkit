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
import type { UseCases } from '../composition.mjs';
import type { Route } from './route.mjs';
import type { Answer } from './server.mjs';

/** The absolute design folder, the folders a URL is looked up in, and those a served file must stay in (static.mts). */
export interface RouteFolders {
  content: string;
  bases: string[];
  roots: string[];
}

export function makeRoutes(useCases: UseCases, { content, bases, roots }: RouteFolders): Answer {
  const kinds = routeKinds(content);
  const files = staticFiles(bases, roots);
  const comments = commentRoute(useCases, kinds);
  const routes = new Map(Object.entries<Route>({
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
