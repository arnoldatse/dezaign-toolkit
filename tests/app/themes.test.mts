// The use cases of the themes, on the in-memory design (behavior of the themes store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CreateThemeUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../../dist/toolkit/tools/app/themes/use-cases.mjs';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
// Each `!` below: the test builds or reads that element just above, so it is there.

const DESIGN = '{\n  "themes": [\n    {\n      "id": "dark",\n      "title": "Dark"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "client",\n      "title": "Client"\n    }\n  ]\n}\n';
const TOKENS = ':root {\n  --color-text: #111;\n  --space: 4px;\n}\n';
const DARK = ":root[data-theme='dark'] {\n  --color-text: #eee;\n}\n";
// the token files of a design, under ui/
const REAL = { 'design.json': DESIGN, 'ui/tokens/tokens.css': TOKENS, 'ui/tokens/themes/dark.css': DARK };
const setup = (files: Record<string, string | Uint8Array> = REAL) => {
  const design = new MemoryDesignFiles(files);
  return { design, token: new SetThemeTokenUseCase({ files: design }), create: new CreateThemeUseCase({ files: design }), app: new SetApplicationThemeUseCase({ files: design }) };
};
/** design.json as it was saved. */
const savedIn = (files: MemoryDesignFiles): DesignConfig => JSON.parse(files.files.get('design.json') as string);
const HEADER = '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n';

test('each write lands under ui/, and no other file or folder is made', async () => {
  const { design, token, create } = setup();
  const files = () => [...design.files.keys()];
  const before = ['design.json', 'ui/tokens/tokens.css', 'ui/tokens/themes/dark.css'];
  await token.execute({ name: '--color-text', value: '#000' });
  assert.deepEqual(files(), before);
  await token.execute({ theme: 'dark', name: '--color-text', value: '#fff' });
  assert.deepEqual(files(), before);
  await token.execute({ name: '--color-text', value: '#000', space: 'client' });
  assert.deepEqual(files(), [...before, 'ui/client/tokens/tokens.css']);
  await token.execute({ theme: 'dark', name: '--color-text', value: '#111', space: 'client' });
  assert.deepEqual(files(), [...before, 'ui/client/tokens/tokens.css', 'ui/client/tokens/themes/dark.css']);
  await create.execute({ id: 'night' });
  assert.deepEqual(files(), [...before, 'ui/client/tokens/tokens.css', 'ui/client/tokens/themes/dark.css', 'ui/tokens/themes/night.css']);
  assert.deepEqual([...design.folders], ['', 'ui', 'ui/tokens', 'ui/tokens/themes', 'ui/client', 'ui/client/tokens', 'ui/client/tokens/themes']);
});

test('a token of the base takes the new value, trimmed', async () => {
  const { design, token } = setup();
  assert.deepEqual(await token.execute({ name: '--color-text', value: ' #000 ' }), { theme: 'base', name: '--color-text', value: '#000' });
  assert.equal(design.files.get('ui/tokens/tokens.css'), ':root {\n  --color-text: #000;\n  --space: 4px;\n}\n');
});

test('a value with $ is written as typed', async () => {
  const { design, token } = setup();
  await token.execute({ name: '--space', value: 'calc($1)' });
  assert.equal(design.files.get('ui/tokens/tokens.css'), ':root {\n  --color-text: #111;\n  --space: calc($1);\n}\n');
});

test('the base needs the token; another theme gets the token added', async () => {
  const { design, token } = setup();
  await refusedLater(() => token.execute({ name: '--nope', value: '1px' }), 'token-missing', 'No token --nope in the :root rule of tokens.css: add it or move it there first', { name: '--nope' });
  assert.deepEqual(await token.execute({ theme: 'dark', name: '--space', value: '8px' }), { theme: 'dark', name: '--space', value: '8px' });
  assert.equal(design.files.get('ui/tokens/themes/dark.css'), ":root[data-theme='dark'] {\n  --color-text: #eee;\n  --space: 8px;\n}\n");
  await token.execute({ theme: 'dark', name: '--color-text', value: '#fff' });
  assert.equal(design.files.get('ui/tokens/themes/dark.css'), ":root[data-theme='dark'] {\n  --color-text: #fff;\n  --space: 8px;\n}\n");
});

