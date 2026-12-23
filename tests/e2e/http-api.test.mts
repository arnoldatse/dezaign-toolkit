// Characterization of the local HTTP API of 0.1.x (docs/ARCHITECTURE.md, "The local HTTP API"): every route, method and
// error of toolkit/tools/serve.mjs, through a real server process on a copy of the example design. Every expected value
// is a literal observed from the code before the clean-architecture refactor; the refactor must keep them all.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import type { Diagram } from '../../dist/toolkit/lib/core/diagram.js';
import type { Wireframe } from '../../dist/toolkit/lib/core/wireframe.js';
import type { Comment } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import type { ListedShape } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import type { DocumentRow, DocumentText } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import type { DescribedSpace } from '../../dist/toolkit/tools/app/spaces/use-cases.mjs';
import type { TextReading } from '../../dist/toolkit/tools/app/texts/use-cases.mjs';
import type { WireframeRow } from '../../dist/toolkit/tools/app/wireframes/use-cases.mjs';
import { DIST, freePort, listFiles, makeDesignCopy, runServe, startToolkit, type HttpAnswer, type SendOptions, type Toolkit } from './helpers/design-fixture.mts';

/** An answer whose body the test reads as `T`. */
type Answered<T> = HttpAnswer & { data: T };

const PLAIN = 'text/plain; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';
const today = () => new Date().toISOString().slice(0, 10);
const OWNER = 'Your name';
const SEP = '[\\\\/]';

const plain = (response: HttpAnswer) => ({ status: response.status, type: response.type, cache: response.cache, text: response.text });
const reply = (status: number, text: string) => ({ status, type: PLAIN, cache: undefined, text });
const answer = (response: HttpAnswer) => ({ status: response.status, type: response.type, cache: response.cache, data: response.data });
const found = (status: number, data: unknown) => ({ status, type: JSON_TYPE, cache: 'no-store', data });
const read = (dir: string, path: string) => readFileSync(join(dir, path), 'utf8');
// an unquoted value: the parser's own message quotes what follows it, so a cause that is printed shows the secret
const UNQUOTED_CONFIG = '{\n  "delivery": { "repository": s3cr3t@git.example.test }\n}\n';
const NOT_JSON = 'design.json is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.';
const readJson = (dir: string, path: string): unknown => JSON.parse(read(dir, path));
// every file and folder, so that an empty folder made before a refusal is seen
const entriesOf = (dir: string) => readdirSync(dir, { recursive: true }).sort();
// the lines of a Markdown document that carry a canvas ("dezaign:kind/id")
const embeds = (text: string) => text.split('\n').filter((line) => line.includes('dezaign:'));

// one design copy and one server for a group of tests; the group runs in order, on that state
function server(prepare: (dir: string) => unknown = () => {}) {
  // filled by before()
  const state = {} as { dir: string; cleanup: () => void; toolkit: Toolkit };
  before(async () => {
    const copy = makeDesignCopy();
    state.dir = copy.dir;
    state.cleanup = copy.cleanup;
    prepare(copy.dir);
    state.toolkit = await startToolkit(copy.dir);
  });
  // the copy goes even when the server did not start
  after(async () => {
    try {
      await state.toolkit?.stop();
    } finally {
      state.cleanup?.();
    }
  });
  return {
    get dir() { return state.dir; },
    get port() { return state.toolkit.port; },
    send: (...args: Parameters<Toolkit['send']>) => state.toolkit.send(...args),
  };
}

describe('the shared modules', () => {
  const toolkit = server();

  test('are served at their public address and at the address the façade imports', async () => {
    for (const name of ['spaces', 'wireframe', 'diagram', 'markdown']) {
      for (const path of [`/lib/${name}.js`, `/lib/core/${name}.js`]) {
        const { status, type } = await toolkit.send('GET', path);
        assert.deepEqual({ path, status, type }, { path, status: 200, type: 'text/javascript; charset=utf-8' });
      }
    }
  });
});

describe('starting the server', () => {
  const copy = makeDesignCopy();
  after(() => copy.cleanup());

  test('says where it serves, on the port of --port', async () => {
    const toolkit = await startToolkit(copy.dir);
    try {
      assert.equal(toolkit.output(), `Design served on http://localhost:${toolkit.port}/ (the board; the comments are /comments/, the preferences /preferences/)\n`);
      assert.deepEqual(plain(await toolkit.send('GET', '/nope')), reply(404, 'Not found'));
    } finally {
      await toolkit.stop();
    }
  });

  test('takes the port from --port=N, -p N, a bare N or PORT', async () => {
    const forms: ((port: number) => Parameters<typeof startToolkit>[1])[] = [
      (port) => ({ arguments: () => [`--port=${port}`] }),
      (port) => ({ arguments: () => ['-p', String(port)] }),
      (port) => ({ arguments: () => [String(port)] }),
      (port) => ({ arguments: () => [], env: { PORT: String(port) } }),
    ];
    for (const form of forms) {
      const port = await freePort();
      const toolkit = await startToolkit(copy.dir, { port, ...form(port) });
      try {
        assert.equal(toolkit.output(), `Design served on http://localhost:${port}/ (the board; the comments are /comments/, the preferences /preferences/)\n`);
      } finally {
        await toolkit.stop();
      }
    }
  });

  test('refuses a port that is not a whole number from 1 to 65535', () => {
    const message = 'The port must be a whole number from 1 to 65535: npm run serve -- --port 4400\n';
    for (const args of [['--port', 'abc'], ['--port=0'], ['70000'], ['-p', '1.5']]) {
      assert.deepEqual(runServe(copy.dir, args), { status: 1, stdout: '', stderr: message });
    }
    assert.deepEqual(runServe(copy.dir, [], { PORT: 'nope' }), { status: 1, stdout: '', stderr: message });
  });

  test('a trailing --port with no value is refused, PORT or not', () => {
    for (const env of [{ PORT: '4400' }, {}] as Record<string, string>[]) {
      assert.deepEqual(runServe(copy.dir, ['--port=4400', '--port'], env), { status: 1, stdout: '', stderr: 'serve: --port needs a value, for example --port 4400\n' });
    }
  });

  test('takes the last form on the command line', async () => {
    const other = await freePort();
    const wanted = await freePort();
    const cases: NonNullable<Parameters<typeof startToolkit>[1]>[] = [
      { arguments: () => ['--port', String(other), `--port=${wanted}`] },
      { arguments: () => [`--port=${other}`, '-p', String(wanted)] },
      { arguments: () => ['-p', String(other), String(wanted)] },
      { arguments: () => [String(other), '--port', String(wanted)] },
      { arguments: () => [], env: { PORT: String(wanted) } },
    ];
    for (const form of cases) {
      const toolkit = await startToolkit(copy.dir, { port: wanted, ...form });
      try {
        assert.equal(toolkit.output(), `Design served on http://localhost:${wanted}/ (the board; the comments are /comments/, the preferences /preferences/)\n`);
      } finally {
        await toolkit.stop();
      }
    }
  });

  test('an empty PORT is no port: 4300', async () => {
    // 4300 may be used on this machine: the refusal names the same port
    let output;
    try {
      const toolkit = await startToolkit(copy.dir, { port: 4300, arguments: () => [], env: { PORT: '' } });
      output = toolkit.output();
      await toolkit.stop();
    } catch (error) {
      output = (error as Error).message;
    }
    assert.match(output, /Design served on http:\/\/localhost:4300\/ |Port 4300 is already used: choose another one \(npm run serve -- --port 4301\)/);
  });

  test('says when the port is already used', async () => {
    const toolkit = await startToolkit(copy.dir);
    try {
      const second = runServe(copy.dir, ['--port', String(toolkit.port)]);
      assert.deepEqual(second, { status: 1, stdout: '', stderr: `Port ${toolkit.port} is already used: choose another one (npm run serve -- --port ${toolkit.port + 1})\n` });
    } finally {
      await toolkit.stop();
    }
  });
});

describe('starting the server on a design.json that is not JSON (DT-113)', () => {
  const copy = makeDesignCopy();
  after(() => copy.cleanup());

  test('stops with the file\'s name, never its text', async () => {
    writeFileSync(join(copy.dir, 'design.json'), UNQUOTED_CONFIG);
    const { status, stdout, stderr } = runServe(copy.dir, ['--port', String(await freePort())]);
    assert.deepEqual([status, stdout, `${stdout}${stderr}`.match(/s3cr3t/g)], [1, '', null]);
    assert.ok(stderr.split(/\r?\n/).includes(`Error: ${NOT_JSON}`), stderr);
  });
});

describe('a design.json damaged while the server runs (DT-113)', () => {
  const toolkit = server();

  test('a write answers 400 with the file\'s name, never its text', async () => {
    writeFileSync(join(toolkit.dir, 'design.json'), UNQUOTED_CONFIG);
    const entries = entriesOf(toolkit.dir);
    assert.deepEqual(plain(await toolkit.send('POST', '/__spaces', { body: { action: 'create', id: 'client' } })), reply(400, NOT_JSON));
    assert.deepEqual([entriesOf(toolkit.dir), read(toolkit.dir, 'design.json')], [entries, UNQUOTED_CONFIG]);
  });
});

