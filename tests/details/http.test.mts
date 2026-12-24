// The composition root and the routes in the process: what tests/e2e/http-api.test.mts does not reach (the system texts of the
// files that are not there, the owner read once, the start-up failures, the bounds of the static files, the links of a folder).
// Every test works on a copy of the example design.
import test, { describe, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeDesign, composeServer, readOwner } from '../../dist/toolkit/tools/details/composition.mjs';
import { errorText } from '../../dist/toolkit/tools/details/error-text.mjs';
import { routeKinds } from '../../dist/toolkit/tools/details/http/route.mjs';
import { makeRoutes } from '../../dist/toolkit/tools/details/http/routes.mjs';
import { listen } from '../../dist/toolkit/tools/details/http/server.mjs';
import { json, readJson } from '../../dist/toolkit/tools/details/http/wire.mjs';
import { DesignError, fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';
import { makeDesignCopy, send } from '../e2e/helpers/design-fixture.mts';
import type { HttpAnswer } from '../e2e/helpers/design-fixture.mts';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import type { ServerUseCases } from '../../dist/toolkit/tools/details/composition.mjs';

const TOOLKIT = fileURLToPath(new URL('../../dist/toolkit', import.meta.url));

async function close(server: Server) {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
}

// `under`: a folder the design is moved into, beside where its copy was
async function served(prepare: (content: string) => void = () => {}, under = '') {
  const copy = makeDesignCopy();
  let content = copy.dir;
  if (under) {
    content = join(copy.dir, '..', under, 'content');
    mkdirSync(join(content, '..'), { recursive: true });
    renameSync(copy.dir, content);
  }
  prepare(content);
  const { answer, close: stopCompiler } = (await composeServer({ content, toolkit: TOOLKIT })).openAnswer();
  const server = await listen(answer, 0);
  // a server that listens on a TCP port has an address object
  const port = (server.address() as AddressInfo).port;
  return {
    content,
    port,
    send: (method: string, path: string, body?: string | object) => send(port, method, path, { body }),
    stop: async () => {
      await close(server);
      await stopCompiler();
      copy.cleanup();
    },
  };
}
type Served = Awaited<ReturnType<typeof served>>;
const answered = async (response: HttpAnswer | Promise<HttpAnswer>) => ({ status: (await response).status, text: (await response).text });

describe('the owner of the comments', () => {
  let dir: string;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'dezaign-owner-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('design.json "owner", "owner" when it cannot be read, and a text that is not JSON is thrown', async () => {
    assert.equal(await readOwner(dir), 'owner');
    // node refuses a path with a NUL: a portable failure of the read that is not "nothing there"
    assert.equal(await readOwner('a\u0000b'), 'owner');
    mkdirSync(join(dir, 'design.json'));
    assert.equal(await readOwner(dir), 'owner');
    rmSync(join(dir, 'design.json'), { recursive: true });
    writeFileSync(join(dir, 'design.json'), '{ "owner": " Ana " }');
    assert.equal(await readOwner(dir), 'Ana');
    writeFileSync(join(dir, 'design.json'), 'oops');
    const damaged = { code: 'file-not-json', message: 'design.json is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.', params: { path: 'design.json' } };
    await assert.rejects(readOwner(dir), damaged);
    await assert.rejects(composeDesign({ content: dir, toolkit: TOOLKIT }), damaged);
  });

  test('is read once: a later change does not change it', async () => {
    const toolkit = await served();
    try {
      writeFileSync(join(toolkit.content, 'design.json'), '{ "owner": "Later" }');
      const comment = await toolkit.send('POST', '/__comments', { body: 'x', page: '/a' });
      // `!`: a new comment has one entry of history
      assert.equal((comment.data as Comment).history[0]!.by, 'Your name');
    } finally {
      await toolkit.stop();
    }
  });
});

