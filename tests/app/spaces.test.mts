// The use cases of the spaces of the UI design, on the in-memory design (behavior of the spaces store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RelinkPagesUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, DescribeSpacesUseCase, MoveSpaceEntryUseCase, RenameSpaceUseCase, UpdateSpaceUseCase } from '../../dist/toolkit/tools/app/spaces/use-cases.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
// Each `!` below: the test builds or reads that element just above, so it is there.

const DESIGN = {
  languages: ['en', 'fr'],
  spaces: [{ id: 'client', title: 'Client' }, { id: 'client/web', title: 'Web', platform: 'web' }],
  pages: [{ id: 'home' }, { id: 'login', space: 'client/web', folder: 'auth' }],
  components: [{ id: 'button' }, { id: 'card', space: 'client' }],
};
const SHARED_SCRIPTS = "// Registers every component of this space (shared). A new component adds its import here and its stylesheet in components.css.\nimport './button/button.js';\nimport './card/card.js';\n";
const SHARED_STYLES = "/* Every component stylesheet of this space (shared). A new component adds its line here and its import in index.js. */\n@import url('/components/button/button.css');\n";
const COMMENTS = { comments: [{ id: 'C-001', page: '/pages/home/' }, { id: 'C-002', page: '/client/web/pages/login/' }, { id: 'C-003', page: '/components/button/demo.html' }] };
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The fixture design: two spaces, a page and a component in the shared space, one of each in a space. */
const fixture = (extra: Record<string, string | Uint8Array> = {}) => new MemoryDesignFiles({
  'design.json': json(DESIGN),
  'comments.json': JSON.stringify(COMMENTS),
  'ui/.gitkeep': '',
  'ui/pages/home/index.html': '<p>home</p>',
  'ui/client/web/pages/login/index.html': '<p>login</p>',
  'ui/client/web/spec/index.html': '<p>spec</p>',
  'ui/client/web/i18n/en.json': '{"login.title":"Login","login.help":"Help"}',
  'ui/client/web/i18n/fr.json': '{"login.title":"Connexion"}',
  'ui/i18n/en.json': '{"home.title":"Home"}',
  'ui/i18n/fr.json': '{"login.title":"Ancienne"}',
  'ui/tokens/tokens.css': ':root {}',
  'ui/tokens/themes/dark.css': '',
  'ui/tokens/themes/notes.txt': '',
  'ui/styles/base.css': '',
  'ui/styles/Print.css': '',
  'ui/styles/readme.md': '',
  'ui/components/index.js': SHARED_SCRIPTS,
  'ui/components/components.css': SHARED_STYLES,
  'ui/components/button/button.js': '',
  'ui/client/components/card/card.js': '',
  'ui/screenshots/client/web/pages/login/desktop.png': 'png',
  ...extra,
});

/**
 * A fake of the documents feature's relink use case (RelinkPagesUseCase: `plan({ rename })`, then `execute({ writes })`): records,
 * once executed, what each ref of the documents became. The real one is wired by a test below.
 */
const relinker = (refs = ['home', 'client/web/login', 'client/webs/login', 'client']) => {
  const calls: unknown[] = [];
  // a fake that only records, with its own shapes
  return { calls, plan: async ({ rename }: { rename: (ref: string) => string }) => refs.map(rename), execute: async ({ writes }: { writes: unknown }) => calls.push(writes) } as unknown as RelinkPagesUseCase & { calls: unknown[] };
};
const design = (files: MemoryDesignFiles): DesignConfig => JSON.parse(files.files.get('design.json') as string);
const pagesOf = (files: MemoryDesignFiles) => (JSON.parse(files.files.get('comments.json') as string) as { comments: Comment[] }).comments.map((comment) => comment.page);
const MISSING_DESIGN: [string, string, Record<string, unknown>] = ['file-missing', 'No such file: design.json', { path: 'design.json' }];

test('describing gives every space, the shared one first, with the files it has; names are sorted by code unit', async () => {
  assert.deepEqual(await new DescribeSpacesUseCase({ files: fixture() }).execute(), [
    { id: '', title: '', files: { tokens: true, themes: ['dark'], styles: ['Print.css', 'base.css'], i18n: ['en', 'fr'], components: true, spec: false } },
    { id: 'client', title: 'Client', files: { tokens: false, themes: [], styles: [], i18n: [], components: false, spec: false } },
    { id: 'client/web', title: 'Web', platform: 'web', files: { tokens: false, themes: [], styles: [], i18n: ['en', 'fr'], components: false, spec: true } },
  ]);
});

test('a private stylesheet or theme is not listed, in any case', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{}', 'ui/styles/base.css': '', 'ui/styles/.dezaign-s.css': '', 'ui/styles/.Dezaign-t.css': '', 'ui/tokens/themes/dark.css': '', 'ui/tokens/themes/.dezaign-t.css': '' });
  const [shared] = await new DescribeSpacesUseCase({ files }).execute();
  assert.deepEqual([shared!.files.styles, shared!.files.themes], [['base.css'], ['dark']]);
});

