// The pure rules of the layer check (scripts/dev/lib/layers.mts) and the script around them (scripts/dev/check-layers.mts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FRONT_ENTRY_POINTS, LAYERS, checkLayers, importsOf, isLayerSource, layerOf, layerProblems, resolveRelative, scan } from '../../scripts/dev/lib/layers.mts';

const SCRIPT = fileURLToPath(new URL('../../scripts/dev/check-layers.mts', import.meta.url));

test('the layers, lowest first', () => {
  assert.deepEqual(LAYERS, ['core', 'app', 'details']);
});

test('layerOf names the layer of a file of toolkit/tools or toolkit/lib, and nothing else', () => {
  assert.equal(layerOf('toolkit/tools/core/layout.mjs'), 'tools/core');
  assert.equal(layerOf('toolkit/tools/app/comments/use-cases.mjs'), 'tools/app');
  assert.equal(layerOf('toolkit/tools/details/http/server.mjs'), 'tools/details');
  assert.equal(layerOf('toolkit/lib/core/spaces.js'), 'lib/core');
  assert.equal(layerOf('toolkit/lib/app/board.js'), 'lib/app');
  assert.equal(layerOf('toolkit/lib/details/shell.js'), 'lib/details');
  assert.equal(layerOf('toolkit/lib/spaces.js'), null);
  assert.equal(layerOf('toolkit/tools/serve.mjs'), null);
  assert.equal(layerOf('toolkit/themes/core/x.js'), null);
  assert.equal(layerOf('toolkit/tools/core'), null);
  assert.equal(layerOf('tests/core/a.test.mjs'), null);
});

test('scan removes the comments and blanks the strings, template texts and regular expressions', () => {
  const source = "const a = 'x // y'; // note\n/* block\nspans */ const b = \"q\\\"w\";\nconst c = \`t \${a + \`n\${1}\`} u\`; const d = /['\"]/g; const e = a / 2 / 3;\n";
  const { code, blank } = scan(source);
  assert.equal(code, "const a = 'x // y';   \n        \n         const b = \"q\\\"w\";\nconst c = \`t \${a + \`n\${1}\`} u\`; const d = /['\"]/g; const e = a / 2 / 3;\n");
  assert.equal(blank, "const a = '      ';   \n        \n         const b = \"    \";\nconst c = \`    a + \`   1 \`   \`; const d =        ; const e = a / 2 / 3;\n");
});

test('scan keeps the two forms the same length, and survives an unfinished string or regular expression', () => {
  for (const source of ["let a = 'open", 'let r = /[/', 'let t = `${', '/* open', 'x = 1 // end', 'a = b / c\n/ d', 'return /x/']) {
    const { code, blank } = scan(source);
    assert.equal(code.length, blank.length);
  }
});

test('importsOf finds the static imports in order, then the dynamic ones with a literal specifier', () => {
  const source = [
    "import a from './a.js';",
    "import { b, c as d } from \"../b.js\";",
    "import * as e from 'node:fs';",
    "import './side.js';",
    "export * from './re.js';",
    "export { f } from 'pkg';",
    "const g = await import('./dyn.js');",
    "// import x from './comment.js';",
    "const text = \"import y from './string.js'\";",
    "import {",
    "  multi,",
    "} from './multi.js';",
  ].join('\n');
  assert.deepEqual(importsOf(source), { specifiers: ['./a.js', '../b.js', 'node:fs', './side.js', './re.js', 'pkg', './multi.js', './dyn.js'], computed: false });
});

test('a string-named binding does not hide the module it comes from', () => {
  const source = [
    "import { 'a-b' as c } from 'node:fs';",
    'export { "x y" as z } from \'./re.js\';',
    "import d, { e, 'f g' as h } from './mixed.js';",
    "export { i as 'j k' } from './named.js';",
    "export * as 'l m' from './star.js';",
  ].join('\n');
  assert.deepEqual(importsOf(source), { specifiers: ['node:fs', './re.js', './mixed.js', './named.js', './star.js'], computed: false });
  assert.deepEqual(importsOf("export const a = 'x'; const from = 'y';"), { specifiers: [], computed: false });
  assert.deepEqual(importsOf("export const a = 'x'\nimport b from './b.js';"), { specifiers: ['./b.js'], computed: false });
  assert.deepEqual(importsOf("export const a = 'x'\nconst from = 'y'"), { specifiers: [], computed: false });
  const path = 'toolkit/tools/core/a.mjs';
  assert.deepEqual(layerProblems(path, "import { 'a-b' as c } from 'node:fs';\n"), [`${path}: imports node:fs: no node: module in core or app (tools/core)`]);
});