test('a token write is refused in the order of 0.1.x, the name and the value before design.json is read', async () => {
  const empty = setup({}).token;
  await refusedLater(() => empty.execute({ name: 'x', value: 'a;b', space: 'Bad' }), 'token-name', 'Not a token name: x', { name: 'x' });
  await refusedLater(() => empty.execute({ name: '--x', value: 'a;b' }), 'token-value', 'Not an acceptable value: a;b', { value: 'a;b' });
  await refusedLater(() => empty.execute({ name: '--x', value: '' }), 'token-value', 'Not an acceptable value: ', { value: '' });
  await refusedLater(() => empty.execute({ name: '--x', value: '1' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  await refusedLater(() => setup().token.execute({ theme: 'zz', name: '--x', value: '1' }), 'theme-unknown', 'No theme zz', { theme: 'zz' });
});

test('a token write in a space is refused in the order of 0.1.x: space id, design.json, theme, space, value, chain', async () => {
  await refusedLater(() => setup({}).token.execute({ theme: 'zz', name: '--x', value: 'a;b', space: 'Bad' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Bad', { space: 'Bad' });
  await refusedLater(() => setup({}).token.execute({ name: '--x', value: '1', space: 'client' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  const { design, token } = setup();
  await refusedLater(() => token.execute({ theme: 'zz', name: '--x', value: 'a;b', space: 'zz' }), 'theme-unknown', 'No theme zz', { theme: 'zz' });
  await refusedLater(() => token.execute({ name: '--x', value: 'a;b', space: 'zz' }), 'space-unknown', 'No space zz', { space: 'zz' });
  await refusedLater(() => token.execute({ name: '--x', value: 'a;b', space: 'client' }), 'token-value', 'Not an acceptable value: a;b', { value: 'a;b' });
  await refusedLater(() => token.execute({ name: '--x', value: '1', space: 'client' }), 'token-not-in-chain', 'No token --x in the :root rules of the tokens of client: add it or move it to the :root rule of a tokens.css first', { name: '--x', space: 'client' });
  assert.deepEqual(design.files, setup().design.files);
});

test('a space gives its own value to a token of the chain: its stylesheet is made, changed, and the value removed when empty', async () => {
  const { design, token } = setup();
  assert.deepEqual(await token.execute({ name: '--color-text', value: ' #000 ', space: 'client' }), { theme: 'base', name: '--color-text', value: '#000', space: 'client' });
  assert.equal(design.files.get('ui/client/tokens/tokens.css'), `${HEADER}:root {\n  --color-text: #000;\n}\n`);
  await token.execute({ name: '--color-text', value: '#222', space: 'client' });
  assert.equal(design.files.get('ui/client/tokens/tokens.css'), `${HEADER}:root {\n  --color-text: #222;\n}\n`);
  assert.deepEqual(await token.execute({ name: '--color-text', value: '', space: 'client' }), { theme: 'base', name: '--color-text', value: '', space: 'client' });
  assert.equal(design.files.get('ui/client/tokens/tokens.css'), `${HEADER}:root {\n}\n`);
});

test('a space value in a theme goes to the space stylesheet of that theme; a token of the space itself is in its chain', async () => {
  const { design, token } = setup({ 'design.json': DESIGN, 'ui/client/tokens/tokens.css': ':root {\n  --brand: red;\n}\n' });
  assert.deepEqual(await token.execute({ theme: 'dark', name: '--brand', value: 'blue', space: 'client' }), { theme: 'dark', name: '--brand', value: 'blue', space: 'client' });
  assert.equal(design.files.get('ui/client/tokens/themes/dark.css'), "/* The values of the space client in the theme dark: they replace the inherited ones. Edited on the themes page. */\n:root[data-theme='dark'] {\n  --brand: blue;\n}\n");
});

test('removing a value from a space stylesheet that is not there answers the same and makes no folder nor file', async () => {
  const { design, token } = setup();
  assert.deepEqual(await token.execute({ theme: 'dark', name: '--color-text', value: '', space: 'client' }), { theme: 'dark', name: '--color-text', value: '', space: 'client' });
  assert.deepEqual([...design.files.keys()], ['design.json', 'ui/tokens/tokens.css', 'ui/tokens/themes/dark.css']);
  assert.deepEqual([...design.folders], ['', 'ui', 'ui/tokens', 'ui/tokens/themes']);
});

test('a new theme copies the base, is listed in design.json and gets its id as title when none is given', async () => {
  const { design, create } = setup({ 'design.json': DESIGN, 'ui/tokens/tokens.css': TOKENS });
  assert.deepEqual(await create.execute({ id: 'night', title: 'Night' }), { id: 'night', title: 'Night' });
  // the sheet first, so that design.json never lists a theme with no file
  assert.deepEqual(design.writes, ['ui/tokens/themes/night.css', 'design.json']);
  assert.equal(design.files.get('ui/tokens/themes/night.css'), "/* Theme \"Night\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='night'] {\n  --color-text: #111;\n  --space: 4px;\n}\n");
  assert.equal(design.files.get('design.json'), '{\n  "themes": [\n    {\n      "id": "dark",\n      "title": "Dark"\n    },\n    {\n      "id": "night",\n      "title": "Night"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "client",\n      "title": "Client"\n    }\n  ]\n}\n');
});

test('a new theme from another theme takes its values; the title is kept at 60 characters in design.json', async () => {
  const { design, create } = setup();
  const title = `${'t'.repeat(60)}u`;
  assert.deepEqual(await create.execute({ id: 'dusk', title, from: 'dark' }), { id: 'dusk', title });
  assert.equal(design.files.get('ui/tokens/themes/dusk.css'), `/* Theme "${title}", copied from dark. Edited on the themes page (/themes/). */\n:root[data-theme='dusk'] {\n  --color-text: #eee;\n  --space: 4px;\n}\n`);
  assert.deepEqual(savedIn(design).themes, [{ id: 'dark', title: 'Dark' }, { id: 'dusk', title: 't'.repeat(60) }]);
  assert.deepEqual(await create.execute({ id: 'dawn' }), { id: 'dawn', title: 'dawn' });
  assert.deepEqual(savedIn(design).themes![2], { id: 'dawn', title: 'dawn' });
});

test('a design without themes gets its first one; a design.json written with CRLF keeps CRLF', async () => {
  const { design, create } = setup({ 'design.json': '{\r\n  "name": "x"\r\n}\r\n', 'ui/tokens/tokens.css': TOKENS });
  await create.execute({ id: 'night', title: 'Night' });
  assert.equal(design.files.get('design.json'), '{\r\n  "name": "x",\r\n  "themes": [\r\n    {\r\n      "id": "night",\r\n      "title": "Night"\r\n    }\r\n  ]\r\n}\r\n');
});

test('a new theme is refused in the order of 0.1.x: id before design.json, taken id, unknown source, missing stylesheet', async () => {
  await refusedLater(() => setup({}).create.execute({ id: 'Dark' }), 'theme-id', 'A theme id is lowercase letters, digits and dashes', {});
  await refusedLater(() => setup({}).create.execute({ id: 'night' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  const { create } = setup({ ...REAL, 'design.json': '{"themes":[{"id":"dark"},{"id":"ghost"}]}' });
  await refusedLater(() => create.execute({ id: 'dark' }), 'theme-exists', 'The theme dark exists', { id: 'dark' });
  await refusedLater(() => create.execute({ id: 'base' }), 'theme-exists', 'The theme base exists', { id: 'base' });
  await refusedLater(() => create.execute({ id: 'night', from: 'nope' }), 'theme-unknown', 'No theme nope', { theme: 'nope' });
  await refusedLater(() => create.execute({ id: 'night', from: 'ghost' }), 'file-missing', 'No such file: ui/tokens/themes/ghost.css', { path: 'ui/tokens/themes/ghost.css' });
});

test('the theme of the application is set in design.json, the base included', async () => {
  const { design, app } = setup();
  assert.deepEqual(await app.execute({ id: 'dark' }), { theme: 'dark' });
  assert.equal(design.files.get('design.json'), '{\n  "themes": [\n    {\n      "id": "dark",\n      "title": "Dark"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "client",\n      "title": "Client"\n    }\n  ],\n  "theme": "dark"\n}\n');
  assert.deepEqual(await app.execute({ id: 'base' }), { theme: 'base' });
  assert.equal(savedIn(design).theme, 'base');
  await refusedLater(() => app.execute({ id: 'nope' }), 'theme-unknown', 'No theme nope', { theme: 'nope' });
  await refusedLater(() => setup({}).app.execute({ id: 'dark' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
});

const MINE = '/* written by hand */\n:root {\n  --mine: 1;\n}\n';
const fileExists: [string, string, Record<string, unknown>] = ['theme-file-exists', 'The file ui/tokens/themes/night.css exists and design.json does not list its theme: list it there, rename the file or delete it', { id: 'night', path: 'ui/tokens/themes/night.css' }];

// the refusal, then: nothing written, and the files and folders as they were
async function refusedUntouched(design: MemoryDesignFiles, action: () => unknown, ...refusal: [string, string, Record<string, unknown>?]) {
  const before = [[...design.files], [...design.folders]];
  await refusedLater(action, ...refusal);
  assert.deepEqual(design.writes, []);
  assert.deepEqual([[...design.files], [...design.folders]], before);
}

test('a theme file design.json does not list is never written over', async () => {
  const { design, create } = setup({ ...REAL, 'ui/tokens/themes/night.css': MINE });
  await refusedUntouched(design, () => create.execute({ id: 'night' }), ...fileExists);
});

test('a folder where the theme file would be is refused too', async () => {
  const { design, create } = setup();
  await design.makeFolder('ui/tokens/themes/night.css');
  await refusedUntouched(design, () => create.execute({ id: 'night' }), ...fileExists);
});

test('the unlisted theme file is refused after the source theme is checked and before a stylesheet is read', async () => {
  const { design, create } = setup({ 'design.json': DESIGN, 'ui/tokens/themes/night.css': MINE });
  await refusedUntouched(design, () => create.execute({ id: 'night', from: 'nope' }), 'theme-unknown', 'No theme nope', { theme: 'nope' });
  // no tokens.css: reading the stylesheets first would answer file-missing
  await refusedUntouched(design, () => create.execute({ id: 'night' }), ...fileExists);
  assert.deepEqual(design.reads, ['design.json', 'design.json']);
});

const OPEN = ':root {\n  --color-text: #111;\n';
const unreadable = (path: string): [string, string, Record<string, unknown>] => ['css-unreadable', `${path} cannot be edited safely: a brace is not closed (line 1). Correct the file first`, { path, problem: 'block', line: 1 }];
const BASE_FILE = 'ui/tokens/tokens.css';
const DARK_FILE = 'ui/tokens/themes/dark.css';
const OWN_FILE = 'ui/client/tokens/tokens.css';

test('a damaged stylesheet refuses a shared token, a space token and a damaged file of the chain: nothing is written', async () => {
  const shared = setup({ ...REAL, [BASE_FILE]: OPEN });
  await refusedUntouched(shared.design, () => shared.token.execute({ name: '--color-text', value: '#000' }), ...unreadable(BASE_FILE));
  const own = setup({ ...REAL, [OWN_FILE]: OPEN });
  await refusedUntouched(own.design, () => own.token.execute({ name: '--color-text', value: '#000', space: 'client' }), ...unreadable(OWN_FILE));
  // the space's theme file is not there: the damage is in the chain alone
  const chain = setup({ ...REAL, [BASE_FILE]: OPEN });
  await refusedUntouched(chain.design, () => chain.token.execute({ theme: 'dark', name: '--color-text', value: '#000', space: 'client' }), ...unreadable(BASE_FILE));
});

test('a damaged base or source stylesheet makes no theme, no folder and no change to design.json', async () => {
  // no ui/tokens/themes folder: it must not be made
  const base = setup({ 'design.json': DESIGN, [BASE_FILE]: OPEN });
  await refusedUntouched(base.design, () => base.create.execute({ id: 'night' }), ...unreadable(BASE_FILE));
  const source = setup({ ...REAL, [DARK_FILE]: OPEN });
  await refusedUntouched(source.design, () => source.create.execute({ id: 'night', from: 'dark' }), ...unreadable(DARK_FILE));
});

test('a value that is not closed is refused before anything is read', async () => {
  const { design, token } = setup();
  for (const value of ['calc(1px', "'"]) {
    for (const space of ['', 'client']) {
      const before = design.reads.length;
      await refusedUntouched(design, () => token.execute({ name: '--space', value, space }), 'token-value', `Not an acceptable value: ${value}`, { value });
      // a space's value is checked after design.json is read (0.1.x)
      assert.deepEqual(design.reads.slice(before), space ? ['design.json'] : []);
    }
  }
});

// a Latin-1 comment: not UTF-8
const latin1 = (text: string) => new Uint8Array(Buffer.from(`${text}/* é */\n`, 'latin1'));
const notUtf8 = (path: string): [string, string, Record<string, unknown>] => ['file-not-utf8', `${path} is not UTF-8 text: save it as UTF-8 first`, { path }];

test('a stylesheet that is not UTF-8 is not rewritten: the shared tokens, a space\'s own file', async () => {
  const shared = setup({ ...REAL, [DARK_FILE]: latin1(DARK) });
  await refusedUntouched(shared.design, () => shared.token.execute({ theme: 'dark', name: '--color-text', value: '#000' }), ...notUtf8(DARK_FILE));
  const own = setup({ ...REAL, [OWN_FILE]: latin1(':root {\n}\n') });
  await refusedUntouched(own.design, () => own.token.execute({ name: '--color-text', value: '#000', space: 'client' }), ...notUtf8(OWN_FILE));
});

test('a new theme is not copied from a base or a source that is not UTF-8', async () => {
  const base = setup({ 'design.json': DESIGN, [BASE_FILE]: latin1(TOKENS) });
  await refusedUntouched(base.design, () => base.create.execute({ id: 'night' }), ...notUtf8(BASE_FILE));
  const source = setup({ ...REAL, [DARK_FILE]: latin1(DARK) });
  await refusedUntouched(source.design, () => source.create.execute({ id: 'night', from: 'dark' }), ...notUtf8(DARK_FILE));
});

test('a file of the chain that is only checked may be of another encoding', async () => {
  const { design, token } = setup({ ...REAL, [BASE_FILE]: latin1(TOKENS) });
  await token.execute({ name: '--color-text', value: '#000', space: 'client' });
  assert.deepEqual(design.writes, [OWN_FILE]);
  assert.equal(design.files.get(OWN_FILE), `${HEADER}:root {\n  --color-text: #000;\n}\n`);
});

test('a token of a theme whose stylesheet is missing, or of a base without one, is refused and writes nothing', async () => {
  const ghost = setup({ ...REAL, 'design.json': '{"themes":[{"id":"ghost"}]}' });
  await refusedUntouched(ghost.design, () => ghost.token.execute({ theme: 'ghost', name: '--color-text', value: '#000' }), 'file-missing', 'No such file: ui/tokens/themes/ghost.css', { path: 'ui/tokens/themes/ghost.css' });
  const bare = setup({ 'design.json': DESIGN, [DARK_FILE]: DARK });
  await refusedUntouched(bare.design, () => bare.token.execute({ name: '--color-text', value: '#000' }), 'file-missing', `No such file: ${BASE_FILE}`, { path: BASE_FILE });
});

const NIGHT = 'ui/tokens/themes/night.css';
const failure = new Error('ENOSPC: no space left on device');
// a design whose writes of `path` fail, after half of the text when `partial`
class FailingWrites extends MemoryDesignFiles {
  failing: string | null;
  partial: boolean;

  constructor(files: Record<string, string>, path: string, partial = false) {
    super(files);
    this.failing = path;
    this.partial = partial;
  }

  override async write(path: string, text: string) {
    if (path !== this.failing) return super.write(path, text);
    if (this.partial) await super.write(path, text.slice(0, 10));
    throw failure;
  }
}

// the creation fails with the first error, and design.json is as it was
async function failsWith(design: FailingWrites, expected: Error) {
  await assert.rejects(() => new CreateThemeUseCase({ files: design }).execute({ id: 'night' }), (thrown) => thrown === expected);
  assert.equal(design.files.get('design.json'), DESIGN);
}

test('design.json that cannot be saved: the new stylesheet is removed and the next try works', async () => {
  const design = new FailingWrites(REAL, 'design.json');
  await failsWith(design, failure);
  assert.equal(design.files.has(NIGHT), false);
  design.failing = null;
  assert.deepEqual(await new CreateThemeUseCase({ files: design }).execute({ id: 'night' }), { id: 'night', title: 'night' });
  assert.equal(design.files.has(NIGHT), true);
});

test('a stylesheet written by half is removed, and design.json is not written', async () => {
  const design = new FailingWrites(REAL, NIGHT, true);
  await failsWith(design, failure);
  assert.deepEqual([design.files.has(NIGHT), design.writes], [false, [NIGHT]]);
});

test('a broken link where the stylesheet would be is refused by the write and stays', async () => {
  const design = new LinkedDesignFiles(REAL, [NIGHT]);
  await assert.rejects(() => new CreateThemeUseCase({ files: design }).execute({ id: 'night' }), { message: `Path not allowed: ${NIGHT}` });
  assert.deepEqual([design.broken.has(NIGHT), design.files.get('design.json')], [true, DESIGN]);
});

test('a clean-up that fails does not hide the error of the write', async () => {
  const unremovable = new FailingWrites(REAL, 'design.json');
  unremovable.removeFile = async () => { throw new Error('EPERM'); };
  await failsWith(unremovable, failure);
  assert.equal(unremovable.files.has(NIGHT), true);
  // nor when the file cannot even be asked about
  const unknown = new FailingWrites(REAL, 'design.json');
  const kind = unknown.kind.bind(unknown);
  let asked = 0;
  unknown.kind = async (path) => {
    if (path === NIGHT && (asked += 1) > 1) throw new Error('EACCES');
    return kind(path);
  };
  await failsWith(unknown, failure);
  assert.equal(asked, 2);
});
