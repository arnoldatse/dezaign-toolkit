// Rules of the TypeScript scripts of a design (toolkit/tools/core/scripts.mts): which source answers a .js address, the names a
// module exports, and the module served for a source that does not compile (run here against a minimal document).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorModule, exportedNames, hiddenSources, scriptSourcesOf, servedSources } from '../../dist/toolkit/tools/core/scripts.mjs';

// Each `!` below: the test builds or reads that element just above, so it is there.

test('a .js address is answered by the .ts of the UI design, then by the one of the design', () => {
  assert.deepEqual(scriptSourcesOf('/components/button/button.js'), ['ui/components/button/button.ts', 'components/button/button.ts']);
  assert.deepEqual(scriptSourcesOf('/a b/é.min.js'), ['ui/a b/é.min.ts', 'a b/é.min.ts']);
  assert.deepEqual(scriptSourcesOf('/ui/x.js'), ['ui/ui/x.ts', 'ui/x.ts']);
});

test('no source for another file, a path the ports refuse or a declaration', () => {
  const refused = ['/a.ts', '/a.mjs', '/a.json', '/a.JS', 'a.js', '//a.js', '/a//b.js', '/./a.js', '/../a.js', '/a/../b.js', '/a\\b.js', '/a\0.js', '/types.d.js', '/types.D.js', `/${'a'.repeat(4096)}.js`];
  assert.deepEqual(refused.map(scriptSourcesOf), refused.map(() => []));
});

test('each candidate is checked as the ports see it: the one under ui/ is three characters longer', () => {
  const asked = (length: number) => `/${'a'.repeat(length - '.ts'.length)}.js`;
  assert.deepEqual([4093, 4094, 4096, 4097].map((length) => scriptSourcesOf(asked(length)).map((path) => path.length)), [[4096, 4093], [4094], [4096], []]);
});

