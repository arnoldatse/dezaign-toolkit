// The use cases of the themes, on the in-memory design (behavior of the themes store of 0.1.x, its known path bug included).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CreateThemeUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../../dist/toolkit/tools/app/themes/use-cases.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mjs';
import { refusedLater } from './helpers/refused.mjs';

const DESIGN = '{\n  "themes": [\n    {\n      "id": "dark",\n      "title": "Dark"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "client",\n      "title": "Client"\n    }\n  ]\n}\n';
const TOKENS = ':root {\n  --color-text: #111;\n  --space: 4px;\n}\n';
const DARK = ":root[data-theme='dark'] {\n  --color-text: #eee;\n}\n";
// 0.1.x builds the paths 'ui' + space folder + 'tokens/…': the files below are where it reads and writes (the known bug)
const BUGGY = { 'design.json': DESIGN, 'uitokens/tokens.css': TOKENS, 'uitokens/themes/dark.css': DARK };
// a design as it really is: the token files under ui/
const REAL = { 'design.json': DESIGN, 'ui/tokens/tokens.css': TOKENS, 'ui/tokens/themes/dark.css': DARK };
const setup = (files = BUGGY) => {
  const design = new MemoryDesignFiles(files);
  return { design, token: new SetThemeTokenUseCase({ files: design }), create: new CreateThemeUseCase({ files: design }), app: new SetApplicationThemeUseCase({ files: design }) };
};
const HEADER = '/* The values of the space client: they replace the inherited ones. Edited on the themes page. */\n';

test('KNOWN BUG: on a real design, setting a token or creating a theme fails on the path without separator (uitokens/…)', async () => {
  const { design, token, create } = setup(REAL);
  const missing = ['file-missing', 'No such file: uitokens/tokens.css', { path: 'uitokens/tokens.css' }];
  await refusedLater(() => token.execute({ name: '--color-text', value: '#000' }), ...missing);
  await refusedLater(() => create.execute({ id: 'night', title: 'Night' }), ...missing);
  // the tokens of the chain are read through the same path, so no token is ever found
  await refusedLater(() => token.execute({ name: '--color-text', value: '#000', space: 'client' }), 'token-not-in-chain', 'No token --color-text in the tokens of client: add it in a tokens.css first', { name: '--color-text', space: 'client' });
  assert.deepEqual([...design.files.keys()], ['design.json', 'ui/tokens/tokens.css', 'ui/tokens/themes/dark.css']);
});

test('a token of the base takes the new value, trimmed', async () => {
  const { design, token } = setup();
  assert.deepEqual(await token.execute({ name: '--color-text', value: ' #000 ' }), { theme: 'base', name: '--color-text', value: '#000' });
  assert.equal(design.files.get('uitokens/tokens.css'), ':root {\n  --color-text: #000;\n  --space: 4px;\n}\n');
});

test('a value with $ is written as 0.1.x wrote it: the replacement pattern of String.replace reads it', async () => {
  const { design, token } = setup();
  await token.execute({ name: '--space', value: 'calc($1)' });
  assert.equal(design.files.get('uitokens/tokens.css'), ':root {\n  --color-text: #111;\n  --space: calc(  --space: );\n}\n');
});

test('the base needs the token; another theme gets the token added', async () => {
  const { design, token } = setup();
  await refusedLater(() => token.execute({ name: '--nope', value: '1px' }), 'token-missing', 'No token --nope in tokens.css: add it there first', { name: '--nope' });
  assert.deepEqual(await token.execute({ theme: 'dark', name: '--space', value: '8px' }), { theme: 'dark', name: '--space', value: '8px' });
  assert.equal(design.files.get('uitokens/themes/dark.css'), ":root[data-theme='dark'] {\n  --color-text: #eee;\n  --space: 8px;\n}\n");
  await token.execute({ theme: 'dark', name: '--color-text', value: '#fff' });
  assert.equal(design.files.get('uitokens/themes/dark.css'), ":root[data-theme='dark'] {\n  --color-text: #fff;\n  --space: 8px;\n}\n");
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
  await refusedLater(() => token.execute({ name: '--x', value: '1', space: 'client' }), 'token-not-in-chain', 'No token --x in the tokens of client: add it in a tokens.css first', { name: '--x', space: 'client' });
  assert.deepEqual(design.files, setup().design.files);
});

test('a space gives its own value to a token of the chain: its stylesheet is made, changed, and the value removed when empty', async () => {
  const { design, token } = setup();
  assert.deepEqual(await token.execute({ name: '--color-text', value: ' #000 ', space: 'client' }), { theme: 'base', name: '--color-text', value: '#000', space: 'client' });
  assert.equal(design.files.get('uiclient/tokens/tokens.css'), `${HEADER}:root {\n  --color-text: #000;\n}\n`);
  await token.execute({ name: '--color-text', value: '#222', space: 'client' });
  assert.equal(design.files.get('uiclient/tokens/tokens.css'), `${HEADER}:root {\n  --color-text: #222;\n}\n`);
  assert.deepEqual(await token.execute({ name: '--color-text', value: '', space: 'client' }), { theme: 'base', name: '--color-text', value: '', space: 'client' });
  assert.equal(design.files.get('uiclient/tokens/tokens.css'), `${HEADER}:root {\n}\n`);
});