describe('the text of a file that is not there', () => {
  let toolkit: Served;
  before(async () => {
    toolkit = await served((dir) => {
      mkdirSync(join(dir, 'documents', 'folder.md'), { recursive: true });
    });
  });
  after(() => toolkit.stop());

  const at = (...parts: string[]) => join(toolkit.content, ...parts);

  test('a document that is a folder: the system text of reading a folder', async () => {
    assert.deepEqual(await answered(toolkit.send('GET', '/__documents?path=documents/folder.md')), { status: 404, text: 'EISDIR: illegal operation on a directory, read' });
  });

  test('a moved document that is not there: the text of the rename of 0.1.x, both paths', async () => {
    const response = await toolkit.send('POST', '/__documents', { from: 'documents/zz.md', to: 'documents/new/yy.md' });
    assert.deepEqual(await answered(response), { status: 400, text: `ENOENT: no such file or directory, rename '${at('documents', 'zz.md')}' -> '${at('documents', 'new', 'yy.md')}'` });
  });

  test('the same for a document written with backslashes and for one moved into a folder', async () => {
    const written = await toolkit.send('POST', '/__documents', { from: 'documents\\zz.md', to: 'documents\\yy.md' });
    assert.equal(written.text, `ENOENT: no such file or directory, rename '${at('documents', 'zz.md')}' -> '${at('documents', 'yy.md')}'`);
    const moved = await toolkit.send('POST', '/__folders', { area: 'documents', action: 'move', id: 'documents/zz.md', to: 'features' });
    assert.deepEqual(await answered(moved), { status: 400, text: `ENOENT: no such file or directory, rename '${at('documents', 'zz.md')}' -> '${at('documents', 'features', 'zz.md')}'` });
    const docs = await toolkit.send('POST', '/__folders', { area: 'architecture-docs', action: 'move', id: 'architecture/docs/zz.md', to: 'a' });
    assert.equal(docs.text, `ENOENT: no such file or directory, rename '${at('architecture', 'docs', 'zz.md')}' -> '${at('architecture', 'docs', 'a', 'zz.md')}'`);
  });

  test('a wireframe moved into a folder that is not there is read first: the text of the read', async () => {
    const response = await toolkit.send('POST', '/__folders', { area: 'wireframes', action: 'move', id: 'zz', to: 'a' });
    assert.deepEqual(await answered(response), { status: 400, text: `ENOENT: no such file or directory, open '${at('ui', 'wireframes', 'zz.json')}'` });
  });

  test('errors that are not a missing file keep their own text; one that reads well keeps it too', async () => {
    const rule = new DesignError('x', 'a rule', {});
    assert.equal(await errorText(toolkit.content, rule), 'a rule');
    assert.equal(await errorText(toolkit.content, new Error('plain')), 'plain');
    assert.equal(await errorText(toolkit.content, fileMissingError('design.json')), 'No such file: design.json');
  });

  test('a missing file outside the design folder says its own absolute path (params.file)', async () => {
    const file = join(toolkit.content, '..', 'elsewhere', 'design', 'content', 'ui', 'x.md');
    assert.equal(await errorText(toolkit.content, fileMissingError('design/content/ui/x.md', { file })), `ENOENT: no such file or directory, open '${file}'`);
  });

  test('only a missing file of a move says the rename: a missing file alone says the read', async () => {
    assert.equal(await errorText(toolkit.content, fileMissingError('documents/other.md')), `ENOENT: no such file or directory, open '${at('documents', 'other.md')}'`);
    assert.equal(await errorText(toolkit.content, fileMissingError('documents/zz.md', { to: 'documents/yy.md' })), `ENOENT: no such file or directory, rename '${at('documents', 'zz.md')}' -> '${at('documents', 'yy.md')}'`);
  });

  test('a missing document moved to the root folder is the rename text too', async () => {
    const response = await toolkit.send('POST', '/__folders', { area: 'documents', action: 'move', id: 'documents/features/zz.md', to: '' });
    assert.deepEqual(await answered(response), { status: 400, text: `ENOENT: no such file or directory, rename '${at('documents', 'features', 'zz.md')}' -> '${at('documents', 'zz.md')}'` });
  });
});

describe('the routes in the process', () => {
  let toolkit: Served;
  before(async () => { toolkit = await served(); });
  after(() => toolkit.stop());

  test('the shapes are listed; a method a route does not know is 405', async () => {
    assert.equal(((await toolkit.send('GET', '/__shapes')).data as unknown[]).length, 15);
    assert.deepEqual(await answered(toolkit.send('DELETE', '/__themes', {})), { status: 405, text: 'Method not allowed' });
  });

  test('the server listens on the loopback only', async () => {
    const server = await listen(async () => {}, 0);
    try {
      assert.equal((server.address() as AddressInfo).address, '127.0.0.1');
    } finally {
      await close(server);
    }
  });

  test('the server refuses a port in use', async () => {
    await assert.rejects(listen(async () => {}, toolkit.port), { code: 'EADDRINUSE' });
  });

  test('a route that throws outside its handlers is 500', async () => {
    const failing = await listen(async () => { throw new Error('boom'); }, 0);
    try {
      assert.deepEqual(await answered(send((failing.address() as AddressInfo).port, 'GET', '/')), { status: 500, text: 'Server error' });
    } finally {
      await close(failing);
    }
  });

  test('a route that fails after its answer started closes the connection, and the server goes on', async () => {
    let calls = 0;
    const server = await listen(async (_request, response) => {
      calls += 1;
      if (calls > 1) return json(response, 200, { calls });
      response.writeHead(200, { 'content-type': 'text/plain' });
      throw new Error('boom');
    }, 0);
    try {
      await assert.rejects(send((server.address() as AddressInfo).port, 'GET', '/'), { code: 'ECONNRESET' });
      assert.deepEqual((await send((server.address() as AddressInfo).port, 'GET', '/')).data, { calls: 2 });
    } finally {
      await close(server);
    }
  });

  test('every failure of the action of a route is answered with its text, a defect too: 400 on a write, 404 on a read', async () => {
    const { read, write } = routeKinds('unused');
    const boom = async () => { throw new TypeError('x is not a function'); };
    const server = await listen((request, response) => (request.method === 'GET' ? read(response, boom) : write(request, response, null, boom)), 0);
    try {
      assert.deepEqual(await answered(send((server.address() as AddressInfo).port, 'GET', '/')), { status: 404, text: 'x is not a function' });
      assert.deepEqual(await answered(send((server.address() as AddressInfo).port, 'POST', '/', { body: {} })), { status: 400, text: 'x is not a function' });
    } finally {
      await close(server);
    }
  });
});

/** A server that answers the body it read, and keeps every body read. */
async function echo() {
  const bodies: unknown[] = [];
  let waiting: () => unknown = () => {};
  const server = await listen(async (request, response) => {
    const body = await readJson(request);
    bodies.push(body);
    waiting();
    json(response, 200, body);
  }, 0);
  const read = (count: number) => new Promise<unknown[]>((done) => {
    waiting = () => bodies.length >= count && done(bodies);
    waiting();
  });
  // a server that listens on a TCP port has an address object
  return { server, port: (server.address() as AddressInfo).port, read };
}

