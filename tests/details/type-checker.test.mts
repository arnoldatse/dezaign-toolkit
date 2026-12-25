// The type checker adapter (details/typescript/type-checker.mjs) on the real typescript package and on stand-ins of it, the
// declarations the toolkit ships for a design's TypeScript, and the check command that uses them. Each test closes what it
// starts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { EventEmitter } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHECK_TIMEOUT, TypeScriptTypeChecker, startTypeScriptChecker } from '../../dist/toolkit/tools/details/typescript/type-checker.mjs';
import type { StartDiagnoser } from '../../dist/toolkit/tools/details/typescript/type-checker.mjs';
import type { DesignError } from '../../dist/toolkit/tools/core/errors.mjs';
import type { ChildProcess } from 'node:child_process';
import type { ChannelListener } from 'node:diagnostics_channel';
import type { AddressInfo } from 'node:net';
import { runCheck } from '../../dist/toolkit/tools/details/cli/check.mjs';
import { composeServer } from '../../dist/toolkit/tools/details/composition.mjs';
import { listen } from '../../dist/toolkit/tools/details/http/server.mjs';
import { typeCheckerContract } from '../app/helpers/type-checker-contract.mts';
import { makeDesignCopy, send } from '../e2e/helpers/design-fixture.mts';
import { alive, running, watched } from './helpers/typescript-package.mts';
import type { Made } from './helpers/typescript-package.mts';

type Load = NonNullable<Parameters<typeof startTypeScriptChecker>[1]>;

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TOOLKIT = join(ROOT, 'dist', 'toolkit');
const real = () => new TypeScriptTypeChecker({ cwd: TOOLKIT });
const silent: StartDiagnoser = async () => ({ diagnose: () => new Promise(() => {}), close: async () => {} });
const missing = () => new TypeScriptTypeChecker({ cwd: TOOLKIT, start: () => startTypeScriptChecker(TOOLKIT, () => Promise.reject(new Error('gone'))) });

typeCheckerContract('typescript checker', real, () => new TypeScriptTypeChecker({ cwd: TOOLKIT, start: silent, timeout: 20 }), missing);

const inputOf = (design: Record<string, string>, toolkit: Record<string, string> = {}) => ({ design: new Map(Object.entries(design)), toolkit: new Map(Object.entries(toolkit)) });
const SOURCE = inputOf({ 'ui/a.ts': 'export const a: number = 1;\n' });
const WRONG = inputOf({ 'ui/a.ts': "export const a: number = 'x';\n" });

/** The .js and .d.ts of the built toolkit/lib, as the check gives them. */
function shippedLibrary() {
  const files: Record<string, string> = {};
  for (const name of readdirSync(join(TOOLKIT, 'lib'), { recursive: true })) {
    // the names are texts: no encoding is asked
    const path = `lib/${(name as string).replaceAll('\\', '/')}`;
    if (path.endsWith('.js') || path.endsWith('.d.ts')) files[path] = readFileSync(join(TOOLKIT, path), 'utf8');
  }
  return files;
}

/** A keys.ts with these keys. */
const keysOf = (...keys: string[]) => `export const StringKeys = { ${keys.map((key) => `'${key}': '${key}'`).join(', ')} } as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\n`;

/** What the checker asks of the compiler for one check. */
type Asked = {
  createPrograms: { rootFiles: string[]; compilerOptions: Record<string, unknown> }[];
  fileSystem: { kind: string; files: Record<string, string>; symlinks: Record<string, unknown> };
};

/**
 * A stand-in of the package: its program says it was started from `spawnfile`, what it is asked is kept in `asked`.
 * Only what the checker calls of the package is there.
 */