describe('static files', () => {
  const toolkit = server((dir) => {
    mkdirSync(join(dir, 'ui', 'lib'), { recursive: true });
    writeFileSync(join(dir, 'ui', 'lib', 'runtime.js'), '// the design must not shadow the toolkit\n');
    writeFileSync(join(dir, 'ui', 'both.txt'), 'in ui');
    writeFileSync(join(dir, 'both.txt'), 'in content');
    writeFileSync(join(dir, 'only-content.txt'), 'in content only');
    for (const name of ['a.png', 'a.jpg', 'a.webp', 'a.woff2', 'a.mjs', 'a.bin']) writeFileSync(join(dir, 'ui', name), name);
    mkdirSync(join(dir, 'ui', 'empty'), { recursive: true });
  });
  const get = (path: string, options?: SendOptions) => toolkit.send('GET', path, options);

  test('the board is the index of the toolkit', async () => {
    const board = readFileSync(join(DIST, 'toolkit', 'index.html'), 'utf8');
    for (const path of ['/', '/index.html']) {
      const response = await get(path);
      assert.deepEqual({ status: response.status, type: response.type, cache: response.cache, same: response.text === board }, { status: 200, type: 'text/html; charset=utf-8', cache: 'no-store', same: true });
    }
  });

  test('the content types of the files', async () => {
    const types: Record<string, string | undefined> = {};
    for (const path of ['/lib/toolkit.css', '/lib/runtime.js', '/lib/i18n/en.json', '/lib/favicon.svg', '/a.png', '/a.jpg', '/a.webp', '/a.woff2', '/a.mjs', '/a.bin', '/both.txt', '/documents/features/home.md']) {
      types[path] = (await get(path)).type;
    }
    assert.deepEqual(types, {
      '/lib/toolkit.css': 'text/css; charset=utf-8',
      '/lib/runtime.js': 'text/javascript; charset=utf-8',
      '/lib/i18n/en.json': JSON_TYPE,
      '/lib/favicon.svg': 'image/svg+xml',
      '/a.png': 'image/png',
      '/a.jpg': 'image/jpeg',
      '/a.webp': 'image/webp',
      '/a.woff2': 'font/woff2',
      '/a.mjs': 'text/javascript; charset=utf-8',
      '/a.bin': 'application/octet-stream',
      '/both.txt': 'application/octet-stream',
      '/documents/features/home.md': 'application/octet-stream',
    });
  });

  test('a URL is looked up in toolkit/, then in the design ui/, then in the design', async () => {
    const runtime = await get('/lib/runtime.js');
    assert.equal(runtime.text, readFileSync(join(DIST, 'toolkit', 'lib', 'runtime.js'), 'utf8'));
    assert.deepEqual(plain(await get('/both.txt')), { status: 200, type: 'application/octet-stream', cache: 'no-store', text: 'in ui' });
    assert.deepEqual(plain(await get('/only-content.txt')), { status: 200, type: 'application/octet-stream', cache: 'no-store', text: 'in content only' });
    assert.equal((await get('/design.json') as Answered<DesignConfig>).data.name, 'My application');
    assert.equal((await get('/tokens/tokens.css')).text, read(toolkit.dir, 'ui/tokens/tokens.css'));
    assert.equal((await get('/architecture/diagrams/overview.svg')).text, read(toolkit.dir, 'architecture/diagrams/overview.svg'));
  });

  test('a folder serves its index.html, with or without the final slash; the toolkit screen wins over the design folder', async () => {
    const page = read(toolkit.dir, 'ui/pages/home/index.html');
    assert.deepEqual([(await get('/pages/home/')).text, (await get('/pages/home')).text], [page, page]);
    assert.equal((await get('/architecture/')).text, readFileSync(join(DIST, 'toolkit', 'architecture', 'index.html'), 'utf8'));
    assert.deepEqual(plain(await get('/ui/pages/')), reply(404, 'Not found'));
    assert.deepEqual(plain(await get('/empty/')), reply(404, 'Not found'));
  });

  test('/favicon.ico is the toolkit icon unless the design has its own', async () => {
    const icon = readFileSync(join(DIST, 'toolkit', 'lib', 'favicon.svg'), 'utf8');
    assert.deepEqual(plain(await get('/favicon.ico')), { status: 200, type: 'image/svg+xml', cache: 'no-store', text: icon });
    writeFileSync(join(toolkit.dir, 'ui', 'favicon.ico'), 'own icon');
    assert.deepEqual(plain(await get('/favicon.ico')), { status: 200, type: 'application/octet-stream', cache: 'no-store', text: 'own icon' });
  });

  test('what is not there is 404 Not found, in plain text, without cache header', async () => {
    for (const path of ['/nope.txt', '/pages/nope/', '/__unknown', '/__comments/../x']) {
      assert.deepEqual(plain(await get(path)), reply(404, 'Not found'));
    }
  });

  test('a path cannot leave the three folders', async () => {
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/lib/..%2f..%2f..%2fpackage.json', '/lib/%2e%2e/%2e%2e/package.json', '/..%5c..%5cpackage.json']) {
      assert.deepEqual(plain(await get(path)), reply(404, 'Not found'));
    }
  });

  test('a malformed percent-escape is an uncaught error: 500 Server error', async () => {
    assert.deepEqual(plain(await get('/%E0%A4%A')), reply(500, 'Server error'));
  });

  test('the query string is ignored, HEAD has no body and any other method gets the file (known limit)', async () => {
    const runtime = readFileSync(join(DIST, 'toolkit', 'lib', 'runtime.js'), 'utf8');
    assert.equal((await get('/lib/runtime.js?x=1')).text, runtime);
    const head = await toolkit.send('HEAD', '/lib/runtime.js');
    assert.deepEqual({ status: head.status, type: head.type, text: head.text }, { status: 200, type: 'text/javascript; charset=utf-8', text: '' });
    assert.equal((await toolkit.send('POST', '/lib/runtime.js', { body: {} })).text, runtime);
  });
});

describe('the same-origin guard and the body of a write', () => {
  const toolkit = server();
  const WRITES: [string, string][] = [
    ['POST', '/__comments'], ['PATCH', '/__comments/C-001'], ['DELETE', '/__comments/C-001'],
    ['PATCH', '/__styles'], ['PATCH', '/__texts'],
    ['PUT', '/__wireframes'], ['POST', '/__wireframes'], ['DELETE', '/__wireframes'],
    ['PUT', '/__diagrams'], ['POST', '/__diagrams'], ['DELETE', '/__diagrams'],
    ['PUT', '/__documents'], ['POST', '/__documents'], ['DELETE', '/__documents'],
    ['POST', '/__folders'], ['POST', '/__spaces'],
    ['PATCH', '/__themes'], ['POST', '/__themes'], ['PUT', '/__themes'],
  ];
  const FORBIDDEN = reply(403, 'Forbidden');

  test('a write without Origin is 403 Forbidden', async () => {
    for (const [method, path] of WRITES) {
      assert.deepEqual([method, path, plain(await toolkit.send(method, path, { body: {}, origin: null }))], [method, path, FORBIDDEN]);
    }
  });

  test('a write from another origin is 403 Forbidden, whatever the port or the name of the host', async () => {
    for (const origin of ['http://evil.test', 'http://127.0.0.1:1', `http://localhost:${toolkit.port}`]) {
      for (const [method, path] of WRITES) {
        assert.deepEqual([origin, method, path, plain(await toolkit.send(method, path, { body: {}, origin }))], [origin, method, path, FORBIDDEN]);
      }
    }
  });

  test('a write that is not application/json is 403 Forbidden', async () => {
    for (const [method, path] of WRITES) {
      for (const type of ['text/plain', 'application/x-www-form-urlencoded', '']) {
        assert.deepEqual([method, path, type, plain(await toolkit.send(method, path, { body: '{}', headers: { 'content-type': type } }))], [method, path, type, FORBIDDEN]);
      }
    }
  });

  test('a method a route does not write with is 403 Forbidden before anything else', async () => {
    for (const [method, path] of [['GET', '/__styles'], ['PUT', '/__styles'], ['POST', '/__texts'], ['PATCH', '/__wireframes'], ['PATCH', '/__diagrams'], ['PATCH', '/__documents'], ['PUT', '/__folders'], ['PUT', '/__spaces'], ['OPTIONS', '/__wireframes']] satisfies [string, string][]) {
      assert.deepEqual([method, path, plain(await toolkit.send(method, path, { body: {} }))], [method, path, FORBIDDEN]);
    }
  });

  test('an Origin that is not a URL is an uncaught error: 500 Server error', async () => {
    assert.deepEqual(plain(await toolkit.send('POST', '/__comments', { body: {}, origin: 'nonsense' })), reply(500, 'Server error'));
  });

  test('a request under another name than this machine is 403, whatever it asks, with where the design is', async () => {
    const elsewhere = reply(403, `Forbidden: open http://localhost:${toolkit.port}/`);
    for (const host of ['evil.test', `evil.test:${toolkit.port}`, 'localhost:1', 'localhost', `127.0.0.1.evil.test:${toolkit.port}`]) {
      for (const [method, path] of [['GET', '/pages/home/'], ['GET', '/__comments'], ['GET', '/design.json'], ['POST', '/__comments']] satisfies [string, string][]) {
        const response = await toolkit.send(method, path, { body: method === 'POST' ? { body: 'x', page: '/a' } : undefined, origin: `http://${host}`, headers: { host } });
        assert.deepEqual([host, method, path, plain(response)], [host, method, path, elsewhere]);
      }
    }
  });

  test('the three names of this machine with the port of the server are accepted, in any case', async () => {
    for (const host of [`localhost:${toolkit.port}`, `LocalHost:${toolkit.port}`, `127.0.0.1:${toolkit.port}`, `[::1]:${toolkit.port}`]) {
      const response = await toolkit.send('GET', '/__comments', { headers: { host } });
      assert.deepEqual([host, response.status], [host, 200]);
    }
  });

  test('the guard of the writes compares the Origin with the Host header', async () => {
    const response = await toolkit.send('POST', '/__comments', { body: { body: 'x', page: '/a' } });
    assert.equal(response.status, 201);
    const charset = await toolkit.send('DELETE', '/__comments/C-001', { body: {}, headers: { 'content-type': 'application/json; charset=utf-8' } });
    assert.equal(charset.status, 200);
  });

  test('a body that is not JSON is 400 Bad request, on every writing route', async () => {
    for (const [method, path] of WRITES) {
      for (const body of ['{bad', '', 'null', '0', '""']) {
        assert.deepEqual([method, path, body, plain(await toolkit.send(method, path, { body }))], [method, path, body, reply(400, 'Bad request')]);
      }
    }
  });

  test('a body of 20 000 characters is read, one more closes the connection and the server goes on', async () => {
    const padded = (length: number) => {
      const empty = JSON.stringify({ body: '', page: '/p/' });
      return JSON.stringify({ body: 'a'.repeat(length - empty.length), page: '/p/' });
    };
    const accepted = await toolkit.send('POST', '/__comments', { body: padded(20000) });
    assert.deepEqual({ status: accepted.status, length: (accepted as Answered<Comment>).data.body.length }, { status: 201, length: 4000 });
    await assert.rejects(toolkit.send('POST', '/__comments', { body: padded(20001) }), (error) => {
      // a failure of the connection has a code
      assert.match((error as NodeJS.ErrnoException).code!, /^(ECONNRESET|EPIPE)$/);
      return true;
    });
    assert.equal((await toolkit.send('GET', '/__comments') as Answered<Comment[]>).data.length, 1);
  });
});