test('every import() is a lone string literal, or it is reported as computed', () => {
  const computed = (source: string) => assert.deepEqual(importsOf(source), { specifiers: [], computed: true }, source);
  computed('const m = await import(path);');
  computed('const m = await import(`./${name}.js`);');
  computed("const m = await import('./a' + suffix);");
  computed("const m = await import('node:fs' + '');");
  computed("const m = await import(cond ? './a.js' : './b.js');");
  computed('const m = await import();');
  computed("const m = await import('./a.js' + '');");
  assert.deepEqual(importsOf('const m = import.meta.url;'), { specifiers: [], computed: false });
  assert.deepEqual(importsOf("const m = await import('./a.js');"), { specifiers: ['./a.js'], computed: false });
  assert.deepEqual(importsOf("const m = await import ( \"./b.json\" , { with: { type: 'json' } });"), { specifiers: ['./b.json'], computed: false });
  assert.deepEqual(importsOf("await import('./a.js'); await import(x);"), { specifiers: ['./a.js'], computed: true });
});

test('a regular expression, a template or a division does not hide the imports after it', () => {
  const found = (source: string, specifiers: string[]) => assert.deepEqual(importsOf(source), { specifiers, computed: false }, source);
  found("/'/.test(a); import x from './a.js'", ['./a.js']);
  found("return /'/;\nimport './b.js'", ['./b.js']);
  found("`${ {a:'x'} }`; import './c.js'", ['./c.js']);
  found("a = b /\nc; import './d.js'", ['./d.js']);
  found("/\\/'/; import './e.js'", ['./e.js']);
  found("/'/\nimport './f.js'", ['./f.js']);
  found("const r = /[/']/; import './g.js'", ['./g.js']);
  found("typeof /'/; import './h.js'", ['./h.js']);
  found("a = 1 / 2 / 3; import './i.js'", ['./i.js']);
  found("`${ {a:1}, `'` }`; import './l.js'", ['./l.js']);
  found("{ x = `${a}`; } import './m.js'", ['./m.js']);
  found("x = /\nimport './n.js'; // c", ['./n.js']);
  found("x = /a/ / '/'; import './o.js'", ['./o.js']);
});

test('known limit: a slash after ) is read as a division, so a regular expression there is not understood; after } it starts one', () => {
  assert.deepEqual(importsOf("if (a) /'/.test(b);\nimport './j.js';"), { specifiers: [], computed: false });
  assert.deepEqual(importsOf("if (a) { } /'/.test(b);\nimport './k.js';"), { specifiers: ['./k.js'], computed: false });
});

test('resolveRelative walks the path of the importing file', () => {
  assert.equal(resolveRelative('toolkit/tools/app/a/use-cases.mjs', './ports.mjs'), 'toolkit/tools/app/a/ports.mjs');
  assert.equal(resolveRelative('toolkit/tools/app/a/use-cases.mjs', '../../core/layout.mjs'), 'toolkit/tools/core/layout.mjs');
  assert.equal(resolveRelative('toolkit/lib/core/spaces.js', '../spaces.js?v=1'), 'toolkit/lib/spaces.js');
  assert.equal(resolveRelative('toolkit/lib/core/spaces.js', './x//y.js#z'), 'toolkit/lib/core/x/y.js');
  assert.equal(resolveRelative('a.js', '../b.js'), null);
});

test('outside the front-end and in an entry point, a file in no layer is not judged on these imports', () => {
  assert.deepEqual(layerProblems('toolkit/tools/serve.mjs', "import { readFile } from 'node:fs/promises';\nimport './details/x.mjs';\n"), []);
  assert.deepEqual(layerProblems('toolkit/lib/spaces.ts', "export * from './core/spaces.js';\n"), []);
});

test('tools/core imports tools/core and lib/core, with no node: module and no package', () => {
  const path = 'toolkit/tools/core/layout.mjs';
  assert.deepEqual(layerProblems(path, "import { a } from './errors.mjs';\nimport { b } from '../../lib/core/spaces.js';\n"), []);
  assert.deepEqual(layerProblems(path, "import { join } from 'node:path';\n"), [`${path}: imports node:path: no node: module in core or app (tools/core)`]);
  assert.deepEqual(layerProblems(path, "import { chromium } from 'playwright-core';\n"), [`${path}: imports "playwright-core": no package in core or app (tools/core)`]);
  assert.deepEqual(layerProblems(path, "import { x } from '../app/comments/use-cases.mjs';\n"), [`${path}: imports ../app/comments/use-cases.mjs: tools/core imports only tools/core, lib/core (this is tools/app)`]);
  assert.deepEqual(layerProblems(path, "import { x } from '../paths.mjs';\n"), [`${path}: imports ../paths.mjs: tools/core imports layers only (this is in no layer)`]);
});

