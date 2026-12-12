// Static server of the design folder, on the loopback only. No dependency.
//   npm run serve [-- --port 4400]      (default 4300) then open http://localhost:4300/
//   The port: --port 4400, --port=4400, -p 4400 or a bare 4400; else the PORT environment variable; else 4300.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OWNER, addComment, deleteComment, editComment, readComments, setStatus } from './comments-store.mjs';
import { setDeclaration } from './styles-store.mjs';
import { createTheme, setApplicationTheme, setToken } from './themes-store.mjs';
import { readText, setText } from './texts-store.mjs';
import { deleteWireframe, listWireframes, moveWireframe, readWireframe, saveWireframe } from './wireframes-store.mjs';
import { deleteDiagram, listDiagrams, listShapes, moveDiagram, readDiagram, saveDiagram } from './diagrams-store.mjs';
import { deleteDocument, listDocuments, moveDocument, readDocument, writeDocument } from './documents-store.mjs';
import { createFolder, deleteFolder, listFolders, moveItem, renameFolder } from './folders-store.mjs';
import { createSpace, createSpec, deleteSpace, describeSpaces, moveEntry, renameSpace, updateSpace } from './spaces-store.mjs';

import { ARCHITECTURE, CONTENT, DOCUMENTS, ROOT, TOOLKIT, UI } from './paths.mjs';
// The design lives in content/ (tools/paths.mjs: design/ when the toolkit is installed as a package): design.json and
// comments.json at its root (the whole project), the UI design in content/ui/ (pages, components, tokens, texts, wireframes, journal), the architecture in content/architecture/
// (diagrams, shapes, documents), the documents in content/documents/ (features, plans…). The toolkit around it is in
// toolkit/. A URL is looked up in toolkit/, then in content/ui/, then in content/: /lib/runtime.js serves
// toolkit/lib/runtime.js, /pages/home/ serves content/ui/pages/home/, /documents/x.md serves content/documents/x.md.
// The spaces of the UI design are folders of content/ui/ (lib/spaces.js): /client/web/pages/home/ serves
// content/ui/client/web/pages/home/.
// Copying content/ into another toolkit moves the whole design; replacing toolkit/ updates the toolkit without touching it.
export { ARCHITECTURE, CONTENT, DOCUMENTS, ROOT, TOOLKIT, UI };
// The pictures made by npm run shoot sit at the root of the part they show, always in a screenshots/ folder, so that one
// rule ignores them all in git (content/*/screenshots/*): content/ui/screenshots/ (pages, components, spec, wireframes),
// content/architecture/screenshots/ (diagrams). /screenshots/pages/home/… serves content/ui/screenshots/pages/home/….
export const SHOTS = { pages: join(UI, 'screenshots'), components: join(UI, 'screenshots'), spec: join(UI, 'screenshots'), wireframes: join(UI, 'screenshots'), diagrams: join(CONTENT, 'architecture', 'screenshots') };

