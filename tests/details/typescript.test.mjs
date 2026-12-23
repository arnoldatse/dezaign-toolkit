// The compiler adapter (details/typescript/compiler.mjs) on the real typescript package and on stand-ins of it, and the server
// that serves a design's TypeScript with it. Each test closes what it starts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPILE_TIMEOUT, END_GRACE, TypeScriptCompiler, startTypeScript } from '../../dist/toolkit/tools/details/typescript/compiler.mjs';
import { composeServer } from '../../dist/toolkit/tools/details/composition.mjs';
import { HttpPreviewServer } from '../../dist/toolkit/tools/details/http/preview-server.mjs';
import { listen } from '../../dist/toolkit/tools/details/http/server.mjs';
import { compilerContract } from '../app/helpers/compiler-contract.mjs';
import { makeDesignCopy, send } from '../e2e/helpers/design-fixture.mjs';

const TOOLKIT = fileURLToPath(new URL('../../dist/toolkit', import.meta.url));
const SOURCE = { path: 'ui/a.ts', text: 'export const a: number = 1;\n' };
const silent = async () => ({ transpile: () => new Promise(() => {}), close: async () => {} });
const real = () => new TypeScriptCompiler({ cwd: TOOLKIT });

/** The real package, with every API it makes and its program kept in `made`; `override`: methods put on those APIs. */
async function watched(made, override = {}) {
  const typescript = await import('typescript/async');
  class Watched extends typescript.API {
    constructor(options) {
      super(options);
      const api = Object.assign(this, override);
      made.push({ api, options, get program() { return this.seen; } });
      const connect = api.client.connect.bind(api.client);
      api.client.connect = async () => {
        await connect();
        made.at(-1).seen ??= api.client.process;
      };
    }
  }
  return { ...typescript, API: Watched };
}

/** A program that ends when it is asked (`api.close`) or killed; an `error` with no listener is thrown, as by a child process. */
function fakeProgram({ exitCode = null, signalCode = null } = {}) {
  const program = Object.assign(new EventEmitter(), {
    exitCode,
    signalCode,
    stdin: new EventEmitter(),
    end() {
      if (program.exitCode !== null || program.signalCode !== null) return;
      program.exitCode = 0;
      program.emit('exit');
    },
    kill: () => program.end(),
  });
  return program;
}

/** A stand-in of the package whose compilations do `transpile`, and whose program fails to start with `refusal`. */
const standIn = (transpile, made = [], refusal = null, program = null) => async () => ({
  ScriptTarget: { ES2026: 'target' }, ModuleKind: { ESNext: 'module' }, ModuleDetectionKind: { Force: 'detection' }, NewLineKind: { LF: 'lf' }, DiagnosticCategory: { Error: 1 },
  API: class {
    constructor(options) {
      made.push(options);
      const started = program ?? fakeProgram();
      this.client = { connect: async () => { if (refusal) throw refusal; this.client.process = started; } };
      this.close = async () => started.end();
    }
    transpileModule(text, options) { return transpile(text, options); }
  },
});

/** A compiler that answers, and counts its closes. */
const answering = (closes = []) => async () => ({ transpile: async () => ({ code: 'out', errors: [] }), close: async () => { closes.push('close'); } });

const alive = (program) => program.exitCode === null && program.signalCode === null;
const running = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap').length;
const timers = () => process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
const later = () => new Promise((done) => setImmediate(done));

compilerContract('typescript compiler', real, () => new TypeScriptCompiler({ cwd: TOOLKIT, start: silent, timeout: 20 }));