test('tools/app imports tools/app, tools/core and lib/core, and nothing of the details', () => {
  const path = 'toolkit/tools/app/comments/use-cases.mjs';
  assert.deepEqual(layerProblems(path, "import { A } from './ports.mjs';\nimport { B } from '../../core/layout.mjs';\nimport { C } from '../../../lib/core/markdown.js';\n"), []);
  assert.deepEqual(layerProblems(path, "import { fs } from 'node:fs';\n"), [`${path}: imports node:fs: no node: module in core or app (tools/app)`]);
  assert.deepEqual(layerProblems(path, "import { D } from '../../details/fs/design-files.mjs';\n"), [`${path}: imports ../../details/fs/design-files.mjs: tools/app imports only tools/app, tools/core, lib/core (this is tools/details)`]);
  assert.deepEqual(layerProblems(path, "import { D } from '../../../lib/app/x.js';\n"), [`${path}: imports ../../../lib/app/x.js: tools/app imports only tools/app, tools/core, lib/core (this is lib/app)`]);
});

test('an app feature imports its own folder, app/shared/ and the top of app/, never another feature (CR-13)', () => {
  const path = 'toolkit/tools/app/documents/use-cases.mjs';
  const message = (to: string) => `an app feature imports only its own folder, app/shared/ and the top of app/ (this is the feature ${to}): inject the use case`;
  assert.deepEqual(layerProblems(path, "import { A } from './errors.mjs';\nimport { B } from '../shared/files.mjs';\nimport { C } from '../ports.mjs';\n"), []);
  assert.deepEqual(layerProblems(path, "import { D } from '../folders/use-cases.mjs';\n"), [`${path}: imports ../folders/use-cases.mjs: ${message('folders')}`]);
  assert.deepEqual(layerProblems(path, "/** @typedef {import('../folders/use-cases.mjs').X} X */\nexport {};\n"), []);
  const shared = 'toolkit/tools/app/shared/files.mjs';
  assert.deepEqual(layerProblems(shared, "import { A } from './folders.mjs';\nimport { B } from '../ports.mjs';\n"), []);
  assert.deepEqual(layerProblems(shared, "import { A } from '../comments/use-cases.mjs';\n"), [`${shared}: imports ../comments/use-cases.mjs: ${message('comments')}`]);
  const top = 'toolkit/tools/app/ports.mjs';
  assert.deepEqual(layerProblems(top, "import { A } from './shared/files.mjs';\nimport { B } from './comments/use-cases.mjs';\n"), []);
});

test('tools/details imports every lower layer and the files in no layer of toolkit/, but not the browser layers', () => {
  const path = 'toolkit/tools/details/http/server.mjs';
  assert.deepEqual(layerProblems(path, "import { createServer } from 'node:http';\nimport { chromium } from 'playwright-core';\nimport { A } from '../../app/comments/use-cases.mjs';\nimport { B } from '../../core/layout.mjs';\nimport { C } from '../fs/adapter.mjs';\nimport { D } from '../../paths.mjs';\nimport { E } from '../../../lib/core/spaces.js';\n"), []);
  assert.deepEqual(layerProblems(path, "import { X } from '../../../lib/details/shell.js';\n"), [`${path}: imports ../../../lib/details/shell.js: tools/details imports only tools/details, tools/app, tools/core, lib/core (this is lib/details)`]);
  assert.deepEqual(layerProblems(path, "import { X } from '../../../../scripts/dev/x.mjs';\n"), [`${path}: imports ../../../../scripts/dev/x.mjs: tools/details imports files of toolkit/ only`]);
  assert.deepEqual(layerProblems(path, "import { X } from '../../../../../x.mjs';\n"), [`${path}: imports ../../../../../x.mjs: leaves the repository`]);
});