describe('/__comments', () => {
  const toolkit = server();
  const anchor = { selector: 'h1', marker: '', component: '', i18n: '', text: 'T', tag: '' };
  const first = { id: 'C-001', status: 'open', page: '/pages/home/', state: 'x', lang: 'en', anchor, body: 'Hello', createdOn: today(), history: [{ on: today(), by: OWNER, status: 'open', note: '' }] };
  const input = { body: 'Hello', page: '/pages/home/', state: 'x', lang: 'en', anchor: { selector: 'h1', text: 'T' } };

  test('the list is empty at first', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__comments')), found(200, []));
  });

  test('POST adds a comment: 201 and the comment, saved in comments.json', async () => {
    assert.deepEqual(answer(await toolkit.send('POST', '/__comments', { body: input })), found(201, first));
    assert.deepEqual(readJson(toolkit.dir, 'comments.json'), { comments: [first] });
    assert.equal(read(toolkit.dir, 'comments.json'), `${JSON.stringify({ comments: [first] }, null, 2)}\n`);
  });

  test('POST under /__comments/<x> adds a comment like POST /__comments (known limit)', async () => {
    const response = await toolkit.send('POST', '/__comments/C-001', { body: { body: 'again', page: '/pages/home/' } }) as Answered<Comment>;
    assert.deepEqual({ status: response.status, id: response.data.id, body: response.data.body }, { status: 201, id: 'C-002', body: 'again' });
    assert.deepEqual(plain(await toolkit.send('DELETE', '/__comments/C-002', { body: {} })).status, 200);
  });

  test('PATCH with a body changes the text of an open comment', async () => {
    const edited = { ...first, body: 'new', history: [...first.history, { on: today(), by: OWNER, status: 'open', note: 'text changed' }] };
    assert.deepEqual(answer(await toolkit.send('PATCH', '/__comments/C-001', { body: { body: 'new' } })), found(200, edited));
  });

  test('PATCH with a status moves the comment and records who and why', async () => {
    const response = await toolkit.send('PATCH', '/__comments/C-001', { body: { status: 'resolved', note: 'ok' } }) as Answered<Comment>;
    assert.deepEqual({ status: response.status, now: response.data.status, last: response.data.history.at(-1) }, { status: 200, now: 'resolved', last: { on: today(), by: OWNER, status: 'resolved', note: 'ok' } });
  });

  test('the errors of a comment are 400 with the text of the problem', async () => {
    const cases = [
      ['PATCH', '/__comments/C-001', { body: 'again' }, 'Only an open comment can be changed: reopen it first'],
      ['PATCH', '/__comments/C-001', { status: 'zzz' }, 'Status must be open or resolved or done'],
      ['PATCH', '/__comments/C-009', { status: 'done' }, 'No comment C-009'],
      ['PATCH', '/__comments/C-009', { body: 'x' }, 'No comment C-009'],
      ['POST', '/__comments', {}, 'A comment needs a text'],
      ['POST', '/__comments', { body: '   ', page: '/a' }, 'A comment needs a text'],
      ['POST', '/__comments', { body: 'x' }, 'A comment needs the page path'],
      ['POST', '/__comments', { body: 'x', page: 'relative' }, 'A comment needs the page path'],
    ] satisfies [string, string, object, string][];
    for (const [method, path, body, text] of cases) {
      assert.deepEqual([method, path, plain(await toolkit.send(method, path, { body }))], [method, path, reply(400, text)]);
    }
  });

  test('a method or a path the route does not know is 405 Method not allowed', async () => {
    for (const [method, path] of [['PATCH', '/__comments'], ['PUT', '/__comments/C-001'], ['DELETE', '/__comments'], ['OPTIONS', '/__comments']] satisfies [string, string][]) {
      assert.deepEqual([method, path, plain(await toolkit.send(method, path, { body: {} }))], [method, path, reply(405, 'Method not allowed')]);
    }
  });

  test('any GET under /__comments lists the comments (known limit)', async () => {
    for (const path of ['/__comments/C-001', '/__commentsfoo']) {
      const response = await toolkit.send('GET', path) as Answered<Comment[]>;
      assert.deepEqual([path, response.status, response.data.map((item) => item.id)], [path, 200, ['C-001']]);
    }
  });

  test('DELETE removes a comment and answers with it; a second time it is 400', async () => {
    const removed = await toolkit.send('DELETE', '/__comments/C-001', { body: {} }) as Answered<Comment>;
    assert.deepEqual({ status: removed.status, id: removed.data.id, state: removed.data.status }, { status: 200, id: 'C-001', state: 'resolved' });
    assert.deepEqual(plain(await toolkit.send('DELETE', '/__comments/C-001', { body: {} })), reply(400, 'No comment C-001'));
    assert.deepEqual(readJson(toolkit.dir, 'comments.json'), { comments: [] });
  });

  test('the next id follows the highest one, the fields are clipped and the state defaults', async () => {
    await toolkit.send('POST', '/__comments', { body: { body: 'one', page: '/a' } });
    await toolkit.send('POST', '/__comments', { body: { body: 'two', page: '/a' } });
    await toolkit.send('DELETE', '/__comments/C-001', { body: {} });
    const response = await toolkit.send('POST', '/__comments', { body: { body: 'b'.repeat(5000), page: `/${'p'.repeat(600)}`, lang: 'l'.repeat(20), anchor: { selector: 's'.repeat(600) } } }) as Answered<Comment>;
    assert.deepEqual(
      { status: response.status, id: response.data.id, body: response.data.body.length, page: response.data.page.length, state: response.data.state, lang: response.data.lang, selector: response.data.anchor.selector.length },
      { status: 201, id: 'C-003', body: 4000, page: 500, state: 'default', lang: 'llllllllll', selector: 500 },
    );
  });
});