/** A raw request whose body is written in the given pieces; gives the socket and all it answers. */
async function rawPost(port: number, length: number, pieces: (string | Buffer)[]) {
  const socket = connect(port, '127.0.0.1');
  let answer = '';
  socket.on('data', (chunk) => { answer += chunk; });
  const closed = new Promise<string>((done) => socket.once('close', () => done(answer)));
  socket.on('error', () => {});
  await new Promise((done) => socket.once('connect', done));
  socket.write(`POST / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\nContent-Length: ${length}\r\n\r\n`);
  for (const piece of pieces) {
    await new Promise((done) => setTimeout(done, 30));
    socket.write(piece);
  }
  return { socket, closed };
}

describe('the body of a request', () => {
  test('a character cut between two chunks stays one character', async () => {
    const { server, port, read } = await echo();
    try {
      const bytes = Buffer.from('{"t":"é 😀"}');
      // inside the two bytes of é, then inside the four of the emoji
      const [first, second] = [bytes.indexOf(0xc3) + 1, bytes.indexOf(0xf0) + 2];
      const request = await rawPost(port, bytes.length, [bytes.subarray(0, first), bytes.subarray(first, second), bytes.subarray(second)]);
      assert.deepEqual(await read(1), [{ t: 'é 😀' }]);
      await request.closed;
    } finally {
      await close(server);
    }
  });

  test('a body too long, or a client that stops in the middle, is read as nothing, and the server goes on', async () => {
    const { server, port, read } = await echo();
    try {
      await assert.rejects(send(port, 'POST', '/', { body: `"${'a'.repeat(20000)}"` }), { code: /ECONNRESET|EPIPE/ });
      assert.deepEqual(await read(1), [null]);
      const stopped = await rawPost(port, 100, ['{"a":']);
      stopped.socket.destroy();
      assert.deepEqual(await read(2), [null, null]);
      assert.deepEqual((await send(port, 'POST', '/', { body: { a: 1 } })).data, { a: 1 });
    } finally {
      await close(server);
    }
  });
});

describe('a path cannot leave the folders that are served', () => {
  let toolkit: Served;
  before(async () => {
    toolkit = await served((dir) => {
      // files that exist, so that only the guard can refuse them: next to the design, and in a folder whose name starts like it
      writeFileSync(join(dir, '..', 'secret.txt'), 'secret');
      mkdirSync(join(dir, '..', 'content-old'));
      writeFileSync(join(dir, '..', 'content-old', 'x.txt'), 'old');
      writeFileSync(join(dir, 'inside.txt'), 'inside');
    });
  });
  after(() => toolkit.stop());

  test('a file inside is served; the same names outside are 404', async () => {
    assert.deepEqual(await answered(toolkit.send('GET', '/inside.txt')), { status: 200, text: 'inside' });
    const paths = ['/..%2fsecret.txt', '/..%2f..%2fsecret.txt', '/..%2fcontent-old/x.txt', '/..%2fpackage.json'];
    if (process.platform === 'win32') paths.push('/..%5csecret.txt');
    for (const path of paths) assert.deepEqual([path, await answered(toolkit.send('GET', path))], [path, { status: 404, text: 'Not found' }]);
  });

  test('a file that cannot be read is 500, and the server goes on', async () => {
    mkdirSync(join(toolkit.content, 'bad', 'index.html'), { recursive: true });
    assert.deepEqual(await answered(toolkit.send('GET', '/bad/')), { status: 500, text: 'Server error' });
    assert.equal((await toolkit.send('GET', '/inside.txt')).status, 200);
  });
});