test('lib/core imports relative files of lib/core only', () => {
  const path = 'toolkit/lib/core/markdown.js';
  assert.deepEqual(layerProblems(path, "import { a } from './spaces.js';\nexport * from './nested/x.js';\n"), []);
  assert.deepEqual(layerProblems(path, "import { fs } from 'node:fs';\n"), [`${path}: imports "node:fs": lib/core imports relative files of lib/core only`]);
  assert.deepEqual(layerProblems(path, "import { x } from '/lib/spaces.js';\n"), [`${path}: imports "/lib/spaces.js": lib/core imports relative files of lib/core only`]);
  assert.deepEqual(layerProblems(path, "import { x } from 'lodash';\n"), [`${path}: imports "lodash": lib/core imports relative files of lib/core only`]);
  assert.deepEqual(layerProblems(path, "import { x } from '../spaces.js';\n"), [`${path}: imports ../spaces.js: lib/core imports layers only (this is in no layer)`]);
  assert.deepEqual(layerProblems(path, "import { x } from '../app/board.js';\n"), [`${path}: imports ../app/board.js: lib/core imports only lib/core (this is lib/app)`]);
  assert.deepEqual(layerProblems(path, "import { x } from '../../tools/core/layout.mjs';\n"), [`${path}: imports ../../tools/core/layout.mjs: lib/core imports only lib/core (this is tools/core)`]);
});

test('lib/core uses no document, no window and no fetch(, but may name them in a comment, a string or a property', () => {
  const path = 'toolkit/lib/core/spaces.js';
  const message = 'lib/core runs in Node and in the browser, so it uses no document, window, globalThis, self nor fetch(';
  assert.deepEqual(layerProblems(path, 'const a = document.body;\n'), [`${path}: uses document: ${message}`]);
  assert.deepEqual(layerProblems(path, 'window.addEventListener("x", f);\nconst r = await fetch(url);\n'), [`${path}: uses window: ${message}`, `${path}: uses fetch(: ${message}`]);
  assert.deepEqual(layerProblems(path, 'const g = globalThis.location;\nself.postMessage(1);\n'), [`${path}: uses globalThis: ${message}`, `${path}: uses self: ${message}`]);
  assert.deepEqual(layerProblems(path, "// document and window\nconst s = 'fetch(1) document';\nconst o = { x: entry.document, y: this.window, z: refetch(1) };\n"), []);
});

test('a core or an app never reads the clock or randomness, but may build a date from a value it was given', () => {
  const message = (layer: string) => `core and app never read the clock or randomness (${layer}): it comes in as a parameter`;
  const core = 'toolkit/tools/core/dates.mjs';
  assert.deepEqual(layerProblems(core, 'const a = new Date();\nconst b = Date.now();\nconst c = Math.random();\n'), [`${core}: uses new Date(): ${message('tools/core')}`, `${core}: uses Date.now(: ${message('tools/core')}`, `${core}: uses Math.random(: ${message('tools/core')}`]);
  assert.deepEqual(layerProblems('toolkit/lib/core/x.js', 'const a = new  Date( );\n'), ['toolkit/lib/core/x.js: uses new Date(): ' + message('lib/core')]);
  assert.deepEqual(layerProblems('toolkit/tools/app/x/use-cases.mjs', 'const t = Date .now ();\n'), ['toolkit/tools/app/x/use-cases.mjs: uses Date.now(: ' + message('tools/app')]);
  assert.deepEqual(layerProblems(core, "const a = new Date(value);\nconst b = new Date(`${day}T00:00:00Z`);\n// new Date() and Date.now() in a comment\nconst s = 'Math.random(';\nconst o = { x: clock.Date.now(), y: this.new };\n"), []);
  assert.deepEqual(layerProblems(core, 'const a = new Date;\nconst b = [new Date, 1];\n'), [`${core}: uses new Date(): ${message('tools/core')}`, `${core}: uses new Date(): ${message('tools/core')}`]);
  assert.deepEqual(layerProblems(core, 'const a = new Date\n(value);\nconst b = new DateRange;\nconst c = new Date.Other();\n'), []);
  assert.deepEqual(layerProblems('toolkit/tools/details/clock.mjs', 'export const now = () => new Date();\n'), []);
});

test('an import() with a computed specifier is reported in a layer', () => {
  assert.deepEqual(layerProblems('toolkit/tools/details/x.mjs', 'const m = await import(name);\n'), ['toolkit/tools/details/x.mjs: an import() with a computed specifier cannot be checked: give it a literal one']);
});