test('a design with no spaces describes the shared space only; no design.json is a file-missing error', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{}' });
  assert.deepEqual(await new DescribeSpacesUseCase({ files }).execute(), [
    { id: '', title: '', files: { tokens: false, themes: [], styles: [], i18n: [], components: false, spec: false } },
  ]);
  await refusedLater(() => new DescribeSpacesUseCase({ files: new MemoryDesignFiles() }).execute(), ...MISSING_DESIGN);
});

test('an id written with extra slashes or "." is looked at in its folder and given back as written; ".." and a backslash are refused', async () => {
  const describeIds = (ids: string[]) => {
    const files = new MemoryDesignFiles({ 'design.json': JSON.stringify({ spaces: ids.map((id: string) => ({ id, title: 'T' })) }), 'ui/client/tokens/tokens.css': '', 'ui/client/web/spec/index.html': '' });
    return new DescribeSpacesUseCase({ files }).execute();
  };
  const spaces = await describeIds(['client/', '/client', './client', 'client//web']);
  assert.deepEqual(spaces.slice(1).map((space) => [space.id, space.files.tokens, space.files.spec]), [['client/', true, false], ['/client', true, false], ['./client', true, false], ['client//web', false, true]]);
  await assert.rejects(describeIds(['a/../client']), { message: 'Path not allowed: ui/a/../client/tokens/tokens.css' });
  await assert.rejects(describeIds(['client\\web']), { message: 'Path not allowed: ui/client\\web/tokens/tokens.css' });
});

test('creating a space lists it with the missing spaces above it, sorted, and gives its empty folder a .gitkeep', async () => {
  const files = fixture();
  assert.deepEqual(await new CreateSpaceUseCase({ files }).execute({ id: ' /shop/web-app/ ', title: '', platform: 'mobile' }), { id: 'shop/web-app' });
  assert.deepEqual(design(files).spaces, [
    { id: 'client', title: 'Client' },
    { id: 'client/web', title: 'Web', platform: 'web' },
    { id: 'shop', title: 'Shop' },
    { id: 'shop/web-app', title: 'Web app', platform: 'mobile' },
  ]);
  assert.equal(files.files.get('ui/shop/web-app/.gitkeep'), '');
  assert.equal(await files.kind('ui/shop/.gitkeep'), null);
});

test('a new space whose folder holds files gets no .gitkeep; a design with no spaces gets its list', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{"pages":[]}', 'ui/admin/tokens/tokens.css': '' });
  assert.deepEqual(await new CreateSpaceUseCase({ files }).execute({ id: 'admin', title: ' Back office ' }), { id: 'admin' });
  assert.equal(files.files.get('design.json'), '{\n  "pages": [],\n  "spaces": [\n    {\n      "id": "admin",\n      "title": "Back office"\n    }\n  ]\n}\n');
  assert.equal(await files.kind('ui/admin/.gitkeep'), null);
});