describe('a private file is never served', () => {
  const SECRET = '{"https://git.example.test":{"token":"tok-invented-http"}}';
  const NOT_FOUND = { status: 404, text: 'Not found' };
  let toolkit: Served;
  before(async () => {
    toolkit = await served((dir) => {
      writeFileSync(join(dir, '.dezaign-credentials'), SECRET);
      writeFileSync(join(dir, 'ui', '.Dezaign-Other'), SECRET);
      mkdirSync(join(dir, '.dezaign-folder'));
      writeFileSync(join(dir, '.dezaign-folder', 'index.html'), SECRET);
      // a public name that leads to a private one: a junction to a folder on Windows, a link to the file elsewhere
      if (process.platform === 'win32') symlinkSync(join(dir, '.dezaign-folder'), join(dir, 'public'), 'junction');
      else symlinkSync(join(dir, '.dezaign-credentials'), join(dir, 'public'));
      writeFileSync(join(dir, 'dezaign-credentials'), 'not private');
      const script = 'export const invented = 1;\n';
      writeFileSync(join(dir, 'ui', '.dezaign-x.ts'), script);
      mkdirSync(join(dir, 'ui', '.dezaign-d'));
      writeFileSync(join(dir, 'ui', '.dezaign-d', 'a.ts'), script);
      writeFileSync(join(dir, 'ui', 'neighbor.ts'), script);
      symlinkSync(join(dir, 'ui', '.dezaign-d'), join(dir, 'ui', 'linked'), 'junction');
      mkdirSync(join(dir, 'documents', '.dezaign-n'), { recursive: true });
      writeFileSync(join(dir, 'documents', '.dezaign-m.md'), '# secret\n');
      writeFileSync(join(dir, 'documents', '.dezaign-n', 'a.md'), '# secret\n');
      writeFileSync(join(dir, 'documents', 'shown.md'), '# Shown\n');
      for (const level of ['.dezaign-t', '.Dezaign-U', 'shown-space']) {
        mkdirSync(join(dir, 'ui', level, 'i18n'), { recursive: true });
        writeFileSync(join(dir, 'ui', level, 'i18n', 'keys.ts'), "export const StringKeys = {\n  'x.a': 'x.a',\n} as const;\n\nexport type StringsType = Record<keyof typeof StringKeys, string>;\n");
        writeFileSync(join(dir, 'ui', level, 'i18n', 'en.ts'), "import type { StringsType } from './keys.js';\n\nconst en: StringsType = {\n  'x.a': 'invented',\n};\n\nexport default en;\n");
      }
      mkdirSync(join(dir, 'ui', 'styles'), { recursive: true });
      mkdirSync(join(dir, 'ui', 'tokens', 'themes'), { recursive: true });
      writeFileSync(join(dir, 'ui', 'styles', 'shown.css'), '');
      writeFileSync(join(dir, 'ui', 'styles', '.Dezaign-s.css'), '');
      writeFileSync(join(dir, 'ui', 'tokens', 'themes', '.dezaign-t.css'), '');
    });
  });
  after(() => toolkit.stop());

  test('by its name, in any case, in ui/, in a private folder; a name that only looks like it is served', async () => {
    assert.deepEqual(await answered(toolkit.send('GET', '/dezaign-credentials')), { status: 200, text: 'not private' });
    for (const path of ['/.dezaign-credentials', '/%2edezaign-credentials', '/.DEZAIGN-CREDENTIALS', '/.Dezaign-Other', '/.dezaign-folder/', '/.dezaign-folder/index.html']) {
      assert.deepEqual([path, await answered(toolkit.send('GET', path))], [path, NOT_FOUND]);
    }
  });

  test('through a link of another name', async () => {
    const path = process.platform === 'win32' ? '/public/index.html' : '/public';
    assert.equal(readFileSync(join(toolkit.content, ...path.split('/')), 'utf8'), SECRET);
    assert.deepEqual(await answered(toolkit.send('GET', path)), NOT_FOUND);
  });

  test('a private script is not served compiled either, nor through a link; a public neighbor is', async () => {
    for (const path of ['/.dezaign-x.ts', '/.dezaign-x.js', '/.DEZAIGN-X.js', '/.dezaign-d/a.js', '/ui/.dezaign-d/a.js', '/linked/a.js']) {
      assert.deepEqual([path, await answered(toolkit.send('GET', path))], [path, NOT_FOUND]);
    }
    assert.equal((await toolkit.send('GET', '/neighbor.js')).status, 200);
  });

  test('a private level serves no dictionary, in any case; a public one does', async () => {
    for (const path of ['/.dezaign-t/i18n/en.json', '/.Dezaign-U/i18n/en.json']) assert.deepEqual([path, await answered(toolkit.send('GET', path))], [path, NOT_FOUND]);
    assert.deepEqual((await toolkit.send('GET', '/shown-space/i18n/en.json')).data, { 'x.a': 'invented' });
  });

  test('the spaces list no private stylesheet nor theme', async () => {
    const listed = await answered(toolkit.send('GET', '/__spaces'));
    assert.deepEqual([listed.status, /dezaign/i.test(listed.text), listed.text.includes('shown.css')], [200, false, true]);
  });

  test('a private document is not listed, nor its folder', async () => {
    const listed = await answered(toolkit.send('GET', '/__documents?root=documents'));
    assert.deepEqual([listed.status, listed.text.includes('.dezaign'), listed.text.includes('documents/shown.md')], [200, false, true]);
    assert.doesNotMatch((await toolkit.send('GET', '/__folders?area=documents')).text, /dezaign/);
  });

  test('by a short name of Windows', { skip: process.platform !== 'win32' && 'short names are a Windows thing' }, async (context) => {
    // the number after ~ depends on the folder: the first one that names a file
    const short = [1, 2, 3, 4].map((n) => `DEZAIG~${n}`).find((name) => existsSync(join(toolkit.content, name)));
    if (!short) return context.skip('this volume makes no short name');
    assert.deepEqual(await answered(toolkit.send('GET', `/${short}`)), NOT_FOUND);
  });
});

describe('a design that sits below a folder named like a private one', () => {
  let toolkit: Served;
  before(async () => {
    toolkit = await served((dir) => writeFileSync(join(dir, '.dezaign-credentials'), 'invented'), '.dezaign-parent');
  });
  after(() => toolkit.stop());

  test('is served, its own private files are not', async () => {
    assert.equal((await toolkit.send('GET', '/design.json')).status, 200);
    assert.equal((await toolkit.send('GET', '/__documents?root=documents')).status, 200);
    assert.deepEqual(await answered(toolkit.send('GET', '/.dezaign-credentials')), { status: 404, text: 'Not found' });
  });
});

// these reads are outside the route kinds on purpose: their failure is 500, never a 404 with a text
describe('the reads that fail with 500', () => {
  let toolkit: Served;
  before(async () => { toolkit = await served(); });
  after(() => toolkit.stop());

  test('a typed dictionary that fails for another reason than a refusal', async () => {
    // only the use case of the route tried is there
    const answer = makeRoutes({ readDictionary: { execute: async () => { throw new Error('boom'); } } } as unknown as ServerUseCases, { content: toolkit.content, toolkit: TOOLKIT, bases: [], roots: [] });
    const server = await listen(answer, 0);
    try {
      assert.deepEqual(await answered(send((server.address() as AddressInfo).port, 'GET', '/i18n/en.json')), { status: 500, text: 'Server error' });
    } finally {
      await close(server);
    }
  });

  test('the comments, the spaces and the shapes', async () => {
    writeFileSync(join(toolkit.content, 'comments.json'), 'oops');
    assert.deepEqual(await answered(toolkit.send('GET', '/__comments')), { status: 500, text: 'Server error' });
    writeFileSync(join(toolkit.content, 'design.json'), 'oops');
    assert.deepEqual(await answered(toolkit.send('GET', '/__spaces')), { status: 500, text: 'Server error' });
    // only the use case of the route tried is there
    const shapes = makeRoutes({ listShapes: { execute: async () => { throw new Error('boom'); } } } as unknown as ServerUseCases, { content: toolkit.content, toolkit: TOOLKIT, bases: [], roots: [] });
    const server = await listen(shapes, 0);
    try {
      assert.deepEqual(await answered(send((server.address() as AddressInfo).port, 'GET', '/__shapes')), { status: 500, text: 'Server error' });
    } finally {
      await close(server);
    }
    assert.equal((await toolkit.send('GET', '/pages/home/')).status, 200);
  });
});