test('lib/app and lib/details import the layers below them', () => {
  assert.deepEqual(layerProblems('toolkit/lib/app/board.js', "import { a } from '../core/spaces.js';\nimport { b } from './x.js';\n"), []);
  assert.deepEqual(layerProblems('toolkit/lib/app/board.js', "import { a } from '../details/shell.js';\nimport { b } from 'node:fs';\n"), [
    'toolkit/lib/app/board.js: imports ../details/shell.js: lib/app imports only lib/app, lib/core (this is lib/details)',
    'toolkit/lib/app/board.js: imports node:fs: no node: module in core or app (lib/app)',
  ]);
  assert.deepEqual(layerProblems('toolkit/lib/details/shell.js', "import { a } from '../app/board.js';\nimport { b } from '../core/spaces.js';\nimport { c } from '../runtime.js';\nimport { d } from 'node:fs';\n"), []);
});

test('lib/details/http imports the types of tools/app and tools/core, and nothing else of toolkit/tools', () => {
  const path = 'toolkit/lib/details/http/a.ts';
  const types = "import type { A } from '../../../tools/app/comments/use-cases.mjs';\nimport type { B } from '../../../tools/core/comments.mjs';\nlet c: import('../../../tools/core/errors.mjs').C;\n";
  assert.deepEqual(layerProblems(path, types), []);
  const refused = (file: string, specifier: string, target: string) => `${file}: imports ${specifier}: lib/details imports no file of toolkit/tools/: only toolkit/lib/details/http/ does, for the types of tools/app and tools/core (this is ${target})`;
  for (const [statement, specifier, target] of [
    ["import { a } from '../../../tools/app/comments/use-cases.mjs';", '../../../tools/app/comments/use-cases.mjs', 'tools/app'],
    ["import { type A } from '../../../tools/core/comments.mjs';", '../../../tools/core/comments.mjs', 'tools/core'],
    ["export * from '../../../tools/core/comments.mjs';", '../../../tools/core/comments.mjs', 'tools/core'],
    ["import type { D } from '../../../tools/details/composition.mjs';", '../../../tools/details/composition.mjs', 'tools/details'],
    ["import type { E } from '../../../tools/paths.mjs';", '../../../tools/paths.mjs', 'in no layer'],
  ] as const) assert.deepEqual(layerProblems(path, statement), [refused(path, specifier, target)], statement);
});

test('any other lib/details file imports nothing of toolkit/tools, types included, nor does lib/app', () => {
  for (const path of ['toolkit/lib/details/storage/a.ts', 'toolkit/lib/details/http-other/a.ts']) {
    assert.deepEqual(layerProblems(path, "import type { A } from '../../../tools/app/comments/use-cases.mjs';"), [
      `${path}: imports ../../../tools/app/comments/use-cases.mjs: lib/details imports no file of toolkit/tools/: only toolkit/lib/details/http/ does, for the types of tools/app and tools/core (this is tools/app)`,
    ], path);
  }
  assert.deepEqual(layerProblems('toolkit/lib/app/board/a.ts', "import type { A } from '../../../tools/core/comments.mjs';"), [
    'toolkit/lib/app/board/a.ts: imports ../../../tools/core/comments.mjs: lib/app imports only lib/app, lib/core (this is tools/core)',
  ]);
});

test('lib/app and lib/details import nothing from the root of the server, types included', () => {
  const source = "import { a } from '/lib/core/slug.js';\nimport type { B } from '/lib/core/spaces.js';\nconst c = () => import('/lib/ui.js');\n";
  const problems = (path: string, layer: string) => ['/lib/core/slug.js', '/lib/core/spaces.js', '/lib/ui.js'].map((specifier) => `${path}: imports "${specifier}": ${layer} imports by relative paths, never from the server's root`);
  assert.deepEqual(layerProblems('toolkit/lib/app/board/a.ts', source), problems('toolkit/lib/app/board/a.ts', 'lib/app'));
  assert.deepEqual(layerProblems('toolkit/lib/details/dom/a.ts', source), problems('toolkit/lib/details/dom/a.ts', 'lib/details'));
  assert.deepEqual(layerProblems('toolkit/tools/serve.mts', source), []);
});