describe('/__styles and /__themes', () => {
  const toolkit = server((dir) => {
    const design = JSON.parse(readFileSync(join(dir, 'design.json'), 'utf8'));
    design.themes = [{ id: 'dark', title: 'Dark' }];
    design.spaces = [{ id: 'client', title: 'Client' }];
    writeFileSync(join(dir, 'design.json'), `${JSON.stringify(design, null, 2)}\n`);
  });
  const patch = (path: string, body: object) => toolkit.send('PATCH', path, { body });

  test('a style change that is not valid is 400 with the text of the problem', async () => {
    const good = { file: 'components/button/button.css', selector: '.ds-button', property: 'color', value: 'red' };
    const cases = [
      [{ ...good, file: '../x.css' }, 'Not an editable stylesheet: ../x.css'],
      [{ ...good, file: undefined }, 'Not an editable stylesheet: undefined'],
      [{ ...good, selector: 'div' }, 'Only a single class selector can be edited: div'],
      [{ ...good, property: 'Color' }, 'Not a CSS property: Color'],
      [{ ...good, value: 'a;b' }, 'Not an acceptable value: a;b'],
      [{ ...good, value: 'calc(1px' }, 'Not an acceptable value: calc(1px'],
      [{ ...good, value: "'" }, "Not an acceptable value: '"],
    ] satisfies [object, string][];
    const before = read(toolkit.dir, 'ui/components/button/button.css');
    for (const [body, text] of cases) assert.deepEqual(plain(await patch('/__styles', body)), reply(400, text));
    assert.equal(read(toolkit.dir, 'ui/components/button/button.css'), before);
  });

  test('a valid style change writes the declaration in the component stylesheet under ui/', async () => {
    const change = { file: 'components/button/button.css', selector: '.button', property: 'color', value: 'red' };
    const before = read(toolkit.dir, 'ui/components/button/button.css');
    const files = listFiles(toolkit.dir);
    assert.deepEqual(answer(await patch('/__styles', change)), found(200, change));
    assert.equal(read(toolkit.dir, 'ui/components/button/button.css'), before.replace('  color: var(--button-fg);', '  color: red;'));
    assert.deepEqual(listFiles(toolkit.dir), files);
  });

  test('the themes: the validation errors are 400', async () => {
    const cases = [
      ['PATCH', { name: 'x', value: '#fff' }, 'Not a token name: x'],
      ['PATCH', { name: '--x', value: 'a;b' }, 'Not an acceptable value: a;b'],
      ['PATCH', { theme: 'zz', name: '--x', value: '1' }, 'No theme zz'],
      ['PATCH', { name: '--x', value: '1', space: 'Bad' }, 'A space is kebab-case names separated by / (client, client/web): Bad'],
      ['PATCH', { theme: 'zz', name: '--x', value: '1', space: 'client' }, 'No theme zz'],
      ['PATCH', { name: '--x', value: '1', space: 'zz' }, 'No space zz'],
      ['PATCH', { name: '--x', value: 'a;b', space: 'client' }, 'Not an acceptable value: a;b'],
      ['PATCH', { name: '--nope', value: '#000', space: 'client' }, 'No token --nope in the :root rules of the tokens of client: add it or move it to the :root rule of a tokens.css first'],
      ['POST', { id: 'Dark' }, 'A theme id is lowercase letters, digits and dashes'],
      ['POST', { id: 'dark' }, 'The theme dark exists'],
      ['POST', { id: 'base' }, 'The theme base exists'],
      ['POST', { id: 'night', from: 'nope' }, 'No theme nope'],
      ['PUT', { id: 'nope' }, 'No theme nope'],
      ['PATCH', { name: '--color-text', value: 'calc(1px' }, 'Not an acceptable value: calc(1px'],
      ['PATCH', { name: '--color-text', value: "'", space: 'client' }, "Not an acceptable value: '"],
    ] satisfies [string, object, string][];
    const state = () => [listFiles(toolkit.dir), read(toolkit.dir, 'ui/tokens/tokens.css'), read(toolkit.dir, 'design.json')];
    const before = state();
    for (const [method, body, text] of cases) assert.deepEqual([method, body, plain(await toolkit.send(method, '/__themes', { body }))], [method, body, reply(400, text)]);
    assert.deepEqual(state(), before);
  });

  test('the themes: a method the route does not know is 405', async () => {
    assert.deepEqual(plain(await toolkit.send('DELETE', '/__themes', { body: {} })), reply(405, 'Method not allowed'));
    assert.deepEqual(plain(await toolkit.send('GET', '/__themes', { body: {} })), reply(405, 'Method not allowed'));
    assert.deepEqual(plain(await toolkit.send('GET', '/__themes')), reply(403, 'Forbidden'));
  });

  test('setting a token and creating a theme write the files under ui/, and nothing beside', async () => {
    const tokens = 'ui/tokens/tokens.css';
    const before = read(toolkit.dir, tokens);
    const files = listFiles(toolkit.dir);
    const shared = { theme: 'base', name: '--color-text', value: '#000' };
    assert.deepEqual(answer(await toolkit.send('PATCH', '/__themes', { body: { name: '--color-text', value: '#000' } })), found(200, shared));
    assert.equal(read(toolkit.dir, tokens), before.replace('  --color-text: var(--gray-950);', '  --color-text: #000;'));
    assert.deepEqual(answer(await toolkit.send('POST', '/__themes', { body: { id: 'night', title: 'Night' } })), found(201, { id: 'night', title: 'Night' }));
    assert.equal(read(toolkit.dir, 'ui/tokens/themes/night.css'), [
      "/* Theme \"Night\", copied from base. Edited on the themes page (/themes/). */",
      ":root[data-theme='night'] {",
      "  --gray-50: #f6f7f9;",
      "  --gray-200: #d9dde3;",
      "  --gray-500: #6b7280;",
      "  --gray-800: #1f2937;",
      "  --gray-950: #0b1020;",
      "  --blue-500: #2f6bff;",
      "  --blue-600: #1f56e0;",
      "  --red-600: #d93636;",
      "  --white: #ffffff;",
      "  --color-bg-base: var(--gray-50);",
      "  --color-surface: var(--white);",
      "  --color-border: var(--gray-200);",
      "  --color-text: #000;",
      "  --color-text-secondary: var(--gray-500);",
      "  --color-accent: var(--blue-500);",
      "  --color-accent-hover: var(--blue-600);",
      "  --color-on-accent: var(--white);",
      "  --color-danger: var(--red-600);",
      "  --color-focus-ring: var(--blue-500);",
      "  --font-family-ui: system-ui, -apple-system, 'Segoe UI', sans-serif;",
      "  --font-size-sm: 0.875rem;",
      "  --font-size-md: 1rem;",
      "  --font-size-lg: 1.25rem;",
      "  --font-size-xl: 1.75rem;",
      "  --font-weight-regular: 400;",
      "  --font-weight-bold: 600;",
      "  --line-height-body: 1.5;",
      "  --space-xs: 0.25rem;",
      "  --space-sm: 0.5rem;",
      "  --space-md: 1rem;",
      "  --space-lg: 1.5rem;",
      "  --space-xl: 2.5rem;",
      "  --radius-sm: 8px;",
      "  --radius-md: 12px;",
      "  --radius-full: 999px;",
      "  --shadow-card: 0 1px 3px rgb(0 0 0 / 0.08);",
      "  --touch-target-min: 44px;",
      "  --layout-sidebar-width: 240px;",
      "  --layout-content-max-width: 1100px;",
      "  --duration-fast: 120ms;",
      "}",
      "",
    ].join('\n'));
    const own = { theme: 'base', name: '--color-text', value: '#111', space: 'client' };
    assert.deepEqual(answer(await toolkit.send('PATCH', '/__themes', { body: { name: '--color-text', value: '#111', space: 'client' } })), found(200, own));
    assert.equal(read(toolkit.dir, 'ui/client/tokens/tokens.css'), '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n:root {\n  --color-text: #111;\n}\n');
    assert.deepEqual(listFiles(toolkit.dir), [...files, 'ui/client/tokens/tokens.css', 'ui/tokens/themes/night.css'].sort());
  });

  test('PUT makes a theme the theme of the application, and writes design.json', async () => {
    assert.deepEqual(answer(await toolkit.send('PUT', '/__themes', { body: { id: 'dark' } })), found(200, { theme: 'dark' }));
    assert.equal((readJson(toolkit.dir, 'design.json') as DesignConfig).theme, 'dark');
    assert.deepEqual(answer(await toolkit.send('PUT', '/__themes', { body: { id: 'base' } })), found(200, { theme: 'base' }));
    assert.equal((readJson(toolkit.dir, 'design.json') as DesignConfig).theme, 'base');
  });
});