describe('the typescript compiler', () => {
  test('gives the JavaScript of a module: no type left, an import with no use kept, a module even with no import', async () => {
    const compiler = real();
    try {
      assert.deepEqual(await compiler.compile({ path: 'ui/a.ts', text: "import { x } from './x.js';\ninterface A { a: number }\nexport const a: A = { a: 1 } as A;\n" }), { code: "import { x } from './x.js';\nexport const a = { a: 1 };\n" });
      assert.deepEqual(await compiler.compile({ path: 'ui/b.ts', text: 'const b: string = "b";\r\n' }), { code: 'const b = "b";\nexport {};\n' });
      assert.deepEqual(await compiler.compile({ path: 'ui/c.ts', text: 'export const c = 1;\nconst = ;\n' }), { problems: [{ path: 'ui/c.ts', line: 2, message: 'Variable declaration expected.' }] });
    } finally {
      await compiler.close();
    }
  });

  test('twenty calls at once share one program, and each gets its own code; close waits for its end, with no kill', async () => {
    const made = [];
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, () => watched(made)) });
    try {
      const results = await Promise.all(Array.from({ length: 20 }, (_, at) => compiler.compile({ path: `ui/${at}.ts`, text: `export const n${at}: number = ${at};\n` })));
      assert.deepEqual(results.map(({ code }) => code), Array.from({ length: 20 }, (_, at) => `export const n${at} = ${at};\n`));
      assert.equal(made.length, 1);
      assert.deepEqual(made[0].options, { cwd: TOOLKIT });
      assert.equal(alive(made[0].program), true);
    } finally {
      await compiler.close();
    }
    assert.deepEqual([alive(made[0].program), made[0].program.signalCode], [false, null]);
  });

  test('a program that does not end when asked is killed, and close waits for it', async () => {
    const made = [];
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, () => watched(made, { close: async () => {} })) });
    await compiler.compile(SOURCE);
    await compiler.close();
    assert.deepEqual([alive(made[0].program), made[0].program.signalCode], [false, 'SIGKILL']);
  });

  test('a program given up on no longer exists once close is done', async () => {
    const made = [];
    const never = () => new Promise(() => {});
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, () => watched(made, { transpileModule: never, close: async () => {} })), timeout: 3000 });
    await assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    await compiler.close();
    assert.deepEqual([made.length, alive(made[0].program)], [1, false]);
  });

  // the limit is far over the runner's: only the end of the program can settle these calls
  test('a program that is killed gives compiler-silent at once, in flight or after, and the next call starts another one', async () => {
    const made = [];
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, () => watched(made)), timeout: 600000 });
    try {
      await compiler.compile(SOURCE);
      const inFlight = assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
      // SIGKILL: tsc catches SIGTERM, the default of kill() outside Windows
      made[0].program.kill('SIGKILL');
      await inFlight;
      assert.deepEqual(await compiler.compile(SOURCE), { code: 'export const a = 1;\n' });
      const gone = new Promise((done) => made[1].program.once('exit', done));
      made[1].program.kill('SIGKILL');
      await gone;
      await assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
      assert.deepEqual(await compiler.compile(SOURCE), { code: 'export const a = 1;\n' });
      assert.equal(made.length, 3);
    } finally {
      await compiler.close();
    }
  });

  test('a call that is not answered gives compiler-silent, stops that compiler once and starts another', async () => {
    const closes = [];
    let started = 0;
    const start = async () => {
      started += 1;
      if (started > 1) return answering()();
      return { transpile: () => new Promise(() => {}), close: async () => { closes.push('close'); } };
    };
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start, timeout: 20 });
    const both = [compiler.compile(SOURCE), compiler.compile(SOURCE)];
    for (const call of both) await assert.rejects(call, { code: 'compiler-silent', message: 'TypeScript did not answer: load the page again' });
    assert.deepEqual([started, closes.length], [1, 1]);
    assert.deepEqual(await compiler.compile(SOURCE), { code: 'out' });
    assert.equal(started, 2);
    await compiler.close();
  });

  test('a late failure of a compiler already replaced does not stop the new one', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const closes = [];
    let started = 0;
    const start = async () => {
      started += 1;
      if (started > 1) return answering(closes)();
      return { transpile: () => new Promise(() => {}), close: async () => {} };
    };
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start, timeout: 50 });
    const first = assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    t.mock.timers.tick(30);
    const second = assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    t.mock.timers.tick(20);
    await first;
    assert.deepEqual(await compiler.compile(SOURCE), { code: 'out' });
    t.mock.timers.tick(30);
    await second;
    assert.deepEqual(await compiler.compile(SOURCE), { code: 'out' });
    assert.deepEqual([started, closes], [2, []]);
    await compiler.close();
  });

  test('a compiler is waited for eight seconds by default, not less', async (t) => {
    assert.equal(COMPILE_TIMEOUT, 8000);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: silent });
    let settled = false;
    const refused = assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' }).then(() => { settled = true; });
    await later();
    t.mock.timers.tick(7999);
    await later();
    assert.equal(settled, false);
    t.mock.timers.tick(1);
    await refused;
  });

  test('close gives up the calls in flight itself, without waiting for their time', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: silent });
    const refused = assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    await compiler.close();
    await refused;
  });

  test('after close a call starts no compiler', async () => {
    let started = 0;
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: async () => { started += 1; return answering()(); } });
    await compiler.close();
    await assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    assert.equal(started, 0);
  });

  test('a start that never ends is bounded too: the calls, the next start and close', async () => {
    let started = 0;
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => { started += 1; return new Promise(() => {}); }, timeout: 20 });
    for (let time = 0; time < 2; time += 1) await assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    assert.equal(started, 2);
    const inFlight = assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
    assert.equal(await compiler.close(), undefined);
    await inFlight;
  });

  test('a start that fails is followed by another start', async () => {
    let started = 0;
    const start = () => {
      started += 1;
      return started === 1 ? startTypeScript(TOOLKIT, () => Promise.reject(new Error('gone'))) : answering()();
    };
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start });
    await assert.rejects(compiler.compile(SOURCE), { code: 'compiler-missing' });
    assert.deepEqual(await compiler.compile(SOURCE), { code: 'out' });
    await compiler.close();
  });

  test('no timer is left after an answer, a failure or close', async () => {
    for (const transpile of [async () => ({ code: 'out', errors: [] }), async () => { throw new Error('boom'); }]) {
      const before = timers();
      const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: async () => ({ transpile, close: async () => {} }) });
      await compiler.compile(SOURCE).catch((error) => assert.equal(error.code, 'compiler-silent'));
      assert.equal(timers(), before);
      await compiler.close();
      assert.equal(timers(), before);
    }
  });

  test('close does not wait for ever for a compiler that does not stop', async () => {
    let asked = 0;
    const start = async () => ({ transpile: async () => ({ code: '', errors: [] }), close: () => { asked += 1; return new Promise(() => {}); } });
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start, timeout: 20 });
    await compiler.compile(SOURCE);
    assert.equal(await compiler.close(), undefined);
    assert.equal(asked, 1);
    assert.equal(END_GRACE, 1000);
  });

  test('a late error of the program or of its input stops nothing, before and after close', async () => {
    const program = fakeProgram();
    const load = standIn(async () => ({ outputText: 'out' }), [], null, program);
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, load) });
    await compiler.compile(SOURCE);
    const fail = () => {
      program.emit('error', new Error('late'));
      program.stdin.emit('error', new Error('broken pipe'));
    };
    fail();
    await compiler.close();
    fail();
  });

  test('a program already ended when it is followed: compiler-silent at once, nothing sent, and close is done', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    for (const ended of [{ exitCode: 1 }, { signalCode: 'SIGKILL' }]) {
      let asked = 0;
      const load = standIn(async () => { asked += 1; return { outputText: 'out' }; }, [], null, fakeProgram(ended));
      const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, load) });
      await assert.rejects(compiler.compile(SOURCE), { code: 'compiler-silent' });
      assert.equal(asked, 0);
      await compiler.close();
    }
  });

  test('no package, or no program for this platform: compiler-missing, with what failed as the cause', async () => {
    const missing = { code: 'compiler-missing', message: 'TypeScript is not installed: run npm install' };
    const absent = Object.assign(new Error("Cannot find package 'typescript'"), { code: 'ERR_MODULE_NOT_FOUND' });
    const platform = new Error('Unable to resolve @typescript/typescript-linux-x64. Either your platform is unsupported, or you are missing the package on disk.');
    const executable = new Error('Executable not found: /x/tsc');
    for (const [cause, load] of [
      [absent, () => Promise.reject(absent)],
      [platform, standIn(null, [], platform)],
      [executable, standIn(null, [], executable)],
    ]) {
      const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, load) });
      await assert.rejects(compiler.compile(SOURCE), (error) => {
        assert.deepEqual([error.code, error.message], [missing.code, missing.message]);
        assert.equal(error.cause, cause);
        return true;
      });
      await compiler.close();
    }
    // the words the two program failures are recognized by, as the package writes them
    const source = readFileSync(new URL('../../node_modules/typescript/lib/getExePath.js', import.meta.url), 'utf8');
    for (const words of ['"Unable to resolve " + platformPackageName', '"Executable not found: " + exe']) assert.equal(source.includes(words), true, words);
  });

  test('what the program fails with is never shown, only kept as the cause: compiler-silent, and the next call starts again', async () => {
    const made = [];
    const panic = new Error('panic: goroutine 1 [running]');
    const load = standIn(() => Promise.reject(panic), made);
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, load) });
    for (let time = 0; time < 2; time += 1) {
      await assert.rejects(compiler.compile(SOURCE), (error) => {
        assert.deepEqual([error.code, error.message], ['compiler-silent', 'TypeScript did not answer: load the page again']);
        assert.equal(error.cause, panic);
        return true;
      });
    }
    assert.deepEqual(made, [{ cwd: TOOLKIT }, { cwd: TOOLKIT }]);
    await compiler.close();
  });

  test('a package whose program is not where it was fails, it is not taken for a program', async () => {
    const load = async () => ({ API: class { client = {}; close() {} } });
    await assert.rejects(startTypeScript(TOOLKIT, load), { message: 'typescript: the program of the API is not where it was (client.process)' });
  });

  test('errors are the diagnostics of the error category, on line 1 when they have no position; the options are those of a module', async () => {
    const asked = [];
    const load = standIn(async (text, options) => {
      asked.push(options);
      return { outputText: 'out', diagnostics: [{ category: 0, text: 'a warning' }, { category: 1, text: 'no place' }] };
    });
    const compiler = new TypeScriptCompiler({ cwd: TOOLKIT, start: () => startTypeScript(TOOLKIT, load) });
    assert.deepEqual(await compiler.compile(SOURCE), { problems: [{ path: 'ui/a.ts', line: 1, message: 'no place' }] });
    assert.deepEqual(asked, [{ fileName: 'ui/a.ts', reportDiagnostics: true, compilerOptions: { target: 'target', module: 'module', moduleDetection: 'detection', verbatimModuleSyntax: true, isolatedModules: true, newLine: 'lf' } }]);
    await compiler.close();
  });
});

