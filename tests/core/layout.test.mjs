// The layout of the design folder (toolkit/tools/core/layout.mts): the names, written once (CR-18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHITECTURE_LAYOUT, DELIVERY_PARTS, FEATURE_PARTS, FOLDER_PARTS, LAYOUT, SHOT_FOLDERS, UI_LAYOUT, cleanSegments, isPortPath, joinPath, uiPath } from '../../dist/toolkit/tools/core/layout.mjs';

const TOOLS = fileURLToPath(new URL('../../dist/toolkit/tools/', import.meta.url));
const sourcesOf = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourcesOf(join(dir, entry.name)) : entry.name.endsWith('.mjs') ? [join(dir, entry.name)] : []));

test('the names at the root of the design folder, frozen', () => {
  assert.deepEqual({ ...LAYOUT }, {
    designFile: 'design.json',
    commentsFile: 'comments.json',
    ui: 'ui',
    architecture: 'architecture',
    documents: 'documents',
    wireframes: 'ui/wireframes',
    diagrams: 'architecture/diagrams',
    shapes: 'architecture/shapes',
    architectureDocs: 'architecture/docs',
    baseShapes: 'shapes',
    delivery: '.delivery',
  });
  assert.equal(Object.isFrozen(LAYOUT), true);
});

test('the names inside ui/ and inside architecture/, frozen', () => {
  assert.deepEqual({ ...UI_LAYOUT }, {
    pages: 'pages',
    components: 'components',
    spec: 'spec',
    styles: 'styles',
    tokensFile: 'tokens/tokens.css',
    themes: 'tokens/themes',
    i18n: 'i18n',
    screenshots: 'screenshots',
    wireframes: 'wireframes',
    changes: 'changes',
    changeTemplate: '_TEMPLATE.md',
    decisionsFile: 'DECISIONS.md',
    screensFile: 'screens.json',
    indexPage: 'index.html',
    componentsIndex: 'index.js',
    componentsStyles: 'components.css',
  });
  assert.deepEqual({ ...ARCHITECTURE_LAYOUT }, { diagrams: 'diagrams', screenshots: 'screenshots' });
  assert.deepEqual([UI_LAYOUT, ARCHITECTURE_LAYOUT].map(Object.isFrozen), [true, true]);
  // the paths from the design folder are the names inside their part, below it
  assert.deepEqual([LAYOUT.wireframes, LAYOUT.diagrams], [`${LAYOUT.ui}/${UI_LAYOUT.wireframes}`, `architecture/${ARCHITECTURE_LAYOUT.diagrams}`]);
});

test('where the pictures of each kind go, frozen', () => {
  assert.deepEqual({ ...SHOT_FOLDERS }, { pages: 'ui/screenshots', components: 'ui/screenshots', spec: 'ui/screenshots', wireframes: 'ui/screenshots', diagrams: 'architecture/screenshots' });
  assert.deepEqual(Object.keys(SHOT_FOLDERS), ['pages', 'components', 'spec', 'wireframes', 'diagrams']);
  assert.equal(Object.isFrozen(SHOT_FOLDERS), true);
});

test('the parts the delivery, the features and the folders talk about, frozen', () => {
  assert.deepEqual([...DELIVERY_PARTS], ['ui', 'architecture', 'documents']);
  assert.deepEqual([...FEATURE_PARTS], ['ui', 'wireframes', 'architecture', 'documents']);
  assert.deepEqual([...FOLDER_PARTS], ['pages', 'components']);
  assert.deepEqual([DELIVERY_PARTS, FEATURE_PARTS, FOLDER_PARTS].map(Object.isFrozen), [true, true, true]);
});

test('a path joins its parts with / and leaves out the empty ones (the root, the shared space)', () => {
  assert.equal(joinPath('a', 'b', 'c.json'), 'a/b/c.json');
  assert.equal(joinPath('', 'pages', 'home'), 'pages/home');
  assert.equal(joinPath(), '');
  assert.equal(uiPath('client', 'pages'), 'ui/client/pages');
  assert.equal(uiPath('', 'tokens'), 'ui/tokens');
  assert.equal(uiPath(), 'ui');
});

test('CR-18: every name of the layout is read somewhere, and no core, app or cli file writes a folder of the design again', () => {
  const sources = sourcesOf(TOOLS).filter((file) => basename(file) !== 'layout.mjs').map((file) => ({ file, text: readFileSync(file, 'utf8') }));
  const readIn = (object, key) => sources.some(({ text }) => new RegExp(`\\b${object}\\.${key}\\b`).test(text) || new RegExp(`\\{[^}]*\\b${key}\\b[^}]*\\}\\s*=\\s*${object}\\b`).test(text));
  const unused = [];
  for (const [object, names] of [['LAYOUT', LAYOUT], ['UI_LAYOUT', UI_LAYOUT], ['ARCHITECTURE_LAYOUT', ARCHITECTURE_LAYOUT]]) {
    for (const key of Object.keys(names)) if (!readIn(object, key)) unused.push(`${object}.${key}`);
  }
  assert.deepEqual(unused, []);
  const written = sources
    .filter(({ file }) => /[\\/](core|app)[\\/]/.test(file))
    .flatMap(({ file, text }) => text.split('\n').map((line, index) => ({ line, where: `${file.slice(TOOLS.length)}:${index + 1}` })))
    .filter(({ line }) => /['`"](ui|architecture|documents)\//.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line));
  assert.deepEqual(written.map(({ where }) => where), []);
  // in a command, also after a variable of the folder (`${designDir}/ui/`); `/architecture/` alone in a text is an address
  const inCommands = sources
    .filter(({ file }) => /[\\/]details[\\/]cli[\\/]/.test(file))
    .flatMap(({ file, text }) => text.split('\n').map((line, index) => ({ line, where: `${file.slice(TOOLS.length)}:${index + 1}` })))
    .filter(({ line }) => /(['`"]|\}\/)(ui|architecture|documents)\//.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line));
  assert.deepEqual(inCommands.map(({ where }) => where), []);
});

test('a path cleaned of its empty and "." segments; ".." is kept, to be refused', () => {
  const cases = [['client/', 'client'], ['/client', 'client'], ['./client', 'client'], ['client//web', 'client/web'], ['.', ''], ['', ''], ['a/../client', 'a/../client']];
  for (const [path, clean] of cases) assert.equal(cleanSegments(path), clean, path);
});

test('the form of the paths the file ports accept', () => {
  for (const path of ['', 'design.json', 'ui/tokens/tokens.css', 'a/b.c/d', '.gitkeep', 'a..b']) assert.equal(isPortPath(path), true, path);
  for (const path of ['/a', 'a/', 'a//b', './a', 'a/./b', '..', 'a/../b', 'a\\b', '\\a', '.']) assert.equal(isPortPath(path), false, path);
});