describe('/__styles and /__themes: a stylesheet that cannot be rewritten', () => {
  const BUTTON = 'ui/components/button/button.css';
  const BASE_STYLES = 'ui/styles/base.css';
  const DAMAGED = 'ui/tokens/themes/dark.css';
  const LATIN = 'ui/tokens/themes/latin.css';
  const UNLISTED = 'ui/tokens/themes/night.css';
  // a Latin-1 comment: not UTF-8
  const latin1 = (text: string) => Buffer.from(`${text}/* é */\n`, 'latin1');
  const toolkit = server((dir) => {
    const design = readJson(dir, 'design.json') as DesignConfig;
    design.themes = [{ id: 'dark', title: 'Dark' }, { id: 'latin', title: 'Latin' }];
    writeFileSync(join(dir, 'design.json'), `${JSON.stringify(design, null, 2)}\n`);
    mkdirSync(join(dir, 'ui/tokens/themes'), { recursive: true });
    writeFileSync(join(dir, BUTTON), '.button {\n  color: red;\n');
    writeFileSync(join(dir, BASE_STYLES), latin1('.button { color: red; }\n'));
    writeFileSync(join(dir, DAMAGED), ":root[data-theme='dark'] {\n  --color-text: #eee;\n");
    writeFileSync(join(dir, LATIN), latin1(":root[data-theme='latin'] {\n  --color-text: #eee;\n}\n"));
    writeFileSync(join(dir, UNLISTED), ':root {\n  --mine: 1;\n}\n');
  });
  const damaged = (path: string) => `${path} cannot be edited safely: a brace is not closed (line 1). Correct the file first`;
  const notUtf8 = (path: string) => `${path} is not UTF-8 text: save it as UTF-8 first`;
  const style = (file: string) => ({ file, selector: '.button', property: 'color', value: 'blue' });

  // the answer is 400 with the text, and every file keeps its bytes
  async function refused(method: string, route: string, body: object, text: string) {
    const bytes = () => listFiles(toolkit.dir).map((path) => [path, readFileSync(join(toolkit.dir, path))]);
    const [before, entries] = [bytes(), entriesOf(toolkit.dir)];
    assert.deepEqual(plain(await toolkit.send(method, route, { body })), reply(400, text));
    assert.deepEqual([bytes(), entriesOf(toolkit.dir)], [before, entries]);
  }

  test('a damaged stylesheet: a style change, a token change and a theme creation are 400', async () => {
    await refused('PATCH', '/__styles', style('components/button/button.css'), damaged(BUTTON));
    await refused('PATCH', '/__themes', { theme: 'dark', name: '--color-text', value: '#000' }, damaged(DAMAGED));
    await refused('POST', '/__themes', { id: 'dusk', from: 'dark' }, damaged(DAMAGED));
  });

  test('a stylesheet that is not UTF-8: a style change, a token change and a theme creation are 400', async () => {
    await refused('PATCH', '/__styles', style('styles/base.css'), notUtf8(BASE_STYLES));
    await refused('PATCH', '/__themes', { theme: 'latin', name: '--color-text', value: '#000' }, notUtf8(LATIN));
    await refused('POST', '/__themes', { id: 'dusk', from: 'latin' }, notUtf8(LATIN));
  });

  test('a theme file design.json does not list is not written over', async () => {
    await refused('POST', '/__themes', { id: 'night' }, `The file ${UNLISTED} exists and design.json does not list its theme: list it there, rename the file or delete it`);
  });
});

describe('/__texts', () => {
  const toolkit = server();
  const title = { key: 'home.title', forms: ['home.title'], languages: ['en', 'fr'], defaultLanguage: 'en', values: { 'home.title': { en: 'Home', fr: 'Accueil' } }, level: '', uses: ['pages/home/index.html'] };

  test('GET reads a text in every language, with the files that use it', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__texts?key=home.title')), found(200, title));
    assert.deepEqual(answer(await toolkit.send('GET', '/__texts?key=home.title&space=')), found(200, title));
    assert.deepEqual(answer(await toolkit.send('GET', '/__texts?key=home.title&space=client')), found(200, title));
  });

  test('GET of a count gives its plural forms', async () => {
    const response = await toolkit.send('GET', '/__texts?key=home.list.count') as Answered<TextReading>;
    assert.deepEqual(response.data.forms, ['home.list.count.one', 'home.list.count.other']);
    assert.deepEqual(response.data.values, {
      'home.list.count.one': { en: '{count} item', fr: '{count} élément' },
      'home.list.count.other': { en: '{count} items', fr: '{count} éléments' },
    });
  });

  test('GET errors are 404 with the text of the problem', async () => {
    const cases = [
      ['/__texts', 'Not a text key: null'],
      ['/__texts?key=home', 'Not a text key: home'],
      ['/__texts?key=zz.yy', 'Unknown text key: zz.yy'],
      ['/__texts?key=home.title&space=Bad', 'A space is kebab-case names separated by / (client, client/web): Bad'],
    ] satisfies [string, string][];
    for (const [path, text] of cases) assert.deepEqual([path, plain(await toolkit.send('GET', path))], [path, reply(404, text)]);
  });

  test('PATCH writes one text where it lives, keys sorted, and says what it replaced', async () => {
    assert.deepEqual(answer(await toolkit.send('PATCH', '/__texts', { body: { lang: 'fr', key: 'home.title', value: 'Salut' } })), found(200, { lang: 'fr', key: 'home.title', value: 'Salut', before: 'Accueil', level: '' }));
    const file = read(toolkit.dir, 'ui/i18n/fr.json');
    assert.deepEqual(file.split('\n').filter((line) => line.includes('"home.title"')), ['  "home.title": "Salut",']);
    assert.equal(file.slice(-2), '}\n');
    assert.deepEqual(Object.keys(JSON.parse(file)), Object.keys(JSON.parse(file)).sort());
    // the key asked is in the values
    assert.equal((await toolkit.send('GET', '/__texts?key=home.title') as Answered<TextReading>).data.values['home.title']!.fr, 'Salut');
  });

  test('PATCH keeps the placeholders, except in a plural form', async () => {
    const send = (key: string, value: string) => toolkit.send('PATCH', '/__texts', { body: { lang: 'fr', key, value } });
    assert.deepEqual(plain(await send('home.title', 'Hi {zz}')), reply(400, 'The placeholders must stay {} (unknown: {zz})'));
    assert.equal((await send('home.list.count.other', 'plusieurs')).status, 200);
    assert.equal((await send('home.list.count.other', '{count} fois')).status, 200);
    assert.deepEqual(plain(await send('home.list.count.other', '{other}')), reply(400, 'The placeholders must stay {count} (unknown: {other})'));
  });

  test('PATCH errors are 400 with the text of the problem', async () => {
    const lengthText = 'A text cannot be empty, longer than 2000 characters, or hold control characters';
    const cases = [
      [{ lang: 'xx', key: 'home.title', value: 'a' }, 'Not a language of the design: xx'],
      [{ lang: 'fr', key: 'home', value: 'a' }, 'Not a text key: home'],
      [{ lang: 'fr', key: 'home.title', value: ' ' }, lengthText],
      [{ lang: 'fr', key: 'home.title', value: 'a'.repeat(2001) }, lengthText],
      [{ lang: 'fr', key: 'home.title', value: 'a\u0001b' }, lengthText],
      [{ lang: 'fr', key: 'a.b', value: 'x' }, 'Unknown text key: a.b (an agent adds new keys)'],
      [{ lang: 'fr', key: 'home.title', value: 'a', space: 'Bad' }, 'A space is kebab-case names separated by / (client, client/web): Bad'],
    ] satisfies [object, string][];
    for (const [body, text] of cases) assert.deepEqual(plain(await toolkit.send('PATCH', '/__texts', { body })), reply(400, text));
  });
});