const standInPackage = (spawnfile: string, asked: Asked[], disposed = () => {}) => (async () => ({
  ...(await import('typescript/async')),
  ...(await import('typescript/fs')),
  API: class {
    declare client: { connect: () => Promise<void>; process?: unknown };
    declare close: () => Promise<void>;

    constructor() {
      const program = Object.assign(new EventEmitter(), { spawnfile, exitCode: null as number | null, signalCode: null, stdin: null, kill: () => {} });
      this.client = { connect: async () => { this.client.process = program; } };
      this.close = async () => { program.exitCode = 0; program.emit('exit'); };
    }
    async createSnapshot(params: Asked) {
      asked.push(params);
      const created = {
        getProgramDiagnostics: async () => [{ category: 1, code: 1, text: 'no file' }, { category: 0, code: 2, text: 'a warning' }],
        getGlobalDiagnostics: async () => [],
        getSyntacticDiagnostics: async () => [{ category: 1, code: 3, text: 'of the toolkit', fileName: '/lib/x.js' }],
        getSemanticDiagnostics: async () => [{ category: 1, code: 4, text: 'no position', fileName: '/a.ts' }],
      };
      return { operation: { createdPrograms: [created] }, dispose: async () => { disposed(); } };
    }
  },
})) as unknown as Load;

/** One check by a stand-in started from `spawnfile`; what it was asked is kept in `asked`. */
async function checkedFrom(spawnfile: string, asked: Asked[]) {
  const load = standInPackage(spawnfile, asked);
  const checker = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: () => startTypeScriptChecker(TOOLKIT, load) });
  try {
    return await checker.check(SOURCE);
  } finally {
    await checker.close();
  }
}

/** The places and codes of the problems the real checker finds in `design`. */
async function problemsOf(design: Record<string, string>, toolkit?: Record<string, string>) {
  const checker = real();
  try {
    return (await checker.check(inputOf(design, toolkit))).map(({ path, line, code }) => [path, line, code]).sort();
  } finally {
    await checker.close();
  }
}