describe('the folders of a space are changed in that space', () => {
  let toolkit: Served;
  before(async () => { toolkit = await served(); });
  after(() => toolkit.stop());

  const folders = async (query: string) => (await toolkit.send('GET', `/__folders?area=pages${query}`)).data;
  const act = async (body: object) => {
    const response = await toolkit.send('POST', '/__folders', { area: 'pages', space: 's', ...body });
    return [response.status, response.data ?? response.text];
  };

  test('create, list, rename, move and delete', async () => {
    const shared = () => { const design: DesignConfig = JSON.parse(readFileSync(join(toolkit.content, 'design.json'), 'utf8')); return { folders: design.folders, pages: design.pages.filter((page) => !page.space) }; };
    await toolkit.send('POST', '/__spaces', { action: 'create', id: 's' });
    await toolkit.send('POST', '/__spaces', { action: 'move', kind: 'pages', id: 'settings', to: 's' });
    const before = shared();
    assert.deepEqual(await act({ action: 'create', path: 'only-in-s' }), [200, { folder: 'only-in-s' }]);
    assert.deepEqual([await folders('&space=s'), await folders('')], [['only-in-s'], []]);
    assert.deepEqual(await act({ action: 'rename', path: 'only-in-s', to: 'renamed' }), [200, { folder: 'renamed' }]);
    assert.deepEqual(await act({ action: 'move', id: 'settings', to: 'renamed' }), [200, { id: 'settings' }]);
    assert.deepEqual(await act({ action: 'create', path: 'empty' }), [200, { folder: 'empty' }]);
    assert.deepEqual(await act({ action: 'delete', path: 'empty' }), [200, { folder: 'empty' }]);
    assert.deepEqual(await folders('&space=s'), ['renamed']);
    assert.deepEqual(shared(), before);
  });

  test('an action named like a member of every object is unknown', async () => {
    assert.deepEqual(await act({ action: 'toString' }), [400, 'Unknown action: toString']);
    assert.deepEqual((await toolkit.send('POST', '/__spaces', { action: 'constructor' })).text, 'Unknown action: constructor');
  });
});

describe('the themes and styles that are written', () => {
  let toolkit: Served;
  before(async () => {
    toolkit = await served((dir) => {
      writeFileSync(join(dir, 'ui', 'tokens', 'tokens.css'), ':root {\n  --a: 1;\n}\n');
      writeFileSync(join(dir, 'ui', 'components', 'button', 'button.css'), '.button {\n  color: red;\n}\n');
    });
  });
  after(() => toolkit.stop());

  test('a token and a declaration are 200, a new theme is 201', async () => {
    const call = async (method: string, path: string, body: object) => {
      const response = await toolkit.send(method, path, body);
      return [response.status, response.data ?? response.text];
    };
    assert.deepEqual(await call('PATCH', '/__themes', { name: '--a', value: '2' }), [200, { theme: 'base', name: '--a', value: '2' }]);
    assert.deepEqual(await call('POST', '/__themes', { id: 'night', title: 'Night' }), [201, { id: 'night', title: 'Night' }]);
    const style = { file: 'components/button/button.css', selector: '.button', property: 'color', value: 'blue' };
    assert.deepEqual(await call('PATCH', '/__styles', style), [200, style]);
    const file = (...parts: string[]) => readFileSync(join(toolkit.content, 'ui', ...parts), 'utf8');
    assert.equal(file('tokens', 'tokens.css'), ':root {\n  --a: 2;\n}\n');
    assert.equal(file('tokens', 'themes', 'night.css'), "/* Theme \"Night\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='night'] {\n  --a: 2;\n}\n");
    assert.equal(file('components', 'button', 'button.css'), '.button {\n  color: blue;\n}\n');
  });
});