describe('/__wireframes, /__diagrams and /__shapes', () => {
  const toolkit = server();
  const SHAPES = ['browser', 'circle', 'cloud', 'database', 'diamond', 'document', 'mobile', 'note', 'queue', 'rect', 'rounded', 'server', 'text', 'user', 'zone'];

  test('GET lists the wireframes and reads one', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__wireframes')), found(200, [{ id: 'home', title: 'Home (example)', page: 'home', width: 375, height: 812, elements: 6, notes: 4, updated: '2026-12-12' }]));
    const one = await toolkit.send('GET', '/__wireframes?id=home') as Answered<Wireframe>;
    assert.deepEqual(
      { status: one.status, id: one.data.id, title: one.data.title, width: one.data.width, ids: one.data.elements.map((element) => element.id), types: one.data.elements.map((element) => element.type) },
      { status: 200, id: 'home', title: 'Home (example)', width: 375, ids: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'], types: ['box', 'heading', 'button', 'text', 'list', 'note'] },
    );
  });

  test('GET of a wireframe that is not there, or of a bad id, is 404', async () => {
    const missing = await toolkit.send('GET', '/__wireframes?id=nope');
    assert.equal(missing.status, 404);
    assert.match(missing.text, new RegExp(`^ENOENT: no such file or directory, open '.*${SEP}ui${SEP}wireframes${SEP}nope\\.json'$`));
    assert.deepEqual(plain(await toolkit.send('GET', '/__wireframes?id=Bad')), reply(404, 'Not a wireframe id: Bad'));
    assert.deepEqual(plain(await toolkit.send('GET', '/__wireframes?id=../x')), reply(404, 'Not a wireframe id: ../x'));
  });

  test('PUT saves a wireframe (normalized) with its JSON and its image', async () => {
    const wireframe = { id: 'mobile/new', title: 'New', width: 300, height: 200, elements: [{ id: 'e1', type: 'button', x: 1, y: 2, w: 30, h: 10, text: 'Go' }] };
    const saved = { id: 'mobile/new', title: 'New', page: null, width: 300, height: 240, note: '', elements: [{ id: 'e1', type: 'button', x: 1, y: 2, w: 30, h: 10, text: 'Go', note: '' }], updated: today() };
    assert.deepEqual(answer(await toolkit.send('PUT', '/__wireframes', { body: { wireframe } })), found(200, saved));
    assert.deepEqual(readJson(toolkit.dir, 'ui/wireframes/mobile/new.json'), saved);
    assert.equal(read(toolkit.dir, 'ui/wireframes/mobile/new.svg').slice(0, 5), '<svg ');
    assert.equal((await toolkit.send('GET', '/__wireframes') as Answered<WireframeRow[]>).data.map((item) => item.id).join(), 'home,mobile/new');
  });

  test('PUT of something that is not a wireframe is 400', async () => {
    const text = 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): ';
    assert.deepEqual(plain(await toolkit.send('PUT', '/__wireframes', { body: { wireframe: { id: 'Bad' } } })), reply(400, `${text}Bad`));
    assert.deepEqual(plain(await toolkit.send('PUT', '/__wireframes', { body: {} })), reply(400, text));
  });

  test('POST moves a wireframe and the documents that show it follow; it refuses to overwrite', async () => {
    const moved = await toolkit.send('POST', '/__wireframes', { body: { from: 'mobile/new', to: 'other/new' } }) as Answered<Wireframe>;
    assert.deepEqual({ status: moved.status, id: moved.data.id }, { status: 200, id: 'other/new' });
    assert.deepEqual(listFiles(join(toolkit.dir, 'ui/wireframes')), ['home.json', 'home.svg', 'mobile/.gitkeep', 'other/new.json', 'other/new.svg']);
    assert.deepEqual(plain(await toolkit.send('POST', '/__wireframes', { body: { from: 'other/new', to: 'home' } })), reply(400, 'home already exists'));
    await toolkit.send('POST', '/__wireframes', { body: { from: 'home', to: 'screens/home' } });
    assert.deepEqual(embeds(read(toolkit.dir, 'documents/features/home.md')), [
      '![Wireframe: Home (example)](../../ui/wireframes/screens/home.svg "dezaign:wireframe/screens/home")',
      '[Page: Home, empty](../../ui/pages/home/index.html "dezaign:page/home?state=empty")',
    ]);
    const missing = await toolkit.send('POST', '/__wireframes', { body: { from: 'zz', to: 'yy' } });
    assert.equal(missing.status, 400);
    assert.match(missing.text, /^ENOENT: no such file or directory, open /);
  });

  test('DELETE removes the JSON and the image', async () => {
    assert.deepEqual(answer(await toolkit.send('DELETE', '/__wireframes', { body: { id: 'other/new' } })), found(200, { id: 'other/new' }));
    assert.deepEqual(listFiles(join(toolkit.dir, 'ui/wireframes')), ['mobile/.gitkeep', 'other/.gitkeep', 'screens/home.json', 'screens/home.svg']);
    assert.deepEqual(plain(await toolkit.send('DELETE', '/__wireframes', { body: {} })), reply(400, 'Not a wireframe id: undefined'));
  });

  test('the diagrams: list, read, save, move, delete', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__diagrams')), found(200, [{ id: 'overview', title: 'System overview (example)', nodes: 9, links: 8, notes: 3, updated: '2026-12-12' }]));
    const one = await toolkit.send('GET', '/__diagrams?id=overview') as Answered<Diagram>;
    assert.deepEqual({ status: one.status, width: one.data.width, nodes: one.data.nodes.length, links: one.data.links.length }, { status: 200, width: 1120, nodes: 9, links: 8 });
    const saved = { id: 'back/new', title: 'N', note: '', width: 320, height: 240, nodes: [], links: [], updated: today() };
    assert.deepEqual(answer(await toolkit.send('PUT', '/__diagrams', { body: { diagram: { id: 'back/new', title: 'N', nodes: [], links: [] } } })), found(200, saved));
    assert.equal(read(toolkit.dir, 'architecture/diagrams/back/new.svg').slice(0, 5), '<svg ');
    assert.deepEqual(answer(await toolkit.send('POST', '/__diagrams', { body: { from: 'back/new', to: 'new2' } })), found(200, { ...saved, id: 'new2' }));
    assert.deepEqual(answer(await toolkit.send('DELETE', '/__diagrams', { body: { id: 'new2' } })), found(200, { id: 'new2' }));
    await toolkit.send('POST', '/__diagrams', { body: { from: 'overview', to: 'x/overview' } });
    assert.deepEqual(embeds(read(toolkit.dir, 'architecture/docs/overview.md')), ['![Diagram: System overview (example)](../diagrams/x/overview.svg "dezaign:diagram/x/overview")']);
  });

  test('a diagram colour named as a property every object has is saved as default, with its JSON and its image', async () => {
    const node = { id: 'n1', shape: 'rect', x: 0, y: 0, w: 80, h: 40, color: 'constructor' };
    const saved = { id: 'colour', title: 'C', note: '', width: 320, height: 240, nodes: [{ ...node, label: '', note: '', color: 'default' }], links: [], updated: today() };
    assert.deepEqual(answer(await toolkit.send('PUT', '/__diagrams', { body: { diagram: { id: 'colour', title: 'C', nodes: [node], links: [] } } })), found(200, saved));
    assert.deepEqual(readJson(toolkit.dir, 'architecture/diagrams/colour.json'), saved);
    assert.equal(read(toolkit.dir, 'architecture/diagrams/colour.svg').slice(0, 5), '<svg ');
  });

  test('the errors of the diagrams are 404 on a read and 400 on a write', async () => {
    const cases = [
      ['GET', '/__diagrams?id=Bad', undefined, 404, 'Not a diagram id: Bad'],
      ['PUT', '/__diagrams', { diagram: { id: 'Bad' } }, 400, 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (backend/payments): Bad'],
      ['DELETE', '/__diagrams', {}, 400, 'Not a diagram id: undefined'],
      ['POST', '/__diagrams', { from: 'x/overview', to: 'x/overview' }, 400, 'x/overview already exists'],
    ] satisfies [string, string, object | undefined, number, string][];
    for (const [method, path, body, status, text] of cases) assert.deepEqual([method, path, plain(await toolkit.send(method, path, { body }))], [method, path, reply(status, text)]);
    const missing = await toolkit.send('GET', '/__diagrams?id=nope');
    assert.equal(missing.status, 404);
    assert.match(missing.text, new RegExp(`^ENOENT: no such file or directory, open '.*${SEP}architecture${SEP}diagrams${SEP}nope\\.json'$`));
  });

  test('GET /__shapes lists the shapes of the toolkit, whatever the method, with no origin needed', async () => {
    const response = await toolkit.send('GET', '/__shapes', { origin: null }) as Answered<ListedShape[]>;
    assert.deepEqual({ status: response.status, type: response.type, cache: response.cache, ids: response.data.map((shape) => shape.id) }, { status: 200, type: JSON_TYPE, cache: 'no-store', ids: SHAPES });
    assert.deepEqual(response.data.find((shape) => shape.id === 'rect'), {
      id: 'rect', label: 'Box', title: 'Box', viewBox: '0 0 160 80', text: 'inside', fit: 'stretch', zone: false, note: false,
      inner: '<rect class="fill" x="1" y="1" width="158" height="78" stroke="currentColor" stroke-width="2"/>', source: 'toolkit',
    });
    assert.equal((await toolkit.send('POST', '/__shapes', { body: {} }) as Answered<ListedShape[]>).data.length, 15);
  });
});