describe('the typescript checker', () => {
  test('the two mistakes that give a dead page with no panel: an import written .ts, a type imported without import type', async () => {
    assert.deepEqual(await problemsOf({
      'ui/pages/home/helper.ts': 'export type Name = string;\nexport const name: Name = "a";\n',
      'ui/pages/home/extension.ts': "import { name } from './helper.ts';\nexport const a = name;\n",
      'ui/pages/home/typed.ts': "import { Name } from './helper.js';\nexport const b: Name = 'b';\n",
    }), [['ui/pages/home/extension.ts', 1, 5097], ['ui/pages/home/typed.ts', 1, 1484]]);
  });

  // pnpm: the platform package of the compiler is a link beside the package (a junction on Windows, where the bug was: the
  // package gives the address of the link, the program reads its lib files where it leads). It detects the defect on Windows
  // only: elsewhere the package gives the real path itself; what is asked of it is checked on every system further down
  test('a compiler installed through a link, as pnpm installs it, finds its lib files', async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'dezaign-linked-'));
    const platform = `@typescript/typescript-${process.platform}-${process.arch}`;
    const installed = join(root, 'node_modules', 'typescript');
    const link = join(root, 'node_modules', platform);
    let checker: TypeScriptTypeChecker | undefined;
    t.after(async () => {
      await checker?.close();
      // the link first: what it leads to is never removed
      rmSync(link, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    });
    mkdirSync(join(root, 'node_modules', '@typescript'), { recursive: true });
    cpSync(join(ROOT, 'node_modules', 'typescript'), installed, { recursive: true });
    symlinkSync(join(ROOT, 'node_modules', platform), link, 'junction');
    const from = (file: string) => import(pathToFileURL(join(installed, 'dist', 'api', file)).href);
    const load = async () => ({ ...(await from('async/api.js')), ...(await from('fs.js')) });
    checker = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: () => startTypeScriptChecker(TOOLKIT, load) });
    assert.deepEqual(await checker.check(inputOf({ 'ui/a.ts': "export const a: unknown = JSON.parse('1');\n" })), []);
  });

  test('the real folder of the executable is opened to the compiler, beside the address the package gives', async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'dezaign-spawnfile-'));
    const link = join(root, 'link');
    t.after(() => {
      rmSync(link, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true });
    });
    mkdirSync(join(root, 'real'));
    writeFileSync(join(root, 'real', 'tsc'), '');
    symlinkSync(join(root, 'real'), link, 'junction');
    const asked: Asked[] = [];
    await checkedFrom(join(link, 'tsc'), asked);
    // the temporary folder may itself be a link or a short name
    const folder = realpathSync.native(join(root, 'real')).replaceAll('\\', '/');
    assert.deepEqual(asked[0]!.fileSystem.symlinks[folder], { target: folder, host: true });
  });

  test('an executable that has no real path adds no folder', async () => {
    const asked: Asked[] = [];
    await checkedFrom(join(tmpdir(), 'dezaign-no-such-folder', 'tsc'), asked);
    const { createFileSystemWithLib } = await import('typescript/fs');
    const own = createFileSystemWithLib([]) as unknown as Asked['fileSystem'];
    assert.deepEqual(Object.keys(asked[0]!.fileSystem.symlinks), Object.keys(own.symlinks));
  });

  test('an executable given by a name alone is refused, and the compiler is asked nothing', async () => {
    const asked: Asked[] = [];
    await assert.rejects(checkedFrom('tsc', asked), { code: 'type-checker-silent' });
    assert.equal(asked.length, 0);
  });

  test('an enum is refused; two scripts without import or export are two modules, as they are served', async () => {
    assert.deepEqual(await problemsOf({ 'ui/a.ts': 'const same = 1;\n', 'ui/b.ts': 'const same = 2;\nenum E { A }\n' }), [['ui/b.ts', 2, 1294]]);
  });

  test('a .ts gets the types inferred from the .js it imports', async () => {
    assert.deepEqual(await problemsOf({ 'ui/a.ts': "import { twice } from './h.js';\nexport const a: string = twice(1);\n", 'ui/h.js': 'export const twice = (value) => 2;\n' }), [['ui/a.ts', 2, 2322]]);
  });

  const LIBRARY_X = { 'lib/x.js': 'export const x = 1;\n', 'lib/x.d.ts': 'export declare const x: number;\n' };

  test('a path of the server is found as the server finds it, absolute or relative: toolkit/ first, then ui/', async () => {
    assert.deepEqual(await problemsOf({
      'ui/pages/home/a.ts': "import { x } from '/lib/x.js';\nimport { x as y } from '../../lib/x.js';\nimport { u } from '/components/u.js';\nimport { u as v } from '../../components/u.js';\nexport const a: [number, number, number, number] = [x, y, u, v];\n",
      // the design's own lib/x is hidden by the toolkit's, as by the server, and still checked
      'ui/lib/x.ts': "export const x: string = 1;\n",
      'ui/components/u.ts': 'export const u = 1;\n',
    }, LIBRARY_X), [['ui/lib/x.ts', 1, 2322]]);
  });

  test('an address the server does not serve is not found: the folders of the toolkit and of the design, a relative import with no file', async () => {
    assert.deepEqual(await problemsOf({
      'ui/pages/home/a.ts': "import '/toolkit/lib/x.js';\nimport '/design/ui/b.js';\nimport '../../toolkit/lib/x.js';\nimport '../../lib/nothing.js';\n",
      'ui/b.js': '',
    }, LIBRARY_X), [['ui/pages/home/a.ts', 1, 2882], ['ui/pages/home/a.ts', 2, 2882], ['ui/pages/home/a.ts', 3, 2882], ['ui/pages/home/a.ts', 4, 2882]]);
  });

  test('a script by its path in the design folder, which the server also serves, is refused: it has one address', async () => {
    assert.deepEqual(await problemsOf({ 'ui/a.ts': "import '/ui/b.js';\nimport './ui/b.js';\n", 'ui/b.js': '' }), [['ui/a.ts', 1, 2882], ['ui/a.ts', 2, 2882]]);
  });

  test('an import names its file: no extension, a folder or a bare name is not found, as in the page', async () => {
    assert.deepEqual(await problemsOf({
      'ui/pages/home/a.ts': [
        "import './h';",
        "import('./h');",
        "export * from './h';",
        "import '/lib/x';",
        "import './d';",
        "import f from 'foo';",
        "import type { T } from './h';",
        'export const v: [T, unknown] | null = f;',
        '',
      ].join('\n'),
      'ui/pages/home/h.ts': 'export type T = number;\n',
      'ui/pages/home/d/index.ts': 'export {};\n',
      'ui/node_modules/foo/index.js': 'export default null;\n',
    }, LIBRARY_X), [['ui/pages/home/a.ts', 1, 2835], ['ui/pages/home/a.ts', 2, 2835], ['ui/pages/home/a.ts', 3, 2835], ['ui/pages/home/a.ts', 4, 2882], ['ui/pages/home/a.ts', 5, 2834], ['ui/pages/home/a.ts', 6, 2307], ['ui/pages/home/a.ts', 7, 2835]]);
  });

  test('a script the toolkit hides is still checked with its own relative imports, and the others get the toolkit', async () => {
    assert.deepEqual(await problemsOf({
      'ui/lib/x.ts': "import './helper.js';\nimport '../components/u.js';\nimport './nothing.js';\n",
      'ui/lib/helper.ts': 'export {};\n',
      'ui/components/u.ts': 'export {};\n',
      'ui/lib/a.ts': "import { x } from './x.js';\nexport const s: string = x;\n",
    }, LIBRARY_X), [['ui/lib/a.ts', 2, 2322], ['ui/lib/x.ts', 3, 2882]]);
  });

  test('names keep their case on every system: a wrong one is not found, and of two imports that differ only by case the second is refused', async () => {
    assert.deepEqual(await problemsOf({ 'ui/a.ts': "import './Helper.js';\nimport '/lib/X.js';\n", 'ui/helper.js': '' }, LIBRARY_X), [['ui/a.ts', 1, 2882], ['ui/a.ts', 2, 2882]]);
    assert.deepEqual(await problemsOf({ 'ui/A.ts': 'export {};\n', 'ui/a.ts': 'export {};\n', 'ui/b.ts': "import './a.js';\nimport './A.js';\n" }), [['ui/b.ts', 2, 1149]]);
  });

  test('a file that is there outside the sources is not read, by an absolute path or a reference', async () => {
    const outside = `${ROOT.replaceAll('\\', '/')}dist/toolkit/lib/component.js`;
    assert.equal(readFileSync(outside, 'utf8').length > 0, true);
    assert.deepEqual(await problemsOf({
      'ui/a.ts': `/// <reference path="${ROOT.replaceAll('\\', '/')}package.json" />\nimport '${outside}';\n`,
    }), [['ui/a.ts', 1, 6053], ['ui/a.ts', 2, 2882]]);
  });

  test('what only a browser would load is not found: a .json, a .css, another site, an address with a query', async () => {
    assert.deepEqual(await problemsOf({
      'ui/a.ts': "import d from './d.json' with { type: 'json' };\nimport s from './s.css' with { type: 'css' };\nimport x from 'https://esm.sh/x';\nimport y from './b.js?x=1';\nexport const a = [d, s, x, y];\n",
      'ui/b.js': 'export default 1;\n',
    }), [['ui/a.ts', 1, 2307], ['ui/a.ts', 2, 2307], ['ui/a.ts', 3, 2307], ['ui/a.ts', 4, 2307]]);
  });

  test('the browser is there: the document, its lists walked with for of, and the types of its elements', async () => {
    assert.deepEqual(await problemsOf({ 'ui/a.ts': "for (const link of document.querySelectorAll('a')) link.click();\nexport const title: number = document.title;\n" }), [['ui/a.ts', 2, 2322]]);
  });

  test('a full design with what the toolkit ships: a component typed by defineComponent, the texts and their counted keys', async () => {
    const button = (attribute: string) => `import { defineComponent } from '/lib/component.js';
import type { CountedKey } from '/lib/component.js';
import type { StringKeys } from '/i18n/keys.js';
interface Attributes { variant?: 'primary' | 'ghost' }
const counted: CountedKey<StringKeys> = 'cart.items';
defineComponent<Attributes>('ds-button', ({ attrs, slots }) => \`<button class="\${attrs.${attribute} ?? counted}">\${slots.default}</button>\`);
`;
    const design = { 'ui/i18n/keys.ts': keysOf('cart.items.one', 'cart.items.other'), 'ui/components/button/button.ts': button('variant'), 'ui/components/index.ts': "import './button/button.js';\n" };
    assert.deepEqual(await problemsOf(design, shippedLibrary()), []);
    assert.deepEqual(await problemsOf({ ...design, 'ui/components/button/button.ts': button('size') }, shippedLibrary()), [['ui/components/button/button.ts', 6, 2339]]);
  });

  test('component.d.ts: attributes and named slots may be missing, render gives a text, a counted key has its plural', async () => {
    const design = {
      'ui/a.ts': [
        "import { defineComponent } from '/lib/component.js';",
        "import type { CountedKey } from '/lib/component.js';",
        "defineComponent('a-b', ({ attrs, slots }) => `${attrs.variant}${slots.default.trim()}`);",
        "defineComponent('a-c', ({ attrs }) => attrs.size.trim());",
        "defineComponent('a-d', ({ slots }) => slots.icon.trim());",
        "defineComponent<{ n: number }>('a-e', () => '');",
        "defineComponent('a-f', () => 1);",
        "export const key: CountedKey<'a.one' | 'a.other' | 'b'> = 'b';",
        '',
      ].join('\n'),
    };
    assert.deepEqual(await problemsOf(design, shippedLibrary()), [['ui/a.ts', 4, 18048], ['ui/a.ts', 5, 18048], ['ui/a.ts', 6, 2344], ['ui/a.ts', 7, 2322], ['ui/a.ts', 8, 2322]]);
  });

  test('runtime.d.ts: t takes arguments typed by an interface, as the JavaScript module did', async () => {
    const design = {
      'ui/a.ts': [
        "import { t } from '/lib/runtime.js';",
        'interface Args { count: number }',
        'const args: Args = { count: 1 };',
        "export const text: string = t('cart.items', args);",
        '',
      ].join('\n'),
    };
    assert.deepEqual(await problemsOf(design, shippedLibrary()), []);
  });

  test('dom.ts: element gives an HTMLElement, or the kind asked, and copy keeps the type of what it copies', async () => {
    const design = (lines: string[]) => ({ 'ui/a.ts': ["import { copy, element } from '/lib/dom.js';", ...lines, ''].join('\n') });
    assert.deepEqual(await problemsOf(design([
      "const row = element('.row');",
      "export const found: HTMLElement = element('.row__name', row);",
      "export const value: string = element('.field', document, HTMLInputElement).value;",
      "export const href: string = copy(element('a', row, HTMLAnchorElement)).href;",
      'export const rows: HTMLElement[] = [copy(row), copy(row, false)];',
    ]), shippedLibrary()), []);
    assert.deepEqual(await problemsOf(design([
      "export const value = element('.field').value;",
      "export const input: HTMLInputElement = element('.field');",
      "export const href = copy(element('.row')).href;",
      "export const kind = element('.field', document, Text);",
    ]), shippedLibrary()), [['ui/a.ts', 2, 2339], ['ui/a.ts', 3, 2740], ['ui/a.ts', 4, 2339], ['ui/a.ts', 5, 2345]]);
  });

  test('a space has the keys of its own dictionary: its parent has another one', async () => {
    const component = (from: string) => `import type { StringKeys } from '${from}';\nexport const key: StringKeys = 'shared.title';\n`;
    const design = {
      'ui/i18n/keys.ts': keysOf('shared.title'),
      'ui/client/i18n/keys.ts': keysOf('client.title'),
      'ui/client/components/x/x.ts': component('/i18n/keys.js'),
      'ui/client/components/y/y.ts': component('/client/i18n/keys.js'),
    };
    assert.deepEqual(await problemsOf(design), [['ui/client/components/y/y.ts', 2, 2322]]);
  });

  test('a problem of no file is one of design.json at line 1; only errors count, and what is asked is closed and in memory', async () => {
    // what the checker asks of a snapshot, as far as it is read here
    const asked: Asked[] = [];
    let disposed = 0;
    const answering = standInPackage(process.execPath, asked, () => { disposed += 1; });
    const checker = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: () => startTypeScriptChecker(TOOLKIT, answering) });
    assert.deepEqual(await checker.check(SOURCE), [{ path: 'design.json', line: 1, code: 1, message: 'no file' }, { path: 'ui/a.ts', line: 1, code: 4, message: 'no position' }]);
    await checker.close();
    assert.equal(disposed, 1);
    // one check was asked, of one program
    const [{ createPrograms: [{ rootFiles, compilerOptions }], fileSystem }] = asked as [Asked & { createPrograms: [Asked['createPrograms'][number]] }];
    assert.deepEqual([rootFiles, fileSystem.kind, fileSystem.files['/a.ts'], fileSystem.files['/package.json']], [['/a.ts'], 'full', 'export const a: number = 1;\n', '{"type":"module"}']);
    assert.deepEqual([compilerOptions.strict, compilerOptions.noEmit, compilerOptions.checkJs, compilerOptions.types], [true, true, false, []]);
  });

  test('a checker is waited for thirty seconds by default, not less', async (t) => {
    assert.equal(CHECK_TIMEOUT, 30000);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const checker = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: silent });
    let settled = false;
    const refused = assert.rejects(checker.check(SOURCE), { code: 'type-checker-silent' }).then(() => { settled = true; });
    const later = () => new Promise((done) => setImmediate(done));
    await later();
    t.mock.timers.tick(29999);
    await later();
    assert.equal(settled, false);
    t.mock.timers.tick(1);
    await refused;
  });

  test('what the checker fails with is kept as the cause only, and a checker never used loads no package', async () => {
    const gone = new Error('gone');
    const checker = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: () => startTypeScriptChecker(TOOLKIT, () => Promise.reject(gone)) });
    await assert.rejects(checker.check(SOURCE), (error: unknown) => {
      assert.deepEqual([(error as DesignError).code, (error as DesignError).message], ['type-checker-missing', 'TypeScript is not installed: the types are not checked, run npm install']);
      assert.equal((error as DesignError).cause, gone);
      return true;
    });
    await checker.close();

    const panic = new Error('panic: goroutine 1 [running]');
    const failing = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: async () => ({ diagnose: () => Promise.reject(panic), close: async () => {} }) });
    await assert.rejects(failing.check(SOURCE), (error: unknown) => {
      assert.deepEqual([(error as DesignError).code, (error as DesignError).message], ['type-checker-silent', 'TypeScript did not answer: the types are not checked, run the check again']);
      assert.equal((error as DesignError).cause, panic);
      return true;
    });
    await failing.close();

    let started = 0;
    const unused = new TypeScriptTypeChecker({ cwd: TOOLKIT, start: async () => { started += 1; return silent(); } });
    await unused.close();
    assert.equal(started, 0);
  });

  const watching = (made: Made[], override?: Record<string, unknown>) => new TypeScriptTypeChecker({
    cwd: TOOLKIT,
    start: () => startTypeScriptChecker(TOOLKIT, async () => ({ ...(await watched(made, override)), ...(await import('typescript/fs')) })),
    timeout: 600000,
  });

  test('a program that is killed gives type-checker-silent at once, and the next check starts another one', async () => {
    const made: Made[] = [];
    const checker = watching(made);
    try {
      assert.deepEqual(await checker.check(SOURCE), []);
      const inFlight = assert.rejects(checker.check(WRONG), { code: 'type-checker-silent' });
      // SIGKILL: tsc catches SIGTERM, the default of kill() outside Windows
      // `!`: the first check started a program
      made[0]!.program.kill('SIGKILL');
      await inFlight;
      assert.deepEqual((await checker.check(WRONG)).map(({ code }) => code), [2322]);
      assert.equal(made.length, 2);
      // `!`: two programs, just counted
      assert.deepEqual(made[1]!.options, { cwd: TOOLKIT, useCaseSensitiveFileNames: true });
    } finally {
      await checker.close();
    }
    assert.deepEqual(made.map(({ program }) => alive(program)), [false, false]);
  });

  test('a program that does not end when asked is killed, and close waits for it', async () => {
    const made: Made[] = [];
    const checker = watching(made, { close: async () => {} });
    await checker.check(SOURCE);
    await checker.close();
    // `!`: the check started a program
    assert.deepEqual([alive(made[0]!.program), made[0]!.program.signalCode], [false, 'SIGKILL']);
  });
});