test('a bad id is refused before design.json is read, a bad platform after the design is read and the id checked (the order of 0.1.x)', async () => {
  // no design.json: a bad id gives its own error, a bad platform the file-missing one (it is checked after the read)
  const create = new CreateSpaceUseCase({ files: new MemoryDesignFiles() });
  await refusedLater(() => create.execute({ id: 'Bad Id' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Bad Id', { space: 'Bad Id' });
  // @ts-expect-error: no id at all is given
  await refusedLater(() => create.execute({}), 'space-id', 'A space is kebab-case names separated by / (client, client/web): undefined', { space: undefined });
  await refusedLater(() => create.execute({ id: 'pages/Bad' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): pages/Bad', { space: 'pages/Bad' });
  await refusedLater(() => create.execute({ id: 'client/pages' }), 'space-name-reserved', '"pages" is a folder of the design, not a space name', { space: 'client/pages', reserved: 'pages' });
  await refusedLater(() => new CreateSpaceUseCase({ files: fixture() }).execute({ id: 'admin', platform: 'tv' }), 'space-platform', 'A platform is web, mobile, desktop', { platform: 'tv' });
  await refusedLater(() => create.execute({ id: 'admin', platform: 'tv' }), ...MISSING_DESIGN);
  await refusedLater(() => create.execute({ id: 'admin', platform: 'web' }), ...MISSING_DESIGN);
});

test('an id that cannot be read as text is a defect, not a space error', async () => {
  const id = { toString() { throw new TypeError('no text'); } };
  // @ts-expect-error: the id is not a text
  await assert.rejects(new CreateSpaceUseCase({ files: fixture() }).execute({ id }), { name: 'TypeError', message: 'no text' });
});

test('a space already listed, or whose folder holds pages or components, is refused and nothing is written', async () => {
  const files = fixture({ 'ui/admin/pages/x/index.html': '', 'ui/shop/components/y/y.js': '' });
  const create = new CreateSpaceUseCase({ files });
  await refusedLater(() => create.execute({ id: 'client' }), 'space-exists', 'The space client already exists', { space: 'client' });
  await refusedLater(() => create.execute({ id: 'admin' }), 'space-holds-design', 'content/ui/admin/ already holds a design: declare it in design.json instead', { space: 'admin' });
  await refusedLater(() => create.execute({ id: 'shop' }), 'space-holds-design', 'content/ui/shop/ already holds a design: declare it in design.json instead', { space: 'shop' });
  assert.equal(files.files.get('design.json'), json(DESIGN));
});

test('updating a space changes its title and platform, keeping the CRLF line ends of design.json', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{\r\n  "spaces": [{ "id": "client", "title": "Client", "platform": "web" }]\r\n}\r\n' });
  const update = new UpdateSpaceUseCase({ files });
  assert.deepEqual(await update.execute({ id: 'client', title: ' Customers ', platform: '' }), { id: 'client', title: 'Customers' });
  assert.equal(files.files.get('design.json'), '{\r\n  "spaces": [\r\n    {\r\n      "id": "client",\r\n      "title": "Customers"\r\n    }\r\n  ]\r\n}\r\n');
  assert.deepEqual(await update.execute({ id: 'client', platform: 'desktop' }), { id: 'client', title: 'Customers', platform: 'desktop' });
  await refusedLater(() => update.execute({ id: 'nope', title: 'x' }), 'space-unknown', 'No space nope', { space: 'nope' });
  await refusedLater(() => new UpdateSpaceUseCase({ files: new MemoryDesignFiles() }).execute({ id: 'client' }), ...MISSING_DESIGN);
});

test('renaming a space moves its folder and screenshots, renames it in design.json, the comments and the documents', async () => {
  const files = fixture();
  const relinkPages = relinker();
  assert.deepEqual(await new RenameSpaceUseCase({ files, relinkPages }).execute({ id: 'client/web', to: 'shop/web' }), { id: 'shop/web' });
  assert.equal(files.files.get('ui/shop/web/pages/login/index.html'), '<p>login</p>');
  assert.equal(await files.kind('ui/client/web'), null);
  assert.equal(files.files.get('ui/screenshots/shop/web/pages/login/desktop.png'), 'png');
  assert.equal(await files.kind('ui/screenshots/client/web'), null);
  assert.deepEqual(design(files).spaces, [{ id: 'client', title: 'Client' }, { id: 'shop', title: 'Shop' }, { id: 'shop/web', title: 'Web', platform: 'web' }]);
  assert.deepEqual(design(files).pages, [{ id: 'home' }, { id: 'login', space: 'shop/web', folder: 'auth' }]);
  assert.deepEqual(pagesOf(files), ['/pages/home/', '/shop/web/pages/login/', '/components/button/demo.html']);
  assert.equal(files.files.get('comments.json'), json({ comments: [{ id: 'C-001', page: '/pages/home/' }, { id: 'C-002', page: '/shop/web/pages/login/' }, { id: 'C-003', page: '/components/button/demo.html' }] }));
  assert.deepEqual(relinkPages.calls, [['home', 'shop/web/login', 'client/webs/login', 'client']]);
});

test('renaming a space leaves the comments of a space whose name only starts the same (client/webs for client/web)', async () => {
  const comments = { comments: [{ id: 'C-001', page: '/client/web/pages/login/' }, { id: 'C-002', page: '/client/webs/pages/x/' }, { id: 'C-003', page: '/client/web' }] };
  const files = fixture({ 'comments.json': JSON.stringify(comments) });
  await new RenameSpaceUseCase({ files, relinkPages: relinker() }).execute({ id: 'client/web', to: 'shop/web' });
  assert.equal(files.files.get('comments.json'), json({ comments: [{ id: 'C-001', page: '/shop/web/pages/login/' }, { id: 'C-002', page: '/client/webs/pages/x/' }, { id: 'C-003', page: '/client/web' }] }));
});

test('a space with no screenshots nor comments to change is renamed; comments.json is left as it was or absent', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{"spaces":[{"id":"admin","title":"Admin"}],"pages":[],"components":[]}', 'ui/admin/.gitkeep': '' });
  const relinkPages = relinker();
  assert.deepEqual(await new RenameSpaceUseCase({ files, relinkPages }).execute({ id: 'admin', to: 'office' }), { id: 'office' });
  assert.equal(files.files.get('ui/office/.gitkeep'), '');
  assert.equal(await files.kind('comments.json'), null);
  assert.equal(await files.kind('ui/screenshots'), null);
  assert.deepEqual(relinkPages.calls, [['home', 'client/web/login', 'client/webs/login', 'client']]);
  const kept = fixture();
  await new RenameSpaceUseCase({ files: kept, relinkPages: relinker() }).execute({ id: 'client', to: 'customer' });
  assert.equal(kept.files.get('comments.json'), json({ comments: [{ id: 'C-001', page: '/pages/home/' }, { id: 'C-002', page: '/customer/web/pages/login/' }, { id: 'C-003', page: '/components/button/demo.html' }] }));
  const unchanged = new MemoryDesignFiles({ 'design.json': '{"spaces":[{"id":"admin","title":"Admin"}],"pages":[],"components":[]}', 'ui/admin/.gitkeep': '', 'comments.json': '{"comments":[{"page":"/pages/x/"}]}' });
  await new RenameSpaceUseCase({ files: unchanged, relinkPages: relinker() }).execute({ id: 'admin', to: 'office' });
  assert.equal(unchanged.files.get('comments.json'), '{"comments":[{"page":"/pages/x/"}]}');
});

test('renaming a space listed in design.json whose folder is missing fails on the move: design.json, comments and documents untouched, nothing written', async () => {
  const listed = json({ ...DESIGN, spaces: [...DESIGN.spaces, { id: 'shop', title: 'Shop' }] });
  const files = fixture({ 'design.json': listed });
  const relinkPages = relinker();
  await assert.rejects(() => new RenameSpaceUseCase({ files, relinkPages }).execute({ id: 'shop', to: 'office' }), { name: 'Error', message: "ENOENT: no such file or directory, rename 'ui/shop' -> 'ui/office'" });
  assert.equal(files.files.get('design.json'), listed);
  assert.equal(files.files.get('comments.json'), JSON.stringify(COMMENTS));
  assert.deepEqual(relinkPages.calls, []);
  assert.deepEqual(files.writes, []);
});

test('renaming to the same id does nothing; into itself, a bad id, an unknown source or a taken target are refused', async () => {
  const rename = new RenameSpaceUseCase({ files: new MemoryDesignFiles(), relinkPages: relinker() });
  assert.deepEqual(await rename.execute({ id: 'client', to: ' client/' }), { id: 'client' });
  await refusedLater(() => rename.execute({ id: 'client', to: 'client/web' }), 'space-into-itself', 'A space cannot go into itself: client → client/web', { source: 'client', target: 'client/web' });
  await refusedLater(() => rename.execute({ id: 'client', to: 'Web' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Web', { space: 'Web' });
  await refusedLater(() => rename.execute({ id: 'client', to: 'web' }), ...MISSING_DESIGN);
  const files = fixture({ 'ui/admin/notes.txt': '' });
  const taken = new RenameSpaceUseCase({ files, relinkPages: relinker() });
  await refusedLater(() => taken.execute({ id: 'nope', to: 'web' }), 'space-unknown', 'No space nope', { space: 'nope' });
  await refusedLater(() => taken.execute({ id: 'client/web', to: 'client' }), 'space-exists', 'The space client already exists', { space: 'client' });
  await refusedLater(() => taken.execute({ id: 'client/web', to: 'admin' }), 'space-exists', 'The space admin already exists', { space: 'admin' });
  assert.equal(files.files.get('design.json'), json(DESIGN));
});

test('deleting an empty space removes its folder and its entry; the last one removes the list', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{"spaces":[{"id":"admin","title":"Admin"}],"pages":[],"components":[]}', 'ui/admin/.gitkeep': '', 'ui/admin/tokens/.gitkeep': '' });
  assert.deepEqual(await new DeleteSpaceUseCase({ files }).execute({ id: 'admin' }), { id: 'admin' });
  assert.equal(await files.kind('ui/admin'), null);
  assert.equal(files.files.get('design.json'), '{\n  "pages": [],\n  "components": []\n}\n');
  const noFolder = new MemoryDesignFiles({ 'design.json': '{"spaces":[{"id":"a","title":"A"},{"id":"b","title":"B"}],"pages":[],"components":[]}' });
  await new DeleteSpaceUseCase({ files: noFolder }).execute({ id: 'a' });
  assert.deepEqual(design(noFolder).spaces, [{ id: 'b', title: 'B' }]);
});

test('a space that is unknown, holds spaces, pages, components or files is not deleted', async () => {
  const del = new DeleteSpaceUseCase({ files: fixture() });
  await refusedLater(() => del.execute({ id: 'nope' }), 'space-unknown', 'No space nope', { space: 'nope' });
  await refusedLater(() => del.execute({ id: 'client' }), 'space-has-spaces', 'The space client holds other spaces: client/web', { space: 'client' });
  await refusedLater(() => del.execute({ id: 'client/web' }), 'space-not-empty', 'The space client/web is not empty: login', { space: 'client/web' });
  await refusedLater(() => del.execute({ id: '' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): ', { space: '' });
  await refusedLater(() => new DeleteSpaceUseCase({ files: new MemoryDesignFiles() }).execute({ id: 'a' }), ...MISSING_DESIGN);
  const files = new MemoryDesignFiles({ 'design.json': '{"spaces":[{"id":"admin","title":"Admin"}],"pages":[],"components":[]}', 'ui/admin/.gitkeep': '', 'ui/admin/tokens/tokens.css': '', 'ui/admin/i18n/en.json': '{}' });
  await refusedLater(() => new DeleteSpaceUseCase({ files }).execute({ id: 'admin' }), 'space-has-files', 'content/ui/admin/ still holds 2 file(s) (tokens, styles, texts or spec): move or delete them first', { space: 'admin', count: 2 });
  assert.equal(files.files.get('ui/admin/tokens/tokens.css'), '');
});

test('a space gets its own spec page and screens file; its .gitkeep goes', async () => {
  const files = fixture({ 'ui/client/.gitkeep': '' });
  assert.deepEqual(await new CreateSpaceSpecUseCase({ files }).execute({ id: 'client' }), { id: 'client' });
  const page = (files.files.get('ui/client/spec/index.html') as string).split('\n');
  assert.equal(page.length, 45);
  assert.equal(page[5], '    <title>Design specification: Client</title>');
  assert.equal(page[14], '      The specification of the space client: what it adds to the shared specification (/spec/) or gives another value.');
  assert.deepEqual(page.slice(-2), ['</html>', '']);
  assert.equal(files.files.get('ui/client/spec/screens.json'), '[{ "name": "spec", "viewports": ["desktop"] }]\n');
  assert.equal(await files.kind('ui/client/.gitkeep'), null);
});

test('a spec is refused for an unknown space or one that has its spec already', async () => {
  const spec = new CreateSpaceSpecUseCase({ files: fixture() });
  await refusedLater(() => spec.execute({ id: 'nope' }), 'space-unknown', 'No space nope', { space: 'nope' });
  await refusedLater(() => spec.execute({ id: 'client/web' }), 'space-spec-exists', 'The space client/web already has its spec', { space: 'client/web' });
  await refusedLater(() => spec.execute({ id: 'Bad' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Bad', { space: 'Bad' });
  await refusedLater(() => new CreateSpaceSpecUseCase({ files: new MemoryDesignFiles() }).execute({ id: 'client' }), ...MISSING_DESIGN);
});

test('a page moved into the shared space takes its folder, its free texts and its comments; its screenshots go', async () => {
  const files = fixture();
  const relinkPages = relinker();
  const move = new MoveSpaceEntryUseCase({ files, relinkPages });
  assert.deepEqual(await move.execute({ kind: 'pages', id: 'login', from: 'client/web' }), { id: 'login', space: '', texts: 1, kept: ['login.title'] });
  assert.equal(files.files.get('ui/pages/login/index.html'), '<p>login</p>');
  assert.equal(await files.kind('ui/client/web/pages/login'), null);
  assert.equal(await files.kind('ui/.gitkeep'), null);
  assert.equal(await files.kind('ui/screenshots/client/web/pages/login'), null);
  assert.equal(files.files.get('ui/i18n/en.json'), '{\n  "home.title": "Home",\n  "login.help": "Help"\n}\n');
  assert.equal(files.files.get('ui/client/web/i18n/en.json'), '{\n  "login.title": "Login"\n}\n');
  assert.equal(files.files.get('ui/i18n/fr.json'), '{"login.title":"Ancienne"}');
  assert.equal(files.files.get('ui/client/web/i18n/fr.json'), '{"login.title":"Connexion"}');
  assert.deepEqual(design(files).pages, [{ id: 'home' }, { id: 'login' }]);
  assert.deepEqual(pagesOf(files), ['/pages/home/', '/pages/login/', '/components/button/demo.html']);
  assert.deepEqual(relinkPages.calls, [['home', 'login', 'client/webs/login', 'client']]);
});

test('the texts moved with a page keep the line ends of each file: CRLF where the file had CRLF, LF where it had LF', async () => {
  const files = fixture({ 'ui/client/web/i18n/en.json': '{\r\n  "login.title": "Login",\r\n  "login.help": "Help"\r\n}\r\n' });
  await new MoveSpaceEntryUseCase({ files, relinkPages: relinker() }).execute({ kind: 'pages', id: 'login', from: 'client/web' });
  assert.equal(files.files.get('ui/client/web/i18n/en.json'), '{\r\n  "login.title": "Login"\r\n}\r\n');
  assert.equal(files.files.get('ui/i18n/en.json'), '{\n  "home.title": "Home",\n  "login.help": "Help"\n}\n');
});

test('texts of a page moved into a new space folder are written there, its i18n folder made', async () => {
  const back = fixture({ 'design.json': json({ ...DESIGN, spaces: [...DESIGN.spaces, { id: 'shop', title: 'Shop' }] }) });
  const moved = await new MoveSpaceEntryUseCase({ files: back, relinkPages: relinker() }).execute({ kind: 'pages', id: 'login', from: 'client/web', to: 'shop' });
  assert.deepEqual(moved, { id: 'login', space: 'shop', texts: 3, kept: [] });
  assert.equal(back.files.get('ui/shop/i18n/en.json'), '{\n  "login.help": "Help",\n  "login.title": "Login"\n}\n');
  assert.equal(back.files.get('ui/shop/i18n/fr.json'), '{\n  "login.title": "Connexion"\n}\n');
  assert.equal(back.files.get('ui/client/web/i18n/fr.json'), '{}\n');
  assert.equal(back.files.get('ui/client/web/i18n/en.json'), '{}\n');
  assert.deepEqual(design(back).pages, [{ id: 'home' }, { id: 'login', space: 'shop' }]);
});

test('a component moved into a space below is unregistered from the old space and registered in the new one', async () => {
  const files = fixture();
  const relinkPages = relinker();
  assert.deepEqual(await new MoveSpaceEntryUseCase({ files, relinkPages }).execute({ kind: 'components', id: 'button', to: 'client' }), { id: 'button', space: 'client', texts: 0, kept: [] });
  assert.equal(files.files.get('ui/client/components/button/button.js'), '');
  assert.equal(files.files.get('ui/components/index.js'), "// Registers every component of this space (shared). A new component adds its import here and its stylesheet in components.css.\nimport './card/card.js';\n");
  // an existing stylesheet keeps the header it has
  assert.equal(files.files.get('ui/components/components.css'), '/* Every component stylesheet of this space (shared). A new component adds its line here and its import in index.js. */\n');
  assert.equal(files.files.get('ui/client/components/index.js'), "// Registers every component of this space (client). A new component adds its import here and its stylesheet in components.css.\nimport './button/button.js';\n");
  assert.equal(files.files.get('ui/client/components/components.css'), "/* Every component stylesheet of this space (client). A new component adds its line here and its import in the index file beside it. */\n@import url('/client/components/button/button.css');\n");
  assert.deepEqual(design(files).components, [{ id: 'button', space: 'client' }, { id: 'card', space: 'client' }]);
  assert.deepEqual(pagesOf(files), ['/pages/home/', '/client/web/pages/login/', '/client/components/button/demo.html']);
  assert.deepEqual(relinkPages.calls, [['home', 'client/web/login', 'client/webs/login', 'client']]);
});

test('a moved component never renames a page reference of the same id; a page of its id in the target space does not stop it', async () => {
  const files = fixture({ 'design.json': json({ ...DESIGN, pages: [...DESIGN.pages, { id: 'button', space: 'client' }] }) });
  const relinkPages = relinker(['button', 'client/button', 'home']);
  assert.deepEqual(await new MoveSpaceEntryUseCase({ files, relinkPages }).execute({ kind: 'components', id: 'button', to: 'client' }), { id: 'button', space: 'client', texts: 0, kept: [] });
  assert.deepEqual(relinkPages.calls, [['button', 'client/button', 'home']]);
  assert.deepEqual(design(files).components, [{ id: 'button', space: 'client' }, { id: 'card', space: 'client' }]);
});

test('a component whose old space has no registry files writes none there; a line already registered is not written again', async () => {
  const files = fixture();
  await new MoveSpaceEntryUseCase({ files, relinkPages: relinker() }).execute({ kind: 'components', id: 'card', from: 'client' });
  assert.equal(await files.kind('ui/client/components/index.js'), null);
  assert.equal(await files.kind('ui/client/components/components.css'), null);
  assert.equal(files.files.get('ui/components/index.js'), SHARED_SCRIPTS);
  assert.equal(files.files.get('ui/components/components.css'), `${SHARED_STYLES}@import url('/components/card/card.css');\n`);
  assert.deepEqual(design(files).components, [{ id: 'button' }, { id: 'card' }]);
});

test('a move to the same space does nothing; a bad kind is refused before design.json is read, a bad target after (the order of 0.1.x)', async () => {
  // with no design.json, a bad kind gives its own error and a bad target the file-missing one (it is checked after the read)
  const files = fixture();
  const move = new MoveSpaceEntryUseCase({ files, relinkPages: relinker() });
  assert.deepEqual(await move.execute({ kind: 'pages', id: 'home' }), { id: 'home', space: '' });
  assert.equal(files.files.get('design.json'), json(DESIGN));
  const empty = new MoveSpaceEntryUseCase({ files: new MemoryDesignFiles(), relinkPages: relinker() });
  await refusedLater(() => empty.execute({ kind: 'wireframes', id: 'x' }), 'move-kind', 'Only a page or a component moves into another space', { kind: 'wireframes' });
  await refusedLater(() => move.execute({ kind: 'pages', id: 'x', to: 'spec' }), 'space-name-reserved', '"spec" is a folder of the design, not a space name', { space: 'spec', reserved: 'spec' });
  await refusedLater(() => empty.execute({ kind: 'pages', id: 'x', to: 'spec' }), ...MISSING_DESIGN);
  await refusedLater(() => empty.execute({ kind: 'pages', id: 'x' }), ...MISSING_DESIGN);
});

test('a move to an unknown space, of a missing entry, onto a page of the same id or a taken folder is refused', async () => {
  const files = fixture({
    'design.json': json({ ...DESIGN, pages: [...DESIGN.pages, { id: 'home', space: 'client' }, { id: 'about' }] }),
    'ui/client/web/pages/about/index.html': '',
  });
  const move = new MoveSpaceEntryUseCase({ files, relinkPages: relinker() });
  await refusedLater(() => move.execute({ kind: 'pages', id: 'home', to: 'nope' }), 'space-unknown', 'No space nope', { space: 'nope' });
  await refusedLater(() => move.execute({ kind: 'pages', id: 'ghost', to: 'client' }), 'move-missing', 'No page ghost in the shared space', { kind: 'pages', id: 'ghost', from: '' });
  await refusedLater(() => move.execute({ kind: 'components', id: 'card', from: 'client/web', to: 'client' }), 'move-missing', 'No component card in client/web', { kind: 'components', id: 'card', from: 'client/web' });
  await refusedLater(() => move.execute({ kind: 'pages', id: 'home', to: 'client' }), 'move-exists', 'The space client already has a page home', { id: 'home', space: 'client' });
  await refusedLater(() => move.execute({ kind: 'pages', id: 'about', to: 'client/web' }), 'move-taken', 'content/ui/client/web/pages/about already exists', { target: 'client/web', kind: 'pages', id: 'about' });
  assert.equal(files.files.get('ui/pages/home/index.html'), '<p>home</p>');
});

test('moving a page or a component whose folder is missing fails on the move: design.json, comments and the registries untouched, nothing written', async () => {
  const listed = json({ ...DESIGN, pages: [...DESIGN.pages, { id: 'about' }], components: [...DESIGN.components, { id: 'chip' }] });
  const files = fixture({ 'design.json': listed });
  const before = Object.fromEntries(files.files);
  const relinkPages = relinker();
  const move = new MoveSpaceEntryUseCase({ files, relinkPages });
  await assert.rejects(() => move.execute({ kind: 'pages', id: 'about', to: 'client' }), { name: 'Error', message: "ENOENT: no such file or directory, rename 'ui/pages/about' -> 'ui/client/pages/about'" });
  await assert.rejects(() => move.execute({ kind: 'components', id: 'chip', to: 'client' }), { name: 'Error', message: "ENOENT: no such file or directory, rename 'ui/components/chip' -> 'ui/client/components/chip'" });
  assert.equal(files.files.get('design.json'), listed);
  assert.equal(files.files.get('comments.json'), JSON.stringify(COMMENTS));
  assert.equal(files.files.get('ui/components/index.js'), SHARED_SCRIPTS);
  assert.equal(files.files.get('ui/components/components.css'), SHARED_STYLES);
  assert.equal(await files.kind('ui/client/components/index.js'), null);
  assert.equal(await files.kind('ui/client/components/components.css'), null);
  assert.deepEqual(Object.fromEntries(files.files), before);
  assert.deepEqual(relinkPages.calls, []);
  assert.deepEqual(files.writes, []);
});

test('the real relink use case of the documents follows a renamed space and a moved page (the contract of `plan` then `execute`)', async () => {
  const guide = (page: string) => `[Login](x "dezaign:page/${page}") and [Home](y "dezaign:page/home")`;
  const renamed = fixture({ 'documents/guide.md': guide('client/web/login') });
  await new RenameSpaceUseCase({ files: renamed, relinkPages: new RelinkPagesUseCase({ files: renamed }) }).execute({ id: 'client/web', to: 'shop/web' });
  assert.equal(renamed.files.get('documents/guide.md'), '[Login](../ui/shop/web/pages/login/index.html "dezaign:page/shop/web/login") and [Home](../ui/pages/home/index.html "dezaign:page/home")');
  const moved = fixture({ 'documents/guide.md': guide('client/web/login') });
  await new MoveSpaceEntryUseCase({ files: moved, relinkPages: new RelinkPagesUseCase({ files: moved }) }).execute({ kind: 'pages', id: 'login', from: 'client/web', to: 'client' });
  assert.equal(moved.files.get('documents/guide.md'), '[Login](../ui/client/pages/login/index.html "dezaign:page/client/login") and [Home](../ui/pages/home/index.html "dezaign:page/home")');
});

test('a move of a component reads the four registry files first: one that is not UTF-8 leaves everything as it was', async () => {
  const latin1 = new Uint8Array(Buffer.from('/* é */\n', 'latin1'));
  for (const path of ['ui/components/index.js', 'ui/components/components.css', 'ui/client/components/index.js', 'ui/client/components/components.css']) {
    const files = fixture({ [path]: latin1 });
    const before = [[...files.files], [...files.folders]];
    await refusedLater(() => new MoveSpaceEntryUseCase({ files, relinkPages: relinker() }).execute({ kind: 'components', id: 'button', to: 'client' }), 'file-not-utf8', `${path} is not UTF-8 text: save it as UTF-8 first`, { path });
    assert.deepEqual(files.writes, [], path);
    assert.deepEqual([[...files.files], [...files.folders]], before, path);
  }
});

test('a registry of the old space that does not name the component is not written again', async () => {
  const files = fixture({ 'ui/components/index.js': '', 'ui/components/components.css': '' });
  await new MoveSpaceEntryUseCase({ files, relinkPages: relinker() }).execute({ kind: 'components', id: 'button', to: 'client' });
  assert.deepEqual(files.writes.filter((path) => path.startsWith('ui/components/')), []);
});

test('in a JSON space every .json file counts, as in 0.1.x; a folder named keys.ts does not make a space typed', async () => {
  const files = fixture({ 'ui/client/i18n/a.b.json': '{}', 'ui/client/i18n/notes.md': '', 'ui/client/web/i18n/keys.ts/x.md': '' });
  const spaces = await new DescribeSpacesUseCase({ files }).execute();
  assert.deepEqual(spaces.map((space) => space.files.i18n), [['en', 'fr'], ['a.b'], ['en', 'fr']]);
});

// -- the registry in TypeScript (index.ts, read when there is no index.js)

const TYPED_SCRIPTS = "import './button/button.js';\n";
const typedRegistry = (extra = {}) => new MemoryDesignFiles({
  'design.json': json({ languages: ['en'], spaces: [{ id: 'client', title: 'Client' }, { id: 'other', title: 'Other' }], pages: [], components: [{ id: 'button' }] }),
  'ui/components/index.ts': TYPED_SCRIPTS,
  'ui/components/components.css': SHARED_STYLES,
  'ui/components/button/button.ts': '',
  ...extra,
});
const moveButton = (files: MemoryDesignFiles, from?: string, to?: string) => new MoveSpaceEntryUseCase({ files, relinkPages: relinker() }).execute({ kind: 'components', id: 'button', from, to });
const START = (space: string) => `// Registers every component of this space (${space}). A new component adds its import here and its stylesheet in components.css.\n`;

test('describing: a space with an index.ts only has components', async () => {
  const spaces = await new DescribeSpacesUseCase({ files: typedRegistry({ 'ui/other/components/index.js': '' }) }).execute();
  assert.deepEqual(spaces.map((space) => [space.id, space.files.components]), [['', true], ['client', false], ['other', true]]);
});

test('a component leaves and joins an index.ts, which keeps its name; a space with neither gets an index.ts when the shared one is', async () => {
  const files = typedRegistry();
  await moveButton(files, '', 'client');
  assert.equal(files.files.get('ui/components/index.ts'), '');
  assert.equal(files.files.has('ui/components/index.js'), false);
  assert.equal(files.files.get('ui/client/components/index.ts'), `${START('client')}${TYPED_SCRIPTS}`);
  assert.equal(files.files.has('ui/client/components/index.js'), false);
  await moveButton(files, 'client', '');
  // the line comes back into the emptied file as into any file without a final line
  assert.equal(files.files.get('ui/components/index.ts'), `\n${TYPED_SCRIPTS}`);
  assert.equal(files.files.has('ui/components/index.js'), false);
});

test('a space with neither gets an index.js when the shared space has one, or none; its own index.ts is kept', async () => {
  // index.js beside index.ts in the shared space: it is the registry, so a new one is index.js
  const both = typedRegistry({ 'ui/components/index.js': TYPED_SCRIPTS });
  await moveButton(both, '', 'client');
  assert.deepEqual([both.files.get('ui/client/components/index.js'), both.files.has('ui/client/components/index.ts')], [`${START('client')}${TYPED_SCRIPTS}`, false]);
  // a shared space with no registry
  const none = new MemoryDesignFiles({ 'design.json': json({ languages: ['en'], spaces: [{ id: 'client', title: 'Client' }, { id: 'other', title: 'Other' }], pages: [], components: [{ id: 'button', space: 'client' }] }), 'ui/client/components/button/button.ts': '' });
  await moveButton(none, 'client', 'other');
  assert.deepEqual([none.files.get('ui/other/components/index.js'), none.files.has('ui/other/components/index.ts')], [`${START('other')}${TYPED_SCRIPTS}`, false]);
  // a space that has its index.ts keeps it, whatever the shared one is
  const own = typedRegistry({ 'ui/components/index.js': TYPED_SCRIPTS, 'ui/client/components/index.ts': '' });
  await moveButton(own, '', 'client');
  assert.deepEqual([own.files.get('ui/client/components/index.ts'), own.files.has('ui/client/components/index.js')], [`\n${TYPED_SCRIPTS}`, false]);
});

test("a space with no registry takes the name of the shared space's, not of the space it comes from or is in", async () => {
  const files = typedRegistry({
    'design.json': json({ languages: ['en'], spaces: [{ id: 'client', title: 'Client' }, { id: 'client/web', title: 'Web' }], pages: [], components: [{ id: 'button', space: 'client' }] }),
    'ui/client/components/index.js': TYPED_SCRIPTS,
    'ui/client/components/button/button.ts': '',
  });
  await moveButton(files, 'client', 'client/web');
  assert.equal(files.files.get('ui/client/web/components/index.ts'), `${START('client/web')}${TYPED_SCRIPTS}`);
  assert.equal(files.files.has('ui/client/web/components/index.js'), false);
  assert.equal(files.files.get('ui/client/components/index.js'), '');
  assert.equal(files.files.get('ui/components/index.ts'), TYPED_SCRIPTS);
});

test('a shared index.ts that is not UTF-8 does not stop a move that leaves it as it is', async () => {
  const bytes = Buffer.from('// \u00e9\n', 'latin1');
  const files = typedRegistry({
    'design.json': json({ languages: ['en'], spaces: [{ id: 'client', title: 'Client' }, { id: 'other', title: 'Other' }], pages: [], components: [{ id: 'button', space: 'client' }] }),
    'ui/components/index.ts': bytes,
    'ui/client/components/button/button.ts': '',
  });
  await moveButton(files, 'client', 'other');
  assert.equal(files.files.get('ui/other/components/index.ts'), `${START('other')}${TYPED_SCRIPTS}`);
  assert.equal(files.files.get('ui/components/index.ts'), bytes);
});

test('with both, index.js is the registry and index.ts is left as it is', async () => {
  const files = typedRegistry({ 'ui/components/index.js': TYPED_SCRIPTS });
  await moveButton(files, '', 'other');
  assert.deepEqual([files.files.get('ui/components/index.js'), files.files.get('ui/components/index.ts')], ['', TYPED_SCRIPTS]);
  // emptied, index.js is still the registry
  await moveButton(files, 'other', '');
  assert.deepEqual([files.files.get('ui/components/index.js'), files.files.get('ui/components/index.ts')], [`\n${TYPED_SCRIPTS}`, TYPED_SCRIPTS]);
});

test('an index.ts that is not UTF-8 refuses the move before anything changes', async () => {
  const files = typedRegistry({ 'ui/components/index.ts': Buffer.from('// \u00e9\n', 'latin1') });
  const before = [...files.files.keys()];
  await refusedLater(() => moveButton(files, '', 'client'), 'file-not-utf8', 'ui/components/index.ts is not UTF-8 text: save it as UTF-8 first', { path: 'ui/components/index.ts' });
  assert.deepEqual([[...files.files.keys()], files.writes], [before, []]);
});
