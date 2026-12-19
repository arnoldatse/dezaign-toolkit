// The pure rules of the layer check (scripts/dev/lib/layers.mjs) and the script around them (scripts/dev/check-layers.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAYERS, checkLayers, importsOf, layerOf, layerProblems, resolveRelative, scan } from '../../scripts/dev/lib/layers.mjs';

const SCRIPT = fileURLToPath(new URL('../../scripts/dev/check-layers.mjs', import.meta.url));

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

test('importsOf finds static, side-effect, export-from and dynamic imports with a literal specifier', () => {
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
  assert.deepEqual(importsOf(source), { specifiers: ['./a.js', '../b.js', 'node:fs', './side.js', './re.js', 'pkg', './dyn.js', './multi.js'], computed: false });
});

test('importsOf says when an import() has a computed specifier', () => {
  assert.deepEqual(importsOf('const m = await import(path);'), { specifiers: [], computed: true });
  assert.deepEqual(importsOf("const m = await import(`./${name}.js`);"), { specifiers: [], computed: true });
  assert.deepEqual(importsOf('const m = import.meta.url;'), { specifiers: [], computed: false });
});

test('resolveRelative walks the path of the importing file', () => {
  assert.equal(resolveRelative('toolkit/tools/app/a/use-cases.mjs', './ports.mjs'), 'toolkit/tools/app/a/ports.mjs');
  assert.equal(resolveRelative('toolkit/tools/app/a/use-cases.mjs', '../../core/layout.mjs'), 'toolkit/tools/core/layout.mjs');
  assert.equal(resolveRelative('toolkit/lib/core/spaces.js', '../spaces.js?v=1'), 'toolkit/lib/spaces.js');
  assert.equal(resolveRelative('toolkit/lib/core/spaces.js', './x//y.js#z'), 'toolkit/lib/core/x/y.js');
  assert.equal(resolveRelative('a.js', '../b.js'), null);
});

test('a file in no layer has no problem, whatever it imports', () => {
  assert.deepEqual(layerProblems('toolkit/tools/serve.mjs', "import { readFile } from 'node:fs/promises';\nimport './details/x.mjs';\n"), []);
  assert.deepEqual(layerProblems('toolkit/lib/spaces.js', "export * from './core/spaces.js';\n"), []);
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
  const message = 'lib/core runs in Node and in the browser, so it uses no document, window nor fetch(';
  assert.deepEqual(layerProblems(path, 'const a = document.body;\n'), [`${path}: uses document: ${message}`]);
  assert.deepEqual(layerProblems(path, 'window.addEventListener("x", f);\nconst r = await fetch(url);\n'), [`${path}: uses window: ${message}`, `${path}: uses fetch(: ${message}`]);
  assert.deepEqual(layerProblems(path, "// document and window\nconst s = 'fetch(1) document';\nconst o = { x: entry.document, y: this.window, z: refetch(1) };\n"), []);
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
        'toolkit/lib/core/bad.js: uses document: lib/core runs in Node and in the browser, so it uses no document, window nor fetch(',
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

function write(root, path, text) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function run(root) {
  const result = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