describe('a folder that holds links', () => {
  let toolkit: Served;
  let at: (...parts: string[]) => string;
  // a junction on Windows (no special right needed), a symbolic link elsewhere; its target may be missing (a broken link)
  const link = (target: string, ...parts: string[]) => symlinkSync(target, at(...parts), 'junction');
  const rename = async (area: string, path: string, to: string) => {
    const response = await toolkit.send('POST', '/__folders', { area, action: 'rename', path, to });
    return [response.status, response.data ?? response.text];
  };
  // one design per test: a broken .md link left by a test would stop the next one
  beforeEach(async () => { toolkit = await served(); at = (...parts) => join(toolkit.content, ...parts); });
  afterEach(() => toolkit.stop());

  test('one that holds only a link is not empty: not deleted, the link stays (0.1.x deleted it)', async () => {
    mkdirSync(at('documents', 'linked'));
    link(at('documents', 'features'), 'documents', 'linked', 'there');
    const response = await toolkit.send('POST', '/__folders', { area: 'documents', action: 'delete', path: 'linked' });
    assert.deepEqual(await answered(response), { status: 400, text: 'The folder linked is not empty (1 file(s)): move or delete what it holds first' });
    assert.equal(lstatSync(at('documents', 'linked', 'there')).isSymbolicLink(), true);
  });

  test('a broken link and a link to a folder named .md are left alone; the other documents follow', async () => {
    mkdirSync(at('documents', 'f'));
    writeFileSync(at('documents', 'f', 'a.md'), '![W](../../ui/wireframes/home.svg "dezaign:wireframe/home")\n');
    link(at('nowhere'), 'documents', 'f', 'broken.md');
    link(at('documents', 'features'), 'documents', 'f', 'folder.md');
    assert.deepEqual(await rename('documents', 'f', 'x/y'), [200, { folder: 'x/y' }]);
    assert.equal(readFileSync(at('documents', 'x', 'y', 'a.md'), 'utf8'), '![W](../../../ui/wireframes/home.svg "dezaign:wireframe/home")\n');
  });

  test('a broken .json link does not stop the rename of wireframes: the others move, the link goes with the old folder', async () => {
    mkdirSync(at('ui', 'wireframes', 'f'));
    writeFileSync(at('ui', 'wireframes', 'f', 'w.json'), '{ "id": "f/w", "title": "W", "width": 300, "height": 200, "elements": [] }\n');
    link(at('nowhere'), 'ui', 'wireframes', 'f', 'z.json');
    assert.deepEqual(await rename('wireframes', 'f', 'g'), [200, { folder: 'g' }]);
    assert.equal((JSON.parse(readFileSync(at('ui', 'wireframes', 'g', 'w.json'), 'utf8')) as { id: string }).id, 'g/w');
    assert.equal(existsSync(at('ui', 'wireframes', 'f')), false);
  });
});