describe("a design's TypeScript served", () => {
  async function served(run) {
    const copy = makeDesignCopy();
    const { answer, close } = (await composeServer({ content: copy.dir, toolkit: TOOLKIT })).openAnswer();
    const server = await listen(answer, 0);
    const get = (path) => send(server.address().port, 'GET', path);
    const file = (path, text) => {
      mkdirSync(join(copy.dir, path, '..'), { recursive: true });
      writeFileSync(join(copy.dir, path), text);
    };
    try {
      await run({ get, file, dir: copy.dir });
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await close();
      copy.cleanup();
    }
  }
  const JAVASCRIPT = 'text/javascript; charset=utf-8';
  const answered = ({ status, type, cache, text }) => ({ status, type, cache, text });
  const script = (text) => ({ status: 200, type: JAVASCRIPT, cache: 'no-store', text });

  test('x.js is compiled from x.ts, under ui/ or at the root of the design, and an edit shows at the next load', () => served(async ({ get, file, dir }) => {
    file('ui/pages/home/helper.ts', 'export const a: number = 1;\n');
    file('tools-of-mine/helper.ts', 'export const root: boolean = true;\n');
    assert.deepEqual(answered(await get('/pages/home/helper.js')), script('export const a = 1;\n'));
    assert.deepEqual(answered(await get('/tools-of-mine/helper.js')), script('export const root = true;\n'));
    writeFileSync(join(dir, 'ui/pages/home/helper.ts'), 'export const a: number = 2;\n');
    assert.deepEqual(answered(await get('/pages/home/helper.js')), script('export const a = 2;\n'));
  }));

  test('a .js that is there wins, and a .js with no source is 404', () => served(async ({ get, file }) => {
    file('ui/pages/home/both.js', 'export const from = "js";\n');
    file('ui/pages/home/both.ts', 'export const from: string = "ts";\n');
    assert.deepEqual(answered(await get('/pages/home/both.js')), script('export const from = "js";\n'));
    assert.deepEqual([(await get('/pages/home/none.js')).status, (await get('/pages/home/none.js')).text], [404, 'Not found']);
  }));

  test('a source that does not compile is 200 with the module that shows its line, and a source that is not UTF-8 too', () => served(async ({ get, file }) => {
    file('ui/pages/home/broken.ts', 'export const a = 1;\nexport const b = ;\n');
    file('ui/pages/home/latin.ts', Buffer.from('export const caf = "\u00e9";\n', 'latin1'));
    const broken = await get('/pages/home/broken.js');
    assert.deepEqual([broken.status, broken.type], [200, JAVASCRIPT]);
    assert.match(broken.text, /const texts = \["ui\/pages\/home\/broken\.ts:2: Expression expected\."\];/);
    assert.match((await get('/pages/home/latin.js')).text, /const texts = \["ui\/pages\/home\/latin\.ts:1: ui\/pages\/home\/latin\.ts is not UTF-8 text: save it as UTF-8 first"\];/);
  }));

  test('a source reached through a link that leads outside the design is 404', () => served(async ({ get, dir }) => {
    const outside = makeDesignCopy();
    try {
      writeFileSync(join(outside.dir, 'secret.ts'), 'export const secret = 1;\n');
      symlinkSync(outside.dir, join(dir, 'ui', 'linked'), 'junction');
      assert.deepEqual([(await get('/linked/secret.js')).status, (await get('/linked/secret.js')).text], [404, 'Not found']);
    } finally {
      outside.cleanup();
    }
  }));

  test('a preview server releases only once it is closed', async () => {
    const events = [];
    let url;
    const release = async () => events.push(await fetch(url).then(() => 'served', () => 'refused'));
    const preview = await new HttpPreviewServer(() => ({ answer: async (request, response) => response.end(), close: release })).start();
    url = preview.url;
    assert.deepEqual(events, []);
    await preview.stop();
    assert.deepEqual(events, ['refused']);
  });

  test('a script asked before the preview server stops and compiled after starts no program', async () => {
    const copy = makeDesignCopy();
    try {
      writeFileSync(join(copy.dir, 'ui', 'pages', 'home', 'helper.ts'), 'export const a: number = 1;\n');
      const { answer, close } = (await composeServer({ content: copy.dir, toolkit: TOOLKIT })).openAnswer();
      let open;
      const gate = new Promise((done) => { open = done; });
      let arrived;
      const received = new Promise((done) => { arrived = done; });
      let answered;
      const held = (request, response) => {
        answered = gate.then(() => answer(request, response));
        arrived();
        return answered;
      };
      const preview = await new HttpPreviewServer(() => ({ answer: held, close })).start();
      const asked = fetch(`${preview.url}/pages/home/helper.js`).catch(() => 'cut');
      await received;
      await preview.stop();
      const before = running();
      open();
      await answered;
      await asked;
      assert.equal(running(), before);
    } finally {
      copy.cleanup();
    }
  });
});

// last: every test above stopped what it started
test('no tsc program is left running', async () => {
  for (let time = 0; time < 100 && running(); time += 1) await new Promise((done) => setTimeout(done, 20));
  assert.equal(running(), 0);
});