describe('/__documents', () => {
  // the day a document was changed is the time of its file, which a clone sets: given here
  const toolkit = server((dir) => {
    const noon = new Date('2026-03-04T12:00:00.000Z');
    for (const path of ['documents/features/home.md', 'architecture/docs/overview.md']) utimesSync(join(dir, path), noon, noon);
  });
  const NOT_A_DOCUMENT = (path: string) => `Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`;

  test('GET lists the documents of a root, and reads one', async () => {
    const home = { path: 'documents/features/home.md', title: 'Home (example feature)', folder: 'features', updated: '2026-03-04' };
    assert.deepEqual(answer(await toolkit.send('GET', '/__documents')), found(200, [home]));
    assert.deepEqual(answer(await toolkit.send('GET', '/__documents?root=documents')), found(200, [home]));
    assert.deepEqual(answer(await toolkit.send('GET', '/__documents?root=architecture/docs')), found(200, [{ path: 'architecture/docs/overview.md', title: 'Architecture overview (example)', folder: '', updated: '2026-03-04' }]));
    const one = await toolkit.send('GET', '/__documents?path=documents/features/home.md') as Answered<DocumentText>;
    assert.deepEqual({ status: one.status, path: one.data.path, text: one.data.text === read(toolkit.dir, 'documents/features/home.md') }, { status: 200, path: 'documents/features/home.md', text: true });
  });

  test('GET errors are 404', async () => {
    assert.deepEqual(plain(await toolkit.send('GET', '/__documents?root=x')), reply(404, 'Not a documents folder: x'));
    const missing = await toolkit.send('GET', '/__documents?path=documents/nope.md');
    assert.equal(missing.status, 404);
    assert.match(missing.text, new RegExp(`^ENOENT: no such file or directory, open '.*${SEP}documents${SEP}nope\\.md'$`));
  });

  test('a path that leaves the documents is refused, on a read and on a write', async () => {
    for (const path of ['documents/../design.json', 'documents/../../x.md', '../comments.json', 'documents/a.txt', 'documents//a.md']) {
      assert.deepEqual([path, plain(await toolkit.send('GET', `/__documents?path=${encodeURIComponent(path)}`))], [path, reply(404, NOT_A_DOCUMENT(path))]);
    }
    for (const path of ['documents/../x.md', 'documents/a.txt']) {
      assert.deepEqual(plain(await toolkit.send('PUT', '/__documents', { body: { path, text: 'x' } })), reply(400, NOT_A_DOCUMENT(path)));
    }
    assert.deepEqual(listFiles(toolkit.dir).filter((path) => !path.includes('/')), ['comments.json', 'design.json']);
  });

  test('PUT writes a document (with a final newline), create refuses an existing one', async () => {
    assert.deepEqual(answer(await toolkit.send('PUT', '/__documents', { body: { path: 'documents/notes/a.md', text: '# A\n\nhello', create: true } })), found(200, { path: 'documents/notes/a.md' }));
    assert.equal(read(toolkit.dir, 'documents/notes/a.md'), '# A\n\nhello\n');
    assert.deepEqual(plain(await toolkit.send('PUT', '/__documents', { body: { path: 'documents/notes/a.md', text: 'x', create: true } })), reply(400, 'documents/notes/a.md already exists'));
    assert.equal((await toolkit.send('PUT', '/__documents', { body: { path: 'documents/notes/a.md', text: '# A2' } })).status, 200);
    assert.deepEqual((await toolkit.send('GET', '/__documents') as Answered<DocumentRow[]>).data.map((item) => [item.path, item.title, item.folder]), [['documents/features/home.md', 'Home (example feature)', 'features'], ['documents/notes/a.md', 'A2', 'notes']]);
  });

  test('POST moves a document, its links to the canvases follow, and it refuses to overwrite', async () => {
    assert.deepEqual(answer(await toolkit.send('POST', '/__documents', { body: { from: 'documents/features/home.md', to: 'documents/deep/er/home.md' } })), found(200, { path: 'documents/deep/er/home.md' }));
    const text = read(toolkit.dir, 'documents/deep/er/home.md');
    assert.deepEqual(embeds(text), [
      '![Wireframe: Home (example)](../../../ui/wireframes/home.svg "dezaign:wireframe/home")',
      '[Page: Home, empty](../../../ui/pages/home/index.html "dezaign:page/home?state=empty")',
    ]);
    assert.deepEqual(listFiles(join(toolkit.dir, 'documents')), ['deep/er/home.md', 'features/.gitkeep', 'notes/a.md']);
    assert.deepEqual(plain(await toolkit.send('POST', '/__documents', { body: { from: 'documents/deep/er/home.md', to: 'documents/notes/a.md' } })), reply(400, 'documents/notes/a.md already exists'));
    const missing = await toolkit.send('POST', '/__documents', { body: { from: 'documents/zz.md', to: 'documents/yy.md' } });
    assert.equal(missing.status, 400);
    assert.match(missing.text, /^ENOENT: no such file or directory, rename /);
  });

  test('DELETE removes a document and says so even when it was not there', async () => {
    assert.deepEqual(answer(await toolkit.send('DELETE', '/__documents', { body: { path: 'documents/notes/a.md' } })), found(200, { path: 'documents/notes/a.md' }));
    assert.deepEqual(listFiles(join(toolkit.dir, 'documents')), ['deep/er/home.md', 'features/.gitkeep', 'notes/.gitkeep']);
    assert.deepEqual(answer(await toolkit.send('DELETE', '/__documents', { body: { path: 'documents/notes/a.md' } })), found(200, { path: 'documents/notes/a.md' }));
    assert.deepEqual(plain(await toolkit.send('DELETE', '/__documents', { body: {} })), reply(400, NOT_A_DOCUMENT('undefined')));
  });
});

// not a behavior of 0.1.x: changed on purpose by DT-72
describe('a file that is not UTF-8', () => {
  const COMMENTS = 'comments.json';
  const DESIGN = 'design.json';
  const TEXTS = 'ui/i18n/fr.json';
  const DOCUMENT = 'documents/notes/latin.md';
  const WIREFRAME = 'ui/wireframes/home.json';
  const DIAGRAM = 'architecture/diagrams/overview.json';
  // written in Latin-1, where é is one byte that UTF-8 cannot read
  const latin1 = (dir: string, path: string, text: string) => writeFileSync(join(dir, path), Buffer.from(text, 'latin1'));
  // the same, for a file of the example: the byte is put inside the first text that holds `after`
  const damage = (dir: string, path: string, after: string) => {
    const bytes = readFileSync(join(dir, path));
    assert.notEqual(bytes.indexOf(after), -1, path);
    const at = bytes.indexOf(after) + after.length;
    writeFileSync(join(dir, path), Buffer.concat([bytes.subarray(0, at), Buffer.from([0xe9]), bytes.subarray(at)]));
  };
  const toolkit = server((dir) => {
    const design = readJson(dir, DESIGN) as DesignConfig;
    design.spaces = [{ id: 'client', title: 'Client' }];
    writeFileSync(join(dir, DESIGN), `${JSON.stringify(design, null, 2)}\n`);
    damage(dir, DESIGN, '"name": "My application');
    latin1(dir, COMMENTS, '{ "comments": [{ "id": "C-001", "status": "open", "page": "/pages/home/", "body": "café", "history": [] }] }\n');
    damage(dir, TEXTS, '": "');
    mkdirSync(join(dir, 'documents/notes'), { recursive: true });
    latin1(dir, DOCUMENT, '# Café\n');
    damage(dir, WIREFRAME, '"title": "');
    damage(dir, DIAGRAM, '"title": "');
  });
  const notUtf8 = (path: string) => `${path} is not UTF-8 text: save it as UTF-8 first`;

  // the answer is 400 with the text, and every file keeps its bytes
  async function refused(method: string, route: string, body: object, path: string) {
    const bytes = () => listFiles(toolkit.dir).map((file) => [file, readFileSync(join(toolkit.dir, file))]);
    const [before, entries] = [bytes(), entriesOf(toolkit.dir)];
    assert.deepEqual(plain(await toolkit.send(method, route, { body })), reply(400, notUtf8(path)));
    assert.deepEqual([bytes(), entriesOf(toolkit.dir)], [before, entries]);
  }

  test('the comments, a text, a canvas, a folder and a space: every write is 400 and changes nothing', async () => {
    await refused('POST', '/__comments', { body: 'x', page: '/pages/home/' }, COMMENTS);
    await refused('PATCH', '/__comments/C-001', { body: 'new' }, COMMENTS);
    await refused('DELETE', '/__comments/C-001', {}, COMMENTS);
    await refused('PATCH', '/__texts', { lang: 'fr', key: 'home.title', value: 'Salut' }, TEXTS);
    await refused('PUT', '/__wireframes', { wireframe: { id: 'home' } }, WIREFRAME);
    await refused('POST', '/__wireframes', { from: 'home', to: 'screens/home' }, WIREFRAME);
    await refused('PUT', '/__diagrams', { diagram: { id: 'overview', title: 'N', nodes: [], links: [] } }, DIAGRAM);
    await refused('POST', '/__folders', { area: 'pages', action: 'create', path: 'flows' }, DESIGN);
    await refused('POST', '/__spaces', { action: 'rename', id: 'client', to: 'front' }, DESIGN);
  });

  test('a document and a wireframe are still read', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', `/__documents?path=${DOCUMENT}`)), found(200, { path: DOCUMENT, text: '# Caf\uFFFD\n' }));
    const wireframe = await toolkit.send('GET', '/__wireframes?id=home') as Answered<Wireframe>;
    assert.deepEqual([wireframe.status, wireframe.data.title], [200, '\uFFFDHome (example)']);
  });

  test('a document saved as UTF-8 meanwhile does not take the damaged text of the editor; a reload does it', async () => {
    const put = (text: string) => toolkit.send('PUT', '/__documents', { body: { path: DOCUMENT, text } });
    const damaged = (await toolkit.send('GET', `/__documents?path=${DOCUMENT}`) as Answered<DocumentText>).data.text;
    await refused('PUT', '/__documents', { path: DOCUMENT, text: damaged }, DOCUMENT);

    writeFileSync(join(toolkit.dir, DOCUMENT), '# Café\n');
    assert.deepEqual(plain(await put(damaged)), reply(400, `The new text for ${DOCUMENT} holds damaged characters (U+FFFD) and the saved one does not: reload the page, then make your changes again`));
    assert.equal(read(toolkit.dir, DOCUMENT), '# Café\n');

    const reloaded = (await toolkit.send('GET', `/__documents?path=${DOCUMENT}`) as Answered<DocumentText>).data.text;
    assert.deepEqual(answer(await put(`${reloaded}au lait\n`)), found(200, { path: DOCUMENT }));
    assert.equal(read(toolkit.dir, DOCUMENT), '# Café\nau lait\n');
  });
});