// every route of the frozen HTTP API once, in the process (tests/e2e pins the details of each answer on a real server): that the
// request reaches its use case and the answer has the status and the data of the route
describe('each route reaches its use case', () => {
  let toolkit: Served;
  before(async () => { toolkit = await served(); });
  after(() => toolkit.stop());

  const call = async (method: string, path: string, body?: string | object) => {
    const response = await toolkit.send(method, path, body);
    return [response.status, response.data ?? response.text] as const;
  };
  // the data of a success has the type of the route asked
  const of = async <Data,>(method: string, path: string, body: object | undefined, pick: (data: Data) => unknown) => {
    const [status, data] = await call(method, path, body);
    return [status, status < 300 ? pick(data as Data) : data];
  };

  test('/__comments', async () => {
    assert.deepEqual(await call('GET', '/__comments'), [200, []]);
    assert.deepEqual(await of('POST', '/__comments', { body: 'a', page: '/p' }, (c: Comment) => c.id), [201, 'C-001']);
    assert.deepEqual(await of('PATCH', '/__comments/C-001', { body: 'b' }, (c: Comment) => c.body), [200, 'b']);
    assert.deepEqual(await of('PATCH', '/__comments/C-001', { status: 'resolved', note: 'n' }, (c: Comment) => c.status), [200, 'resolved']);
    assert.deepEqual(await of('DELETE', '/__comments/C-001', {}, (c: Comment) => c.id), [200, 'C-001']);
    assert.deepEqual(await call('PUT', '/__comments', {}), [405, 'Method not allowed']);
    assert.deepEqual(await call('POST', '/__comments', {}), [400, 'A comment needs a text']);
  });

  test('the guard and the body: 403 without Origin, 400 for a body that is not JSON', async () => {
    const forbidden = await send(toolkit.port, 'PATCH', '/__styles', { body: {}, origin: null });
    assert.deepEqual([forbidden.status, forbidden.text], [403, 'Forbidden']);
    const bad = await send(toolkit.port, 'PATCH', '/__styles', { body: '{', headers: { 'content-type': 'application/json' } });
    assert.deepEqual([bad.status, bad.text], [400, 'Bad request']);
    await assert.rejects(send(toolkit.port, 'PATCH', '/__styles', { body: `"${'a'.repeat(20000)}"` }), { code: /ECONNRESET|EPIPE/ });
  });

  test('/__styles and /__texts', async () => {
    assert.deepEqual(await call('PATCH', '/__styles', { file: 'x', selector: '.a', property: 'color', value: 'red' }), [400, 'Not an editable stylesheet: x']);
    assert.deepEqual(await of('GET', '/__texts?key=home.title', undefined, (t: { uses: string[] }) => t.uses), [200, ['pages/home/index.html']]);
    assert.deepEqual(await call('GET', '/__texts?key=x'), [404, 'Not a text key: x']);
    assert.deepEqual(await of('PATCH', '/__texts', { lang: 'fr', key: 'home.title', value: 'Salut' }, (t: { before: string }) => t.before), [200, 'Accueil']);
  });

  test('/__themes', async () => {
    assert.deepEqual(await call('PATCH', '/__themes', { name: 'x' }), [400, 'Not a token name: x']);
    assert.deepEqual(await call('POST', '/__themes', { id: 'Bad' }), [400, 'A theme id is lowercase letters, digits and dashes']);
    assert.deepEqual(await call('PUT', '/__themes', { id: 'base' }), [200, { theme: 'base' }]);
  });

  for (const [route, key, item] of [['/__wireframes', 'wireframe', { id: 'a', title: 'A', width: 300, height: 200, elements: [] }], ['/__diagrams', 'diagram', { id: 'a', title: 'A', nodes: [], links: [] }]] as const) {
    test(`${route}: list, read, save, move, delete`, async () => {
      assert.deepEqual(await of('GET', route, undefined, (list: unknown[]) => list.length), [200, 1]);
      assert.deepEqual(await of('PUT', route, { [key]: item }, (saved: { id: string }) => saved.id), [200, 'a']);
      assert.deepEqual(await of('GET', `${route}?id=a`, undefined, (found: { title: string }) => found.title), [200, 'A']);
      assert.deepEqual(await of('POST', route, { from: 'a', to: 'b' }, (moved: { id: string }) => moved.id), [200, 'b']);
      assert.deepEqual(await call('DELETE', route, { id: 'b' }), [200, { id: 'b' }]);
    });
  }

  test('/__documents', async () => {
    assert.deepEqual(await of('GET', '/__documents', undefined, (list: { path: string }[]) => list.map((row) => row.path)), [200, ['documents/features/home.md']]);
    assert.deepEqual(await of('GET', '/__documents?root=architecture/docs', undefined, (list: unknown[]) => list.length), [200, 1]);
    assert.deepEqual(await call('PUT', '/__documents', { path: 'documents/n.md', text: 'x', create: true }), [200, { path: 'documents/n.md' }]);
    assert.deepEqual(await call('GET', '/__documents?path=documents/n.md'), [200, { path: 'documents/n.md', text: 'x\n' }]);
    assert.deepEqual(await call('POST', '/__documents', { from: 'documents/n.md', to: 'documents/m.md' }), [200, { path: 'documents/m.md' }]);
    assert.deepEqual(await call('DELETE', '/__documents', { path: 'documents/m.md' }), [200, { path: 'documents/m.md' }]);
  });

  test('/__folders', async () => {
    assert.deepEqual(await call('POST', '/__folders', { area: 'documents', action: 'create', path: 'p' }), [200, { folder: 'p' }]);
    assert.deepEqual(await call('POST', '/__folders', { area: 'documents', action: 'rename', path: 'p', to: 'q' }), [200, { folder: 'q' }]);
    assert.deepEqual(await of('GET', '/__folders?area=documents', undefined, (list: unknown) => list), [200, ['features', 'q']]);
    assert.deepEqual(await call('POST', '/__folders', { area: 'documents', action: 'move', id: 'documents/features/home.md', to: 'q' }), [200, { id: 'documents/q/home.md' }]);
    assert.deepEqual(await call('POST', '/__folders', { area: 'documents', action: 'delete', path: 'features' }), [200, { folder: 'features' }]);
    assert.deepEqual(await call('POST', '/__folders', { area: 'documents', action: 'zap' }), [400, 'Unknown action: zap']);
    assert.deepEqual(await call('GET', '/__folders?area=x'), [404, 'Not a part with folders: x (wireframes, diagrams, documents, architecture-docs, pages, components)']);
  });

  test('/__spaces', async () => {
    assert.deepEqual(await of('GET', '/__spaces', undefined, (spaces: { id: string }[]) => spaces.map((space) => space.id)), [200, ['']]);
    assert.deepEqual(await call('POST', '/__spaces', { action: 'create', id: 's' }), [200, { id: 's' }]);
    assert.deepEqual(await call('POST', '/__spaces', { action: 'update', id: 's', title: 'S' }), [200, { id: 's', title: 'S' }]);
    assert.deepEqual(await call('POST', '/__spaces', { action: 'spec', id: 's' }), [200, { id: 's' }]);
    assert.deepEqual(await of('POST', '/__spaces', { action: 'move', kind: 'pages', id: 'settings', to: 's' }, (moved: { space: string }) => moved.space), [200, 's']);
    assert.deepEqual(await call('POST', '/__spaces', { action: 'rename', id: 's', to: 't' }), [200, { id: 't' }]);
    assert.deepEqual(await call('POST', '/__spaces', { action: 'delete', id: 't' }), [400, 'The space t is not empty: settings']);
    assert.deepEqual(await call('POST', '/__spaces', { action: 'zap' }), [400, 'Unknown action: zap']);
  });

  test('the files: toolkit, then the design, the favicon and 404', async () => {
    const page = await toolkit.send('GET', '/pages/home/');
    assert.deepEqual([page.status, page.type], [200, 'text/html; charset=utf-8']);
    const icon = await toolkit.send('GET', '/favicon.ico');
    assert.deepEqual([icon.status, icon.type], [200, 'image/svg+xml']);
    assert.deepEqual(await call('GET', '/nope'), [404, 'Not found']);
    assert.deepEqual(await call('GET', '/ui/pages/'), [404, 'Not found']);
    assert.deepEqual(await call('GET', '/%2e%2e/x'), [404, 'Not found']);
    assert.deepEqual(await call('GET', '/%E0%A4%A'), [500, 'Server error']);
  });
});