test('a file of the front-end in no layer is on the closed list of the entry points', () => {
  assert.deepEqual(FRONT_ENTRY_POINTS, [
    'toolkit/lib/runtime.ts', 'toolkit/lib/component.ts', 'toolkit/lib/interact.ts', 'toolkit/lib/dom.ts', 'toolkit/lib/spaces.ts', 'toolkit/lib/wireframe.ts', 'toolkit/lib/diagram.ts', 'toolkit/lib/markdown.ts',
    'toolkit/lib/anchor.ts', 'toolkit/lib/ui.ts', 'toolkit/lib/toolkit-i18n.ts', 'toolkit/lib/board.ts', 'toolkit/lib/tokens.ts',
    'toolkit/architecture/architecture.ts', 'toolkit/comments/comments.ts', 'toolkit/documents/documents.ts', 'toolkit/frame/frame.ts', 'toolkit/preferences/preferences.ts', 'toolkit/spec/spec.ts', 'toolkit/themes/themes.ts', 'toolkit/wireframes/wireframes.ts',
  ]);
  assert.equal(Object.isFrozen(FRONT_ENTRY_POINTS), true);
  // an entry left after its file is deleted would let the file come back unseen
  for (const path of FRONT_ENTRY_POINTS) assert.equal(existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url))), true, path);
  for (const path of FRONT_ENTRY_POINTS) assert.deepEqual(layerProblems(path, 'export {};\n'), [], path);
  for (const path of ['toolkit/themes/helper.ts', 'toolkit/lib/shell.ts', 'toolkit/lib/runtime.js', 'toolkit/lib/details.ts', 'toolkit/list/i18n/a.ts']) {
    assert.deepEqual(layerProblems(path, 'export {};\n'), [`${path}: is in no layer and is no entry point of the front-end: move it into toolkit/lib/core/, app/ or details/`], path);
  }
  for (const path of ['toolkit/tools/serve.mts', 'toolkit/lib/i18n/en.ts', 'scripts/dev/build.mts']) assert.deepEqual(layerProblems(path, 'export {};\n'), [], path);
});

test('an entry point imports no file of toolkit/tools/, types included, and no /lib/ address', () => {
  const source = "import type { A } from '../tools/app/spaces/use-cases.mjs';\nimport '/lib/ui.js';\nconst b = () => import('/components/index.js');\nimport './core/spaces.js';\n";
  const path = 'toolkit/lib/runtime.ts';
  assert.deepEqual(layerProblems(path, source), [
    `${path}: imports ../tools/app/spaces/use-cases.mjs: an entry point imports no file of toolkit/tools/`,
    `${path}: imports "/lib/ui.js": an entry point imports by relative paths, never a /lib/ address`,
  ]);
});

test('checkLayers judges a set of files and counts those that are in a layer', () => {
  const files = [
    { path: 'toolkit/tools/core/a.mjs', source: "import 'node:fs';\n" },
    { path: 'toolkit/tools/serve.mjs', source: "import 'node:fs';\n" },
    { path: 'toolkit/lib/core/b.js', source: 'export const b = 1;\n' },
  ];
  assert.deepEqual(checkLayers(files), { problems: ['toolkit/tools/core/a.mjs: imports node:fs: no node: module in core or app (tools/core)'], checked: 2 });
  assert.deepEqual(checkLayers([]), { problems: [], checked: 0 });
});

