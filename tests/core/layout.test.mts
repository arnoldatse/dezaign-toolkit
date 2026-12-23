// The layout of the design folder (toolkit/tools/core/layout.mts): the names, written once (CR-18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHITECTURE_LAYOUT, DELIVERY_PARTS, DESIGN_BASES, DESIGN_ENTRIES, FEATURE_PARTS, FOLDER_PARTS, LAYOUT, MAX_PORT_PATH, PRIVATE_FILES, SHOT_FOLDERS, UI_LAYOUT, cleanSegments, isGitFolder, isPortPath, isPrivateName, isReadablePath, isTemporaryName, joinPath, temporaryName, textFile, uiPath } from '../../dist/toolkit/tools/core/layout.mjs';

const TOOLS = fileURLToPath(new URL('../../dist/toolkit/tools/', import.meta.url));
const sourcesOf = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourcesOf(join(dir, entry.name)) : entry.name.endsWith('.mjs') ? [join(dir, entry.name)] : []));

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
    toolkitLibrary: 'lib',
    delivery: '.delivery',
    credentials: '.dezaign-credentials',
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
    textKeys: 'keys.ts',
    screenshots: 'screenshots',
    wireframes: 'wireframes',
    changes: 'changes',
    changeTemplate: '_TEMPLATE.md',
    decisionsFile: 'DECISIONS.md',
    screensFile: 'screens.json',
    indexPage: 'index.html',
    componentsIndex: 'index.js',
    componentsIndexTyped: 'index.ts',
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

test('the folders of the design a script is looked up in, in order, frozen', () => {
  assert.deepEqual([...DESIGN_BASES], ['ui', '']);
  assert.equal(Object.isFrozen(DESIGN_BASES), true);
});

test('a private file is told by how its name starts, in any case', () => {
  assert.equal(PRIVATE_FILES, '.dezaign-*');
  for (const name of ['.dezaign-credentials', '.DEZAIGN-Credentials', '.dezaign-', '.dezaign-credentials::$DATA', '.de\u200czaign-credentials', '\ufeff.dezaign-x']) assert.equal(isPrivateName(name), true, name);
  for (const name of ['dezaign-credentials', '.dezaign', '.dezaignrc', '.gitkeep', '.agents', '.delivery', 'a.dezaign-x', '']) assert.equal(isPrivateName(name), false, name);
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
  const readIn = (object: string, key: string) => sources.some(({ text }) => new RegExp(`\\b${object}\\.${key}\\b`).test(text) || new RegExp(`\\{[^}]*\\b${key}\\b[^}]*\\}\\s*=\\s*${object}\\b`).test(text));
  const unused = [];
  for (const [object, names] of [['LAYOUT', LAYOUT], ['UI_LAYOUT', UI_LAYOUT], ['ARCHITECTURE_LAYOUT', ARCHITECTURE_LAYOUT]] as [string, object][]) {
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
  const cases = [['client/', 'client'], ['/client', 'client'], ['./client', 'client'], ['client//web', 'client/web'], ['.', ''], ['', ''], ['a/../client', 'a/../client']] as [string, string][];
  for (const [path, clean] of cases) assert.equal(cleanSegments(path), clean, path);
});

test('the form of the paths the file ports accept', () => {
  for (const path of ['', 'design.json', 'ui/tokens/tokens.css', 'a/b.c/d', '.gitkeep', 'a..b']) assert.equal(isPortPath(path), true, path);
  for (const path of ['/a', 'a/', 'a//b', './a', 'a/./b', '..', 'a/../b', 'a\\b', '\\a', '.']) assert.equal(isPortPath(path), false, path);
});

test('the folder of git, in the spellings a file system takes for it (DT-39)', () => {
  for (const segment of ['.git', '.Git', 'GIT~1', '.git.', '.git ', '.git. .', '.git::$DATA']) assert.equal(isGitFolder(segment), true, segment);
  for (const segment of ['git', '.github', '.gitignore', 'a.git', '.git2', '', '..']) assert.equal(isGitFolder(segment), false, segment);
});

test('the characters HFS+ leaves out of a name do not hide the folder of git (DT-39)', () => {
  for (const character of ['\u200c', '\u200f', '\u202a', '\u202e', '\u206a', '\u206f', '\ufeff']) assert.equal(isGitFolder(`.g${character}it`), true, character.charCodeAt(0).toString(16));
  assert.equal(isGitFolder('.g\u200cithub'), false);
});

test('what the design is made of at its root, frozen', () => {
  assert.deepEqual(DESIGN_ENTRIES, ['design.json', 'comments.json', 'ui', 'architecture', 'documents']);
  assert.equal(Object.isFrozen(DESIGN_ENTRIES), true);
});

test('the paths the file system can be asked about: the form of the ports, without a NUL character', () => {
  assert.deepEqual(['', 'ui/a.css', 'ui/a\u0001', 'ui/a\u0000', '\u0000', 'ui/../a', 'a\\b'].map(isReadablePath), [true, true, true, false, false, false, false]);
});

test('a path of the ports is at most MAX_PORT_PATH characters (DT-39)', () => {
  assert.equal(MAX_PORT_PATH, 4096);
  assert.equal(isPortPath('a/'.repeat(2047) + 'bb'), true);
  assert.equal(isPortPath('a/'.repeat(2047) + 'bbb'), false);
});

test('the temporary name of a file keeps its start, and is told from the names of a design (DT-39)', () => {
  const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';
  assert.equal(temporaryName('a.json', uuid), `.a.json.${uuid}.tmp`);
  assert.equal(temporaryName('n'.repeat(80), uuid), `.${'n'.repeat(50)}.${uuid}.tmp`);
  for (const name of [temporaryName('a.json', uuid), temporaryName('', uuid), temporaryName('.x\ny', uuid)]) assert.equal(isTemporaryName(name), true, name);
  for (const name of ['a.tmp', '.a.tmp', `a.json.${uuid}.tmp`, `.a.json.${uuid}`, `.a.json.${uuid}.tmp.md`, `.a.json.${uuid.slice(1)}.tmp`]) assert.equal(isTemporaryName(name), false, name);
});

test('the name of the texts of a language, by format', () => {
  assert.deepEqual([textFile('fr', 'json'), textFile('pt-BR', 'typed')], ['fr.json', 'pt-BR.ts']);
});