describe('the texts of a typed space', () => {
  const file = (lang: string, text: string) => `import type { StringsType } from './keys.js';\nconst ${lang}: StringsType = {\n  'home.title': '${text}',\n};\nexport default ${lang};\n`;
  const keys = "export const StringKeys = {\n  'home.title': 'home.title',\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n";
  const write = (dir: string, space: string, files: Record<string, string | Buffer>) => {
    const folder = join(dir, 'ui', ...space.split('/').filter(Boolean), 'i18n');
    mkdirSync(folder, { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  };
  let toolkit: Served;
  let outside: string;
  before(async () => {
    outside = mkdtempSync(join(tmpdir(), 'dezaign-texts-'));
    toolkit = await served((dir) => {
      // the shared space is typed: en.json stays beside keys.ts, and there is no file for fr
      writeFileSync(join(dir, 'ui', 'i18n', 'keys.ts'), keys);
      writeFileSync(join(dir, 'ui', 'i18n', 'en.ts'), file('en', 'Typed home'));
      writeFileSync(join(dir, 'ui', 'i18n', 'fr.json'), '{ "home.title": "leftover" }');
      // a space named lib, as the toolkit's own folder
      write(dir, 'lib', { 'keys.ts': keys, 'en.ts': file('en', 'Design en'), 'it.ts': file('it', 'Titolo') });
      write(dir, 'client/web', { 'keys.ts': keys, 'en.ts': file('en', 'Web'), 'fr.ts': file('fr', 'x').replace("'x'", '`x`') });
      write(dir, 'a b', { 'keys.ts': keys, 'en.ts': file('en', 'Spaced') });
      write(dir, 'latin', { 'keys.ts': keys, 'en.ts': Buffer.from(file('en', 'Caf\u00e9'), 'latin1') });
      write(dir, 'plain', { 'en.json': '{ "home.title": "Plain" }' });
      // the i18n folder of a space leads outside the design
      writeFileSync(join(outside, 'keys.ts'), keys);
      writeFileSync(join(outside, 'en.ts'), file('en', 'Outside'));
      mkdirSync(join(dir, 'ui', 'linked'));
      symlinkSync(outside, join(dir, 'ui', 'linked', 'i18n'), 'junction');
    });
  });
  after(async () => {
    await toolkit.stop();
    rmSync(outside, { recursive: true, force: true });
  });

  const asked = async (path: string) => {
    const { status, type, cache, data, text } = await toolkit.send('GET', path);
    return { status, type, cache, body: data ?? text };
  };
  const dictionary = (value: unknown) => ({ status: 200, type: 'application/json; charset=utf-8', cache: 'no-store', body: value });
  const missing = { status: 404, type: 'text/plain; charset=utf-8', cache: undefined, body: 'Not found' };

  test('the dictionary of a typed space, shared or not', async () => {
    assert.deepEqual(await asked('/i18n/en.json'), dictionary({ 'home.title': 'Typed home' }));
    assert.deepEqual(await asked('/client/web/i18n/en.json?v=1'), dictionary({ 'home.title': 'Web' }));
  });

  test('no file for the language: 404, never the .json left there', async () => {
    assert.deepEqual(await asked('/i18n/fr.json'), missing);
    assert.deepEqual(await asked('/client/web/i18n/de.json'), missing);
  });

  test('a malformed text file: 404 with its path, line and problem', async () => {
    assert.deepEqual(await asked('/client/web/i18n/fr.json'), {
      status: 404,
      type: 'application/json; charset=utf-8',
      cache: 'no-store',
      body: { error: 'ui/client/web/i18n/fr.ts cannot be read: a template literal is not allowed (line 3)' },
    });
  });

  test('a text file that is not UTF-8: 404 with its path and problem', async () => {
    assert.deepEqual(await asked('/latin/i18n/en.json'), {
      status: 404,
      type: 'application/json; charset=utf-8',
      cache: 'no-store',
      body: { error: 'ui/latin/i18n/en.ts is not UTF-8 text: save it as UTF-8 first' },
    });
  });

  test('the Edit mode says why a text file of the space cannot be read', async () => {
    assert.deepEqual(await asked('/__texts?key=home.title&space=client%2Fweb'), { status: 404, type: 'text/plain; charset=utf-8', cache: undefined, body: 'ui/client/web/i18n/fr.ts cannot be read: a template literal is not allowed (line 3)' });
    assert.deepEqual(await asked('/__texts?key=home.title&space=latin'), { status: 404, type: 'text/plain; charset=utf-8', cache: undefined, body: 'ui/latin/i18n/en.ts is not UTF-8 text: save it as UTF-8 first' });
  });

  test('a space whose name is written encoded in the URL', async () => {
    assert.deepEqual(await asked('/a%20b/i18n/en.json'), dictionary({ 'home.title': 'Spaced' }));
  });

  test('any method is answered, with no guard', async () => {
    const { status, type, cache, data } = await send(toolkit.port, 'POST', '/i18n/en.json', { origin: null });
    assert.deepEqual({ status, type, cache, body: data }, dictionary({ 'home.title': 'Typed home' }));
  });

  test('the .json left in a typed space is still a plain file at the two other addresses (a documented limit)', async () => {
    assert.deepEqual(await asked('/ui/i18n/fr.json'), dictionary({ 'home.title': 'leftover' }));
    assert.deepEqual(await asked('/i18n//fr.json'), dictionary({ 'home.title': 'leftover' }));
  });

  test('an address too long for a file is not found', async () => {
    assert.deepEqual(await asked(`/${'a'.repeat(4090)}/i18n/en.json`), missing);
    assert.deepEqual(await asked(`/i18n/${'a'.repeat(5000)}.json`), missing);
  });

  test("the toolkit's own texts come before those of a space named lib", async () => {
    const own: Record<string, string> = JSON.parse(readFileSync(join(TOOLKIT, 'lib', 'i18n', 'en.json'), 'utf8'));
    assert.deepEqual(await asked('/lib/i18n/en.json'), dictionary(own));
    assert.deepEqual(await asked('/lib/i18n/it.json'), dictionary({ 'home.title': 'Titolo' }));
  });

  test('a space without keys.ts serves its files', async () => {
    assert.deepEqual(await asked('/plain/i18n/en.json'), dictionary({ 'home.title': 'Plain' }));
    assert.deepEqual(await asked('/plain/i18n/fr.json'), missing);
  });

  test('a keys.ts a link leads to outside the design is not there', async () => {
    assert.deepEqual(await asked('/linked/i18n/en.json'), missing);
  });
});