test('the script passes on a repository with no layer folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-layers-'));
  try {
    write(root, 'toolkit/tools/serve.mjs', "import 'node:fs';\n");
    assert.deepEqual(run(root), { status: 0, stdout: 'Layers: OK (0 file(s) in a layer)\n', stderr: '' });
    assert.deepEqual(run(join(root, 'nothing')), { status: 0, stdout: 'Layers: OK (0 file(s) in a layer)\n', stderr: '' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the script reports every problem and exits 1', () => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-layers-'));
  try {
    write(root, 'toolkit/tools/core/ok.mjs', 'export const ok = 1;\n');
    write(root, 'toolkit/tools/core/bad.mjs', "import { join } from 'node:path';\n");
    write(root, 'toolkit/lib/core/bad.js', 'export const x = document.title;\n');
    assert.deepEqual(run(root), {
      status: 1,
      stdout: '',
      stderr: [
        'toolkit/lib/core/bad.js: uses document: lib/core runs in Node and in the browser, so it uses no document, window, globalThis, self nor fetch(',
        'toolkit/tools/core/bad.mjs: imports node:path: no node: module in core or app (tools/core)',
        '',
        'Layers: 2 problem(s)',
        '',
      ].join('\n'),
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the script reads TypeScript sources and leaves declarations out', () => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-layers-'));
  try {
    write(root, 'toolkit/tools/core/bad.mts', "import { join } from 'node:path';\n");
    write(root, 'toolkit/lib/core/bad.ts', 'export const x = document.title;\n');
    write(root, 'toolkit/tools/core/bad.d.mts', "import { join } from 'node:path';\n");
    assert.deepEqual(run(root), {
      status: 1,
      stdout: '',
      stderr: [
        'toolkit/lib/core/bad.ts: uses document: lib/core runs in Node and in the browser, so it uses no document, window, globalThis, self nor fetch(',
        'toolkit/tools/core/bad.mts: imports node:path: no node: module in core or app (tools/core)',
        '',
        'Layers: 2 problem(s)',
        '',
      ].join('\n'),
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a report longer than a pipe buffer (64 KB) is written whole', () => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-layers-'));
  try {
    for (let index = 100; index < 900; index += 1) write(root, `toolkit/tools/core/bad${index}.mjs`, "import 'node:fs';\n");
    const { status, stdout, stderr } = run(root);
    const lines = stderr.split('\n');
    assert.deepEqual([status, stdout, stderr.length > 65536, lines.length], [1, '', true, 803]);
    assert.deepEqual(lines.slice(-4), ['toolkit/tools/core/bad899.mjs: imports node:fs: no node: module in core or app (tools/core)', '', 'Layers: 800 problem(s)', '']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the script reads all of toolkit/: a file of a screen folder that is not on the list fails it (CR-43)', () => {
  const root = mkdtempSync(join(tmpdir(), 'layers-'));
  try {
    write(root, 'toolkit/themes/themes.ts', "import '../lib/details/screens/themes/themes-screen.js';\n");
    assert.deepEqual(run(root), { status: 0, stdout: 'Layers: OK (0 file(s) in a layer)\n', stderr: '' });
    write(root, 'toolkit/themes/helper.ts', 'export const a = 1;\n');
    assert.deepEqual(run(root), { status: 1, stdout: '', stderr: 'toolkit/themes/helper.ts: is in no layer and is no entry point of the front-end: move it into toolkit/lib/core/, app/ or details/\n\nLayers: 1 problem(s)\n' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function write(root: string, path: string, text: string) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function run(root: string) {
  const result = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('the files the layer check reads: JavaScript and TypeScript, never a declaration', () => {
  const paths = ['a.js', 'a.mjs', 'a.ts', 'a.mts', 'a.d.ts', 'a.d.mts', 'a.json', 'a.css'];
  assert.deepEqual(paths.map(isLayerSource), [true, true, true, true, false, false, false, false]);
});

const FILE = 'toolkit/tools/app/comments/a.mts';
const OTHER_FEATURE = (specifier: string) => `${FILE}: imports ${specifier}: an app feature imports only its own folder, app/shared/ and the top of app/ (this is the feature documents): inject the use case`;

test('a type-only import may cross two app features', () => {
  const sources = [
    "import type { A } from '../documents/use-cases.mjs';",
    "import type A from '../documents/use-cases.mjs';",
    "import type * as documents from '../documents/use-cases.mjs';",
    "import type from from '../documents/use-cases.mjs';",
    "export type { A } from '../documents/use-cases.mjs';",
    "export type * from '../documents/use-cases.mjs';",
    "import type {\n  A,\n  B,\n} from '../documents/use-cases.mjs';",
    "let a: import('../documents/use-cases.mjs').A;",
    "function f(a: import('../documents/use-cases.mjs').A): void {}",
    "type A = typeof import('../documents/use-cases.mjs');",
  ];
  for (const source of sources) assert.deepEqual(layerProblems(FILE, source), [], source);
});

test('an import that stays at runtime may not cross two app features', () => {
  const sources = [
    "import { type A } from '../documents/use-cases.mjs';",
    "import { type A, B } from '../documents/use-cases.mjs';",
    "import type from '../documents/use-cases.mjs';",
    "import type, { A } from '../documents/use-cases.mjs';",
    "export { type A } from '../documents/use-cases.mjs';",
    "export type A = string\nimport b from '../documents/use-cases.mjs';",
    "export type A = { b: string };\nexport * from '../documents/use-cases.mjs';",
    "const a = await import('../documents/use-cases.mjs');",
    "import('../documents/use-cases.mjs').then(run);",
    "import('../documents/use-cases.mjs').catch(run);",
    "const a = { b: import('../documents/use-cases.mjs') };",
    "const a = (await import('../documents/use-cases.mjs')).B;",
    "const a = await import('../documents/use-cases.mjs').A;",
    "import('../documents/use-cases.mjs').finally(run);",
  ];
  for (const source of sources) assert.deepEqual(layerProblems(FILE, source), [OTHER_FEATURE('../documents/use-cases.mjs')], source);
});

test('a type-only import still obeys the direction of the layers', () => {
  const path = 'toolkit/tools/core/a.mts';
  const problem = `${path}: imports ../app/comments/use-cases.mjs: tools/core imports only tools/core, lib/core (this is tools/app)`;
  assert.deepEqual(layerProblems(path, "import type { A } from '../app/comments/use-cases.mjs';"), [problem]);
  assert.deepEqual(layerProblems(path, "let a: import('../app/comments/use-cases.mjs').A;"), [problem]);
  assert.deepEqual(layerProblems(path, "import type { A } from 'node:fs';"), [`${path}: imports node:fs: no node: module in core or app (tools/core)`]);
});

test('a slash after the non-null ! of TypeScript is a division, and does not hide what follows', () => {
  const source = "const a = b! / 2; const c = '/'; const d = await import('node:fs');";
  assert.deepEqual(importsOf(source), { specifiers: ['node:fs'], computed: false });
  for (const division of ['f()! / 2', 'a[0]! / 2']) {
    assert.deepEqual(importsOf(`const a = ${division}; const c = '/'; const d = await import('node:fs');`), { specifiers: ['node:fs'], computed: false }, division);
  }
  assert.deepEqual(importsOf("const e = !/x'/.test(f); import('./g.js');"), { specifiers: ['./g.js'], computed: false });
});

test('lib/app uses no document, window, storage nor fetch(; a word in a string, a comment or a property is not one', () => {
  const path = 'toolkit/lib/app/board/a.ts';
  const rule = 'lib/app reaches the browser through its ports, so it uses no document, window, globalThis, self, localStorage, sessionStorage nor fetch(';
  const source = "document.title; window.top; localStorage.clear(); sessionStorage.clear(); await fetch('/x'); globalThis.fetch('/x'); self.close();\n";
  assert.deepEqual(layerProblems(path, source), ['document', 'window', 'localStorage', 'sessionStorage', 'fetch(', 'globalThis', 'self'].map((name) => `${path}: uses ${name}: ${rule}`));
  assert.deepEqual(layerProblems(path, "// window\nconst a = 'document'; b.fetch(a.window); a.self;\n"), []);
});

test('a feature of lib/app imports its own folder, shared/ and lib/core; another feature for its types only (CR-13)', () => {
  const path = 'toolkit/lib/app/folders/a.ts';
  const allowed = "import './ports.js';\nimport '../shared/signal.js';\nimport '../../core/slug.js';\nimport type { A } from '../spaces/ports.js';\n";
  assert.deepEqual(layerProblems(path, allowed), []);
  const problem = (file: string, specifier: string) => `${file}: imports ${specifier}: an app feature imports only its own folder, app/shared/ and the top of app/ (this is the feature spaces): inject the use case`;
  assert.deepEqual(layerProblems(path, "import '../spaces/use-cases.js';\n"), [problem(path, '../spaces/use-cases.js')]);
  const shared = 'toolkit/lib/app/shared/a.ts';
  assert.deepEqual(layerProblems(shared, "import '../spaces/ports.js';\n"), [problem(shared, '../spaces/ports.js')]);
});

test('the typescript package is imported by toolkit/tools/details/typescript/ only, in a layer or not', () => {
  const source = "const a = () => import('typescript/async');\nimport 'typescript';\nimport b from 'typescript/fs';\nimport c from 'typescript-like';\n";
  assert.deepEqual(layerProblems('toolkit/tools/details/typescript/compiler.mts', source), []);
  const refused = (path: string, specifier: string) => `${path}: imports "${specifier}": the typescript package is imported by toolkit/tools/details/typescript/ only`;
  for (const path of ['toolkit/tools/details/http/routes.mts', 'toolkit/tools/serve.mts', 'toolkit/lib/runtime.js']) {
    assert.deepEqual(layerProblems(path, source).filter((problem) => problem.includes('typescript package')), [refused(path, 'typescript'), refused(path, 'typescript/fs'), refused(path, 'typescript/async')], path);
  }
  assert.deepEqual(layerProblems('toolkit/tools/details/typescript-other/a.mts', "import type { API } from 'typescript/sync';\n"), [refused('toolkit/tools/details/typescript-other/a.mts', 'typescript/sync')]);
});