test('a space value in a theme goes to the space stylesheet of that theme; a token of the space itself is in its chain', async () => {
  const { design, token } = setup({ 'design.json': DESIGN, 'uiclient/tokens/tokens.css': ':root {\n  --brand: red;\n}\n' });
  assert.deepEqual(await token.execute({ theme: 'dark', name: '--brand', value: 'blue', space: 'client' }), { theme: 'dark', name: '--brand', value: 'blue', space: 'client' });
  assert.equal(design.files.get('uiclient/tokens/themes/dark.css'), "/* The values of the space client in the theme dark: they replace the inherited ones. Edited on the themes page. */\n:root[data-theme='dark'] {\n  --brand: blue;\n}\n");
});

test('a new theme copies the base, is listed in design.json and gets its id as title when none is given', async () => {
  const { design, create } = setup({ 'design.json': DESIGN, 'uitokens/tokens.css': TOKENS });
  assert.deepEqual(await create.execute({ id: 'night', title: 'Night' }), { id: 'night', title: 'Night' });
  assert.equal(design.files.get('uitokens/themes/night.css'), "/* Theme \"Night\", copied from base. Edited on the themes page (/themes/). */\n:root[data-theme='night'] {\n  --color-text: #111;\n  --space: 4px;\n}\n");
  assert.equal(design.files.get('design.json'), '{\n  "themes": [\n    {\n      "id": "dark",\n      "title": "Dark"\n    },\n    {\n      "id": "night",\n      "title": "Night"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "client",\n      "title": "Client"\n    }\n  ]\n}\n');
});

test('a new theme from another theme takes its values; the title is kept at 60 characters in design.json', async () => {
  const { design, create } = setup();
  const title = `${'t'.repeat(60)}u`;
  assert.deepEqual(await create.execute({ id: 'dusk', title, from: 'dark' }), { id: 'dusk', title });
  assert.equal(design.files.get('uitokens/themes/dusk.css'), `/* Theme "${title}", copied from dark. Edited on the themes page (/themes/). */\n:root[data-theme='dusk'] {\n  --color-text: #eee;\n  --space: 4px;\n}\n`);
  assert.deepEqual(JSON.parse(design.files.get('design.json')).themes, [{ id: 'dark', title: 'Dark' }, { id: 'dusk', title: 't'.repeat(60) }]);
  assert.deepEqual(await create.execute({ id: 'dawn' }), { id: 'dawn', title: 'dawn' });
  assert.deepEqual(JSON.parse(design.files.get('design.json')).themes[2], { id: 'dawn', title: 'dawn' });
});

test('a design without themes gets its first one; a design.json written with CRLF keeps CRLF', async () => {
  const { design, create } = setup({ 'design.json': '{\r\n  "name": "x"\r\n}\r\n', 'uitokens/tokens.css': TOKENS });
  await create.execute({ id: 'night', title: 'Night' });
  assert.equal(design.files.get('design.json'), '{\r\n  "name": "x",\r\n  "themes": [\r\n    {\r\n      "id": "night",\r\n      "title": "Night"\r\n    }\r\n  ]\r\n}\r\n');
});

test('a new theme is refused in the order of 0.1.x: id before design.json, taken id, unknown source, missing stylesheet', async () => {
  await refusedLater(() => setup({}).create.execute({ id: 'Dark' }), 'theme-id', 'A theme id is lowercase letters, digits and dashes', {});
  await refusedLater(() => setup({}).create.execute({ id: 'night' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  const { create } = setup({ ...BUGGY, 'design.json': '{"themes":[{"id":"dark"},{"id":"ghost"}]}' });
  await refusedLater(() => create.execute({ id: 'dark' }), 'theme-exists', 'The theme dark exists', { id: 'dark' });
  await refusedLater(() => create.execute({ id: 'base' }), 'theme-exists', 'The theme base exists', { id: 'base' });
  await refusedLater(() => create.execute({ id: 'night', from: 'nope' }), 'theme-unknown', 'No theme nope', { theme: 'nope' });
  await refusedLater(() => create.execute({ id: 'night', from: 'ghost' }), 'file-missing', 'No such file: uitokens/themes/ghost.css', { path: 'uitokens/themes/ghost.css' });
});

test('the theme of the application is set in design.json, the base included', async () => {
  const { design, app } = setup();
  assert.deepEqual(await app.execute({ id: 'dark' }), { theme: 'dark' });
  assert.equal(design.files.get('design.json'), '{\n  "themes": [\n    {\n      "id": "dark",\n      "title": "Dark"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "client",\n      "title": "Client"\n    }\n  ],\n  "theme": "dark"\n}\n');
  assert.deepEqual(await app.execute({ id: 'base' }), { theme: 'base' });
  assert.equal(JSON.parse(design.files.get('design.json')).theme, 'base');
  await refusedLater(() => app.execute({ id: 'nope' }), 'theme-unknown', 'No theme nope', { theme: 'nope' });
  await refusedLater(() => setup({}).app.execute({ id: 'dark' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
});