// the handle of an ended program is released a moment later
async function noProgramLeft() {
  for (let time = 0; time < 100 && running(); time += 1) await new Promise((done) => setTimeout(done, 20));
}

describe('the check command on a design with TypeScript', () => {
  async function checked(files: Record<string, string>) {
    const copy = makeDesignCopy();
    const lines: string[] = [];
    try {
      for (const [path, text] of Object.entries(files)) writeFileSync(join(copy.dir, path), text);
      await noProgramLeft();
      const exitCode = await runCheck({ content: copy.dir, toolkit: TOOLKIT, designDir: 'content', output: { write: (line) => lines.push(line) } });
      await noProgramLeft();
      return { exitCode, errors: lines.filter((line) => line.startsWith('error')), left: running() };
    } finally {
      copy.cleanup();
    }
  }

  test('a type error is an error of the report, whatever a tsconfig.json says, and the checker is closed', async () => {
    const lax = '{"compilerOptions":{"strict":false,"noCheck":true}}';
    const result = await checked({ 'ui/pages/home/helper.ts': 'export const a = (value) => value;\n', 'ui/tsconfig.json': lax, 'tsconfig.json': lax });
    assert.deepEqual(result, { exitCode: 1, errors: ["error: ui/pages/home/helper.ts:1: Parameter 'value' implicitly has an 'any' type. (TS7006)"], left: 0 });
  });

  test('an import of a script the server has outside ui/ is reported, with its line', async () => {
    const result = await checked({ 'tools.ts': 'export const t = 1;\n', 'ui/pages/home/helper.ts': "export const a = 1;\nimport '/tools.js';\n" });
    assert.deepEqual(result.errors, ["error: ui/pages/home/helper.ts:2: Cannot find module or type declarations for side-effect import of '/tools.js'. (TS2882)"]);
  });

  test('the checker is closed when the report cannot be written', async () => {
    const copy = makeDesignCopy();
    try {
      writeFileSync(join(copy.dir, 'ui', 'pages', 'home', 'helper.ts'), 'export const a: number = 1;\n');
      await noProgramLeft();
      const gone = new Error('no reader');
      // the report is written after the types are checked: the program has started
      const output = { write: () => { throw gone; } };
      await assert.rejects(runCheck({ content: copy.dir, toolkit: TOOLKIT, designDir: 'content', output }), (error) => error === gone);
      await noProgramLeft();
      assert.equal(running(), 0);
    } finally {
      copy.cleanup();
    }
  });

  // the --cwd of each tsc program started while `work` runs
  async function workingFolders(work: () => Promise<unknown>) {
    const folders: (string | undefined)[] = [];
    // the channel `child_process` gives the process
    const started = (({ process: child }: { process: ChildProcess }) => {
      // `spawnargs` is set once the process is spawned
      setImmediate(() => folders.push(child.spawnargs?.[child.spawnargs.indexOf('--cwd') + 1]));
    }) as ChannelListener;
    subscribe('child_process', started);
    try {
      await work();
      await new Promise((done) => setImmediate(done));
    } finally {
      unsubscribe('child_process', started);
    }
    return folders;
  }

  test("the check command and the server start the program in the toolkit's folder", async () => {
    const copy = makeDesignCopy();
    try {
      writeFileSync(join(copy.dir, 'ui', 'pages', 'home', 'helper.ts'), 'export const a: number = 1;\n');
      const output = { write: () => {} };
      const checking = await workingFolders(() => runCheck({ content: copy.dir, toolkit: TOOLKIT, designDir: 'content', output }));
      const serving = await workingFolders(async () => {
        const { answer, close } = (await composeServer({ content: copy.dir, toolkit: TOOLKIT })).openAnswer();
        const server = await listen(answer, 0);
        try {
          assert.equal((await send((server.address() as AddressInfo).port, 'GET', '/pages/home/helper.js')).status, 200);
        } finally {
          server.closeAllConnections();
          await new Promise((done) => server.close(done));
          await close();
        }
      });
      // `!` (both): a tsc program is started with its --cwd
      assert.deepEqual([checking.map((folder) => resolve(folder!)), serving.map((folder) => resolve(folder!))], [[resolve(TOOLKIT)], [resolve(TOOLKIT)]]);
    } finally {
      copy.cleanup();
    }
  });

  test('sound TypeScript gives no error, and the checker is closed', async () => {
    assert.deepEqual(await checked({ 'ui/pages/home/helper.ts': 'export const a: number = 1;\n' }), { exitCode: 0, errors: [], left: 0 });
  });
});