describe('/__folders', () => {
  const toolkit = server();
  const post = (body: object) => toolkit.send('POST', '/__folders', { body });

  test('GET lists the folders of a part', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__folders?area=documents')), found(200, ['features']));
    assert.deepEqual(answer(await toolkit.send('GET', '/__folders?area=components')), found(200, ['test']));
    assert.deepEqual(answer(await toolkit.send('GET', '/__folders?area=pages')), found(200, []));
    assert.deepEqual(answer(await toolkit.send('GET', '/__folders?area=diagrams')), found(200, []));
  });

  test('GET of a part that has no folders is 404', async () => {
    const list = '(wireframes, diagrams, documents, architecture-docs, pages, components)';
    assert.deepEqual(plain(await toolkit.send('GET', '/__folders?area=x')), reply(404, `Not a part with folders: x ${list}`));
    assert.deepEqual(plain(await toolkit.send('GET', '/__folders')), reply(404, `Not a part with folders: null ${list}`));
  });

  test('create, rename and delete a folder of documents', async () => {
    assert.deepEqual(answer(await post({ area: 'documents', action: 'create', path: 'plans/v1' })), found(200, { folder: 'plans/v1' }));
    assert.deepEqual(listFiles(join(toolkit.dir, 'documents/plans')), ['v1/.gitkeep']);
    assert.deepEqual(plain(await post({ area: 'documents', action: 'create', path: 'plans/v1' })), reply(400, 'The folder plans/v1 already exists'));
    assert.deepEqual(plain(await post({ area: 'documents', action: 'create', path: 'Bad' })), reply(400, 'A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): Bad'));
    assert.deepEqual(answer(await post({ area: 'documents', action: 'rename', path: 'plans', to: 'roadmap' })), found(200, { folder: 'roadmap' }));
    assert.deepEqual((await toolkit.send('GET', '/__folders?area=documents')).data, ['features', 'roadmap', 'roadmap/v1']);
    assert.deepEqual(answer(await post({ area: 'documents', action: 'delete', path: 'roadmap/v1' })), found(200, { folder: 'roadmap/v1' }));
  });

  test('move an item into a folder; a folder that holds a file is not deleted', async () => {
    assert.deepEqual(answer(await post({ area: 'documents', action: 'move', id: 'documents/features/home.md', to: 'roadmap' })), found(200, { id: 'documents/roadmap/home.md' }));
    assert.deepEqual(plain(await post({ area: 'documents', action: 'delete', path: 'roadmap' })), reply(400, 'The folder roadmap is not empty (1 file(s)): move or delete what it holds first'));
    assert.deepEqual(plain(await post({ area: 'documents', action: 'delete', path: 'zzz' })), reply(400, 'No folder zzz'));
  });

  test('the folders of wireframes follow their items', async () => {
    assert.deepEqual(answer(await post({ area: 'wireframes', action: 'create', path: 'a/b' })), found(200, { folder: 'a/b' }));
    assert.deepEqual(answer(await post({ area: 'wireframes', action: 'rename', path: 'a', to: 'c' })), found(200, { folder: 'c' }));
    assert.deepEqual(answer(await post({ area: 'wireframes', action: 'move', id: 'home', to: 'c/b' })), found(200, { id: 'c/b/home' }));
    assert.deepEqual((await toolkit.send('GET', '/__folders?area=wireframes')).data, ['c', 'c/b']);
    assert.deepEqual(listFiles(join(toolkit.dir, 'ui/wireframes')), ['c/.gitkeep', 'c/b/home.json', 'c/b/home.svg']);
  });

  test('a part given as an array of one name is 400, and nothing moves', async () => {
    const before = entriesOf(join(toolkit.dir, 'ui/wireframes'));
    const list = '(wireframes, diagrams, documents, architecture-docs, pages, components)';
    assert.deepEqual(plain(await post({ area: ['wireframes'], action: 'rename', path: 'c', to: 'd' })), reply(400, `Not a part with folders: wireframes ${list}`));
    assert.deepEqual(entriesOf(join(toolkit.dir, 'ui/wireframes')), before);
  });

  test('the folders of pages are kept in design.json', async () => {
    assert.deepEqual(answer(await post({ area: 'pages', action: 'create', path: 'flows' })), found(200, { folder: 'flows' }));
    assert.deepEqual(answer(await post({ area: 'pages', action: 'move', id: 'home', to: 'flows' })), found(200, { id: 'home' }));
    assert.deepEqual(plain(await post({ area: 'pages', action: 'delete', path: 'flows' })), reply(400, 'The folder flows is not empty: home'));
    assert.deepEqual(plain(await post({ area: 'pages', action: 'rename', path: 'flows', to: 'flows/x' })), reply(400, 'A folder cannot go into itself: flows → flows/x'));
    assert.deepEqual(plain(await post({ area: 'pages', action: 'rename', path: 'zzz', to: 'y' })), reply(400, 'No folder zzz'));
    assert.deepEqual(plain(await post({ area: 'pages', action: 'move', id: 'nope', to: 'flows' })), reply(400, 'No page nope in design.json'));
    assert.deepEqual(plain(await post({ area: 'pages', action: 'create', path: 'flows', space: 'zz' })), reply(400, 'No space zz'));
    const design = readJson(toolkit.dir, 'design.json') as DesignConfig;
    // the example design has pages
    assert.deepEqual({ folder: design.pages[0]!.folder, folders: design.folders }, { folder: 'flows', folders: { components: ['test'], pages: ['flows'] } });
  });

  test('an unknown action is 400', async () => {
    assert.deepEqual(plain(await post({ area: 'documents', action: 'zap' })), reply(400, 'Unknown action: zap'));
  });
});

describe('/__spaces', () => {
  const toolkit = server();
  const post = (body: object) => toolkit.send('POST', '/__spaces', { body });
  const shared = { id: '', title: '', files: { tokens: true, themes: [], styles: ['base.css'], i18n: ['en', 'fr'], components: true, spec: true } };

  test('GET describes the shared space and the files it has', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__spaces')), found(200, [shared]));
  });

  test('create a space (the spaces above it come with it), update it, give it a spec', async () => {
    assert.deepEqual(answer(await post({ action: 'create', id: 'client/web', title: 'Web', platform: 'web' })), found(200, { id: 'client/web' }));
    assert.deepEqual(answer(await post({ action: 'update', id: 'client', title: 'Cli', platform: 'mobile' })), found(200, { id: 'client', title: 'Cli', platform: 'mobile' }));
    assert.deepEqual(answer(await post({ action: 'spec', id: 'client/web' })), found(200, { id: 'client/web' }));
    assert.deepEqual(listFiles(join(toolkit.dir, 'ui/client')), ['web/spec/screens.json', 'web/spec/index.html'].sort());
    assert.equal(read(toolkit.dir, 'ui/client/web/spec/screens.json'), '[{ "name": "spec", "viewports": ["desktop"] }]\n');
    assert.deepEqual((readJson(toolkit.dir, 'design.json') as DesignConfig).spaces, [{ id: 'client', title: 'Cli', platform: 'mobile' }, { id: 'client/web', title: 'Web', platform: 'web' }]);
  });

  test('the errors of the spaces are 400 with the text of the problem', async () => {
    const cases = [
      [{ action: 'create', id: 'client/web' }, 'The space client/web already exists'],
      [{ action: 'create', id: 'Client' }, 'A space is kebab-case names separated by / (client, client/web): Client'],
      [{ action: 'create', id: 'pages' }, '"pages" is a folder of the design, not a space name'],
      [{ action: 'create', id: 'x', platform: 'tv' }, 'A platform is web, mobile, desktop'],
      [{ action: 'update', id: 'zz' }, 'No space zz'],
      [{ action: 'spec', id: 'client/web' }, 'The space client/web already has its spec'],
      [{ action: 'move', kind: 'x', id: 'settings' }, 'Only a page or a component moves into another space'],
      [{ action: 'zap' }, 'Unknown action: zap'],
    ] satisfies [{ action: string; [field: string]: string }, string][];
    for (const [body, text] of cases) assert.deepEqual([body.action, plain(await post(body))], [body.action, reply(400, text)]);
  });

  test('move a page and a component into a space, then rename the space', async () => {
    assert.deepEqual(answer(await post({ action: 'move', kind: 'pages', id: 'settings', from: '', to: 'client/web' })), found(200, { id: 'settings', space: 'client/web', texts: 0, kept: [] }));
    assert.deepEqual(answer(await post({ action: 'move', kind: 'components', id: 'button', from: '', to: 'client/web' })), found(200, { id: 'button', space: 'client/web', texts: 0, kept: [] }));
    assert.deepEqual(listFiles(join(toolkit.dir, 'ui/client')), [
      'web/components/button/button.css', 'web/components/button/button.js', 'web/components/button/button.md', 'web/components/button/demo.html', 'web/components/button/screens.json',
      'web/components/components.css', 'web/components/index.js', 'web/pages/settings/index.html', 'web/pages/settings/page.md', 'web/pages/settings/screens.json',
      'web/spec/index.html', 'web/spec/screens.json',
    ]);
    assert.deepEqual(answer(await post({ action: 'rename', id: 'client', to: 'front' })), found(200, { id: 'front' }));
    assert.deepEqual((await toolkit.send('GET', '/__spaces') as Answered<DescribedSpace[]>).data.map((space) => space.id), ['', 'front', 'front/web']);
    assert.deepEqual((readJson(toolkit.dir, 'design.json') as DesignConfig).pages.map((page) => [page.id, page.space]), [['home', undefined], ['settings', 'front/web']]);
  });

  test('a space that holds something is not deleted; an empty one is', async () => {
    assert.deepEqual(plain(await post({ action: 'delete', id: 'front/web' })), reply(400, 'The space front/web is not empty: settings, button'));
    assert.deepEqual(plain(await post({ action: 'delete', id: 'front' })), reply(400, 'The space front holds other spaces: front/web'));
    await post({ action: 'create', id: 'empty' });
    assert.deepEqual(answer(await post({ action: 'delete', id: 'empty' })), found(200, { id: 'empty' }));
  });
});
