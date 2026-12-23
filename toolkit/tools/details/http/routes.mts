// The routes of the local server (the frozen HTTP API of docs/ARCHITECTURE.md): each one reads the request, calls a use case and
// writes the answer; they are grouped in routes/. The files of the design and of the toolkit are served as they are; a .js address
// that no file answers is compiled from its .ts source (app/scripts).
import { routeKinds } from './route.mjs';
import { canvasRoutes } from './routes/canvases.mjs';
import { commentRoute } from './routes/comments.mjs';
import { dictionaryAnswer, dictionaryAsked } from './routes/dictionaries.mjs';
import { documentRoutes } from './routes/documents.mjs';
import { editRoutes } from './routes/edits.mjs';
import { spaceRoute } from './routes/spaces.mjs';
import { fileFinder, sendFile, sendScript, staticFinder } from './static.mjs';
import { send, urlOf } from './wire.mjs';
import type { ServerUseCases } from '../composition.mjs';
import type { Route } from './route.mjs';
import type { Answer } from './server.mjs';

/** The absolute design and toolkit folders, the folders a URL is looked up in, and those a served file must stay in (static.mts). */
export interface RouteFolders {
  content: string;
  toolkit: string;
  bases: string[];
  roots: string[];
}

export function makeRoutes(useCases: ServerUseCases, { content, toolkit, bases, roots }: RouteFolders): Answer {
  const kinds = routeKinds(content);
  const find = staticFinder(bases, roots);
  const toolkitFile = fileFinder([toolkit], roots);
  const dictionary = dictionaryAnswer(useCases);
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
    const path = decodeURIComponent(pathname);
    // the toolkit's own file, then the typed texts, then the design's files: a space named `lib` never hides the toolkit's texts
    const asked = dictionaryAsked(path);
    if (asked && !(await toolkitFile(path)) && (await dictionary(response, asked))) return;
    // a file wins over a TypeScript source: a .js that is there is served as it is
    const file = await find(path);
    if (file) return sendFile(response, file);
    const script = await useCases.compileScript.execute({ pathname: path });
    return script === null ? send(response, 404, 'Not found') : sendScript(response, script);
  };
}