const TYPES = {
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

export function startServer(port = 4300) {
  const server = createServer((request, response) => {
    answer(request, response).catch(() => send(response, 500, 'Server error'));
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}

async function answer(request, response) {
  if (new URL(request.url, 'http://localhost').pathname.startsWith('/__comments')) return answerComments(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__styles') return answerStyles(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__themes') return answerThemes(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__texts') return answerTexts(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__wireframes') return answerWireframes(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__diagrams') return answerDiagrams(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__documents') return answerDocuments(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__folders') return answerFolders(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__spaces') return answerSpaces(request, response);
  if (new URL(request.url, 'http://localhost').pathname === '/__shapes') return json(response, 200, [...(await listShapes()).values()]);
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  // The toolkit's icon, for the browsers that ask /favicon.ico whatever the page says (unless the design has its own)
  const path = (await resolvePath(pathname)) ?? (pathname === '/favicon.ico' ? await resolvePath('/lib/favicon.svg') : null);
  if (!path) return send(response, 404, 'Not found');
  response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  response.end(await readFile(path));
}

async function resolvePath(urlPath) {
  return (await resolveIn(TOOLKIT, urlPath)) ?? (await resolveIn(UI, urlPath)) ?? resolveIn(CONTENT, urlPath);
}

async function resolveIn(base, urlPath) {
  const path = normalize(join(base, urlPath));
  if (path !== base && !path.startsWith(base + sep)) return null;
  const info = await stat(path).catch(() => null);
  if (!info) return null;
  if (!info.isDirectory()) return path;
  const index = join(path, 'index.html');
  return (await stat(index).catch(() => null)) ? index : null;
}

// The review comments (comments-store.mjs): GET the list, POST a new one, PATCH /__comments/C-001 { status, note } or { body }
// (the text, while open), DELETE /__comments/C-001 (with a JSON body {}).
// Writes are accepted only from the design's own pages (same origin), so another site cannot write through the browser.
async function answerComments(request, response) {
  if (request.method === 'GET') return json(response, 200, await readComments());
  const origin = request.headers.origin;
  if (!origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    if (request.method === 'POST') return json(response, 201, await addComment(input));
    const id = new URL(request.url, 'http://localhost').pathname.split('/')[2];
    if (request.method === 'PATCH' && id && typeof input.body === 'string') return json(response, 200, await editComment(id, input.body));
    if (request.method === 'PATCH' && id) return json(response, 200, await setStatus(id, input.status, { by: OWNER, note: input.note }));
    if (request.method === 'DELETE' && id) return json(response, 200, await deleteComment(id));
    return send(response, 405, 'Method not allowed');
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The Edit mode (lib/editor.js): PATCH /__styles { file, selector, property, value } writes one declaration (styles-store.mjs).
async function answerStyles(request, response) {
  const origin = request.headers.origin;
  if (request.method !== 'PATCH' || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    return json(response, 200, await setDeclaration(input));
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The Edit mode's texts (lib/editor.js): GET /__texts?key=<key> reads a text in every language with the files that use it;
// PATCH /__texts { lang, key, value } writes one (texts-store.mjs). Writes from the design's own pages only.
async function answerTexts(request, response) {
  if (request.method === 'GET') {
    try {
      const query = new URL(request.url, 'http://localhost').searchParams;
      return json(response, 200, await readText(query.get('key'), query.get('space') ?? ''));
    } catch (error) {
      return send(response, 404, error.message);
    }
  }
  const origin = request.headers.origin;
  if (request.method !== 'PATCH' || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    return json(response, 200, await setText(input));
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The wireframe editor (/wireframes/): GET /__wireframes lists them, GET ?id=<id> reads one; PUT { wireframe } saves it
// (its JSON and its SVG image); POST { from, to } moves it (an id holds its folders); DELETE { id } removes it (wireframes-store.mjs). Writes from the design's own pages only.
async function answerWireframes(request, response) {
  if (request.method === 'GET') {
    const id = new URL(request.url, 'http://localhost').searchParams.get('id');
    try {
      return json(response, 200, id ? await readWireframe(id) : await listWireframes());
    } catch (error) {
      return send(response, 404, error.message);
    }
  }
  const origin = request.headers.origin;
  if (!['PUT', 'POST', 'DELETE'].includes(request.method) || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    if (request.method === 'POST') return json(response, 200, await moveWireframe(input.from, input.to));
    return json(response, 200, request.method === 'PUT' ? await saveWireframe(input.wireframe) : await deleteWireframe(input.id));
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The diagram editor (/architecture/): GET /__diagrams lists them, GET ?id=<id> reads one; PUT { diagram } saves it (its
// JSON and its SVG image); POST { from, to } moves it (an id holds its folders); DELETE { id } removes it (diagrams-store.mjs). GET /__shapes: every shape, base and project.
async function answerDiagrams(request, response) {
  if (request.method === 'GET') {
    const id = new URL(request.url, 'http://localhost').searchParams.get('id');
    try {
      return json(response, 200, id ? await readDiagram(id) : await listDiagrams());
    } catch (error) {
      return send(response, 404, error.message);
    }
  }
  const origin = request.headers.origin;
  if (!['PUT', 'POST', 'DELETE'].includes(request.method) || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    if (request.method === 'POST') return json(response, 200, await moveDiagram(input.from, input.to));
    return json(response, 200, request.method === 'PUT' ? await saveDiagram(input.diagram) : await deleteDiagram(input.id));
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The documents (documents-store.mjs): GET /__documents?root=documents | architecture/docs lists them, GET ?path=<path>
// reads one; PUT { path, text, create } writes one; POST { from, to } moves one; DELETE { path } removes one.
async function answerDocuments(request, response) {
  if (request.method === 'GET') {
    const query = new URL(request.url, 'http://localhost').searchParams;
    try {
      return json(response, 200, query.get('path') ? await readDocument(query.get('path')) : await listDocuments(query.get('root') ?? 'documents'));
    } catch (error) {
      return send(response, 404, error.message);
    }
  }
  const origin = request.headers.origin;
  if (!['PUT', 'POST', 'DELETE'].includes(request.method) || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    if (request.method === 'PUT') return json(response, 200, await writeDocument(input.path, input.text, { create: Boolean(input.create) }));
    if (request.method === 'POST') return json(response, 200, await moveDocument(input.from, input.to));
    return json(response, 200, await deleteDocument(input.path));
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The folders of every part (folders-store.mjs): GET /__folders?area=<wireframes|diagrams|documents|architecture-docs|pages|
// components> lists them; POST { area, action: create | rename | delete | move, path, to, id } changes them. Same origin only.
async function answerFolders(request, response) {
  if (request.method === 'GET') {
    try {
      const query = new URL(request.url, 'http://localhost').searchParams;
      return json(response, 200, await listFolders(query.get('area'), query.get('space') ?? ''));
    } catch (error) {
      return send(response, 404, error.message);
    }
  }
  const origin = request.headers.origin;
  if (request.method !== 'POST' || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    const { area, action, path, to, id, space = '' } = input;
    if (action === 'create') return json(response, 200, await createFolder(area, path, space));
    if (action === 'rename') return json(response, 200, await renameFolder(area, path, to, space));
    if (action === 'delete') return json(response, 200, await deleteFolder(area, path, space));
    if (action === 'move') return json(response, 200, await moveItem(area, id, to, space));
    return send(response, 400, `Unknown action: ${action}`);
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The spaces of the UI design (spaces-store.mjs, lib/spaces.js): GET /__spaces describes them (the files each one has,
// that the runtime loads); POST { action: create | update | rename | delete | spec | move, … } changes them. Same origin only.
async function answerSpaces(request, response) {
  if (request.method === 'GET') return json(response, 200, await describeSpaces());
  const origin = request.headers.origin;
  if (request.method !== 'POST' || !origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    if (input.action === 'create') return json(response, 200, await createSpace(input));
    if (input.action === 'update') return json(response, 200, await updateSpace(input));
    if (input.action === 'rename') return json(response, 200, await renameSpace(input.id, input.to));
    if (input.action === 'delete') return json(response, 200, await deleteSpace(input.id));
    if (input.action === 'spec') return json(response, 200, await createSpec(input.id));
    if (input.action === 'move') return json(response, 200, await moveEntry(input));
    return send(response, 400, `Unknown action: ${input.action}`);
  } catch (error) {
    return send(response, 400, error.message);
  }
}

// The themes page: PATCH /__themes { theme, name, value } sets a token; POST { id, title, from } copies a theme;
// PUT { id } makes it the theme of the application (themes-store.mjs). Same origin only.
async function answerThemes(request, response) {
  const origin = request.headers.origin;
  if (!origin || new URL(origin).host !== request.headers.host || !request.headers['content-type']?.startsWith('application/json')) {
    return send(response, 403, 'Forbidden');
  }
  const input = await readJson(request);
  if (!input) return send(response, 400, 'Bad request');
  try {
    if (request.method === 'PATCH') return json(response, 200, await setToken(input));
    if (request.method === 'POST') return json(response, 201, await createTheme(input));
    if (request.method === 'PUT') return json(response, 200, await setApplicationTheme(input));
    return send(response, 405, 'Method not allowed');
  } catch (error) {
    return send(response, 400, error.message);
  }
}

function readJson(request) {
  return new Promise((done) => {
    let data = '';
    request.on('data', (chunk) => {
      data += chunk;
      if (data.length > 20000) request.destroy();
    });
    request.on('end', () => {
      try {
        done(JSON.parse(data));
      } catch {
        done(null);
      }
    });
    request.on('error', () => done(null));
  });
}

function json(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(value));
}

function send(response, status, text) {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(text);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = portAsked(process.argv.slice(2), process.env.PORT);
  if (port === null) {
    console.error('The port must be a whole number from 1 to 65535: npm run serve -- --port 4400');
    process.exit(1);
  }
  await startServer(port).catch((error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already used: choose another one (npm run serve -- --port ${port + 1})` : `Cannot serve on port ${port}: ${error.message}`);
    process.exit(1);
  });
  console.log(`Design served on http://localhost:${port}/ (the board; the comments are /comments/, the preferences /preferences/)`);
}

// The port asked on the command line (--port 4400, --port=4400, -p 4400, or a bare 4400), else in PORT, else 4300; null when invalid
function portAsked(args, environment) {
  let value;
  args.forEach((arg, index) => {
    if (arg === '--port' || arg === '-p') value = args[index + 1];
    else if (arg.startsWith('--port=')) value = arg.slice('--port='.length);
    else if (/^\d+$/.test(arg) && args[index - 1] !== '--port' && args[index - 1] !== '-p') value = arg;
  });
  value ??= environment || '4300';
  const port = Number(value);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}