test('the names a module exports, each form, in the order found', () => {
  const source = [
    "import { x } from './x.js';",
    'export const one = 1;',
    'export let two;',
    'export var $three;',
    'export function four() {}',
    'export async function five() {}',
    'export function* six() {}',
    'export async function *seven() {}',
    'export class Eight {}',
    'export abstract class Nine {}',
    'export enum Ten {}',
    'export const enum Eleven {}',
    'export { a, b as c, d as default };',
    "export * as twelve from './y.js';",
    'export const été = 1; export const last = 2;',
  ].join('\n');
  assert.deepEqual(exportedNames(source), ['one', 'two', '$three', 'four', 'five', 'six', 'seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'a', 'c', 'default', 'twelve', 'été', 'last']);
});

test('export default is the name default; a list may be on several lines and hold comments', () => {
  assert.deepEqual(exportedNames('export default class Button {}'), ['default']);
  assert.deepEqual(exportedNames('export {\n  first, // a, b\n  /* c, */ second,\n};'), ['first', 'second']);
});

test('what is not a value is not a name, and a name is given once', () => {
  const source = 'export type A = 1;\nexport interface B {}\nexport declare const C: 1;\nexport type { D };\nexport { type E, type  as f, type as as g, type };\nexport * from "./z.js";\nmodule.export const g = 1;\nexportconst h = 1;\nexport const once = 0;\nexport const once = 1;';
  assert.deepEqual(exportedNames(source), ['f', 'type', 'once']);
});

test('comments and strings are not left out, and what a namespace exports is taken for its name (known limits)', () => {
  const source = "// export const inLine = 1;\n/* export const inBlock = 1; */\nconst s = 'export const inString = 1';\nexport namespace N { export const inner = 1 }";
  assert.deepEqual(exportedNames(source), ['inLine', 'inBlock', 'inString', 'inner']);
});

test('a list without spaces or with what is not a name; `export` inside another word', () => {
  const cases: [string, string[]][] = [
    ['export{a}', ['a']],
    ["export*as x from './y.js';", ['x']],
    ['export { a b, c };', ['c']],
    ["export { a as 'b-c', d };", ['d']],
    ['export { type as, type a as b, x as y z };', []],
    ['export { a, /* not closed, b', []],
    ['export {\n  a /* c\n, d */, // e, f\n  g };', ['a', 'g']],
    ['reexport const x = 1;', []],
    ['$export const y = 1;', []],
  ];
  assert.deepEqual(cases.map(([source]) => exportedNames(source)), cases.map(([, names]) => names));
});

// the time of a list grows with its size, not with its square: each of these took seconds
test('a long run of spaces, of lines or of comments that do not close is read in linear time', () => {
  const sources = [`export { a${' '.repeat(200_000)}b }`, `export { a${'\n'.repeat(200_000)}b }`, `export { ${'/* '.repeat(100_000)} }`];
  const start = performance.now();
  assert.deepEqual(sources.map(exportedNames), [[], [], []]);
  assert.equal(performance.now() - start < 1000, true);
});

// a document that keeps what is appended to it, and finds an element by its id among those
type FakeElement = { tag: string; id?: string; textContent?: string; style: { cssText: string }; attributes: Record<string, string>; children: FakeElement[]; setAttribute(name: string, value: string): void; append(child: FakeElement): void };
type FakeDocument = { body: FakeElement | null; documentElement: FakeElement; createElement(tag: string): FakeElement; getElementById(id: string): FakeElement | null };

function fakeDocument({ body = true } = {}) {
  const element = (tag: string): FakeElement => ({ tag, style: {} as FakeElement['style'], attributes: {}, children: [], setAttribute(name, value) { this.attributes[name] = value; }, append(child) { this.children.push(child); } });
  const document = { body: body ? element('body') : null, documentElement: element('html'), createElement: element } as FakeDocument;
  document.getElementById = (id) => [document.body, document.documentElement].flatMap((root) => root?.children ?? []).find((child) => child.id === id) ?? null;
  return document;
}

// runs a served module against a document (none when undefined)
async function run(code: string, document?: FakeDocument) {
  const warnings: string[] = [];
  const warn = console.warn;
  if (document) (globalThis as { document?: unknown }).document = document;
  console.warn = (text: string) => warnings.push(text);
  try {
    const module = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    return { module, warnings };
  } finally {
    console.warn = warn;
    delete (globalThis as { document?: unknown }).document;
  }
}

const textsOf = (panel: FakeElement) => panel.children.map((line) => line.textContent);

test('the error module shows each problem in an alert panel, warns, and exports the names as undefined', async () => {
  const problems = [{ path: 'ui/a.ts', line: 3, message: "';' expected." }, { path: 'ui/a.ts', line: 9, message: 'bad' }];
  const document = fakeDocument();
  const { module, warnings } = await run(errorModule(problems, ['default', 'button', 'class']), document);
  assert.deepEqual(Object.entries(module), [['button', undefined], ['class', undefined], ['default', undefined]]);
  assert.equal(document.body!.children.length, 1);
  const [panel] = document.body!.children as [FakeElement];
  assert.equal(panel.id, 'dezaign-script-error');
  assert.deepEqual(panel.attributes, { role: 'alert' });
  assert.match(panel.style.cssText, /^position:fixed;.*z-index:2147483647;.*background:Canvas;color:CanvasText/);
  assert.deepEqual(panel.children.map(({ tag, textContent }) => [tag, textContent]), [['p', "ui/a.ts:3: ';' expected."], ['p', 'ui/a.ts:9: bad']]);
  assert.deepEqual(warnings, ["ui/a.ts:3: ';' expected.", 'ui/a.ts:9: bad']);
});

test('the error module parses and keeps hostile paths and messages as text', async () => {
  const message = '</script> `${x}` "\'\\ \n \u2028 */';
  const document = fakeDocument();
  const { module } = await run(errorModule([{ path: 'ui/"`</script>.ts', line: 1, message }], []), document);
  assert.deepEqual(Object.keys(module), []);
  assert.deepEqual(textsOf(document.body!.children[0]!), [`ui/"\`</script>.ts:1: ${message}`]);
});

test('a second failed module adds its lines to the one panel', async () => {
  const document = fakeDocument();
  await run(errorModule([{ path: 'a.ts', line: 1, message: 'first' }], []), document);
  await run(errorModule([{ path: 'b.ts', line: 2, message: 'second' }], []), document);
  assert.equal(document.body!.children.length, 1);
  assert.deepEqual(textsOf(document.body!.children[0]!), ['a.ts:1: first', 'b.ts:2: second']);
});

test('without a body yet, the panel goes in the root element', async () => {
  const document = fakeDocument({ body: false });
  await run(errorModule([{ path: 'c.ts', line: 1, message: 'early' }], []), document);
  assert.deepEqual(document.documentElement.children.map(textsOf), [['c.ts:1: early']]);
});

test('without a document (a worker) the module warns, exports and does not throw', async () => {
  const { module, warnings } = await run(errorModule([{ path: 'd.ts', line: 4, message: 'worker' }], ['w']));
  assert.deepEqual(Object.entries(module), [['w', undefined]]);
  assert.deepEqual(warnings, ['d.ts:4: worker']);
});

test('at most 20 problems are shown, then how many more there are', async () => {
  const problems = (count: number) => Array.from({ length: count }, (_, index) => ({ path: 'e.ts', line: index + 1, message: `m${count}` }));
  const shown = (count: number) => problems(20).map(({ line }) => `e.ts:${line}: m${count}`);
  assert.deepEqual((await run(errorModule(problems(20), []))).warnings, shown(20));
  assert.deepEqual((await run(errorModule(problems(21), []))).warnings, [...shown(21), '… and 1 more']);
});

test('the names found in a source that does not compile make a module that parses', async () => {
  const { module } = await run(errorModule([{ path: 'f.ts', line: 1, message: 'broken' }], exportedNames("export { a b, c as 'd-e', f };\nexport const g = (;")));
  assert.deepEqual(Object.keys(module), ['f', 'g']);
});

test('a .ts is hidden by the .js of the same folder, a declaration never, whatever folder the paths start from', () => {
  const paths = ['a.ts', 'b.ts', 'b.js', 'x.d.ts', 'x.d.js', 'one/c.ts', 'two/c.js', 'two/d.js', 'two/d.ts'];
  assert.deepEqual([...hiddenSources(paths)], ['b.ts', 'two/d.ts']);
  assert.deepEqual([...hiddenSources(paths.map((path) => `ui/${path}`))], ['ui/b.ts', 'ui/two/d.ts']);
  assert.deepEqual([...hiddenSources([])], []);
});

test('the sources served are the .ts that are no declaration and that no .js hides, in the order given', () => {
  assert.deepEqual(servedSources(['z.ts', 'b.ts', 'b.js', 'x.d.ts', 'a.js', 'a.css', 'a/c.ts']), ['z.ts', 'a/c.ts']);
});

test('a private path has no source to compile, in any case; a name that only looks like it has', () => {
  for (const address of ['/.dezaign-x.js', '/.dezaign-d/a.js', '/.DEZAIGN-X.js', '/ui/.Dezaign-d/a.js', '/a/.dezaign-x.js']) assert.deepEqual(scriptSourcesOf(address), [], address);
  assert.deepEqual(scriptSourcesOf('/dezaign-x.js'), ['ui/dezaign-x.ts', 'dezaign-x.ts']);
});