test('component.d.ts declares what component.js exports', async () => {
  // the public address is a façade of the module: its declaration re-exports that of the module
  assert.equal(readFileSync(join(TOOLKIT, 'lib', 'component.d.ts'), 'utf8').replaceAll('\r\n', '\n'), "export * from './details/dom/component.js';\n");
  const declared = [...readFileSync(join(TOOLKIT, 'lib', 'details', 'dom', 'component.d.ts'), 'utf8').matchAll(/^export declare (?:function|const|class) (\w+)/gm)].map(([, name]) => name);
  assert.deepEqual(declared.toSorted(), Object.keys(await import('../../dist/toolkit/lib/component.js')).toSorted());
  assert.deepEqual(declared, ['defineComponent']);
});

// last: every test above stopped what it started
test('no tsc program of a check is left running', async () => {
  await noProgramLeft();
  assert.equal(running(), 0);
});

// the files the shipped skill shows (CR-79)
const skillPage = () => readFileSync(join(ROOT, '.agents/skills/design-toolkit/references/structure.md'), 'utf8').replaceAll('\r\n', '\n');
const skillBlocks = (from: string, to: string, kind: string) => {
  const page = skillPage();
  const section = page.slice(page.indexOf(from), page.indexOf(to));
  return [...section.matchAll(new RegExp(`^\`\`\`${kind}\\n([\\s\\S]*?)^\`\`\`$`, 'gm'))].map((found) => found[1]);
};

test('the scripts the shipped skill shows have no type error, and its tsconfig.json is that of the example design', async () => {
  // the section shows the script of a component and that of a page
  const [component, pageScript, ...others] = skillBlocks('## Scripts: TypeScript', '## Texts: i18n/', 'ts') as [string, string, ...string[]];
  assert.deepEqual(others, []);
  // the section on texts shows a keys.ts first
  const [keys] = skillBlocks('## Texts: i18n/', '## Tokens:', 'ts') as [string];
  assert.deepEqual(await problemsOf({ 'ui/components/tag/tag.ts': component, 'ui/pages/notes/page.ts': pageScript, 'ui/i18n/keys.ts': keys }, shippedLibrary()), []);
  const [tsconfig, ...more] = skillBlocks('## Scripts: TypeScript', '## Texts: i18n/', 'json');
  assert.deepEqual(more, []);
  assert.equal(tsconfig, readFileSync(join(ROOT, 'content/tsconfig.json'), 'utf8').replaceAll('\r\n', '\n'));
});
