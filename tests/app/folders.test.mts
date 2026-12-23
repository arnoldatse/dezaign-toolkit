// The use cases of the folders of every part, on the in-memory design (behavior of the folders store of 0.1.x); the moves of the
// wireframes, the diagrams and the documents go through their own use cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CreateFolderUseCase, DeleteFolderUseCase, ListFoldersUseCase, MoveItemUseCase, RenameFolderUseCase } from '../../dist/toolkit/tools/app/folders/use-cases.mjs';
import { FixEmbedPathsUseCase, MoveDocumentUseCase, RelinkEmbedsUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { MoveWireframeUseCase } from '../../dist/toolkit/tools/app/wireframes/use-cases.mjs';
import { MoveDiagramUseCase } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

const clock = new FixedClock();
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const contents = (files: MemoryDesignFiles) => Object.fromEntries(files.files);
const pathsOf = (files: MemoryDesignFiles) => [...files.files.keys()].sort();
const DESIGN = {
  pages: [{ id: 'home', folder: 'main' }, { id: 'about' }, { id: 'web-home', space: 'web', folder: 'shop/deep' }],
  components: [{ id: 'card' }],
  folders: { pages: ['empty'], components: [] },
  spaces: [{ id: 'web', folders: { pages: ['kept'] } }],
};
const AREA_LIST = 'wireframes, diagrams, documents, architecture-docs, pages, components';
const NAME = (path: string) => `A folder is kebab-case names, separated by / (client-front-end, mobile/onboarding): ${path}`;

/** The use cases of the folders on one design, with the real moves of the canvases and the documents. */
function setup(files: MemoryDesignFiles) {
  const toolkit = new MemoryToolkitFiles({ 'shapes/rect.svg': '<svg viewBox="0 0 1 1"></svg>' });
  const relinkEmbeds = new RelinkEmbedsUseCase({ files });
  const fixEmbedPaths = new FixEmbedPathsUseCase({ files });
  const moves = {
    moveWireframe: new MoveWireframeUseCase({ files, clock, relinkEmbeds }),
    moveDiagram: new MoveDiagramUseCase({ files, toolkit, clock, relinkEmbeds }),
    moveDocument: new MoveDocumentUseCase({ files, fixEmbedPaths }),
  };
  return {
    files,
    list: new ListFoldersUseCase({ files }),
    create: new CreateFolderUseCase({ files }),
    rename: new RenameFolderUseCase({ files, ...moves, fixEmbedPaths, relinkEmbeds }),
    del: new DeleteFolderUseCase({ files }),
    move: new MoveItemUseCase({ files, ...moves }),
  };
}
const withDesign = (extra: Record<string, string> = {}, design: object = DESIGN) => setup(new MemoryDesignFiles({ 'design.json': JSON.stringify(design), ...extra }));
const designOf = (files: MemoryDesignFiles): DesignConfig => JSON.parse(files.files.get('design.json') as string);

test('the folders of pages and components: those kept in design.json and those of the entries, with their parents, per space', async () => {
  const { list } = withDesign();
  assert.deepEqual(await list.execute({ area: 'pages' }), ['empty', 'main']);
  assert.deepEqual(await list.execute({ area: 'pages', space: 'web' }), ['kept', 'shop', 'shop/deep']);
  assert.deepEqual(await list.execute({ area: 'components' }), []);
  await refusedLater(() => list.execute({ area: 'pages', space: 'nope' }), 'space-unknown', 'No space nope', { space: 'nope' });
  await refusedLater(() => list.execute({ area: 'nope' }), 'folder-area', `Not a part with folders: nope (${AREA_LIST})`, { name: 'nope' });
  await refusedLater(() => setup(new MemoryDesignFiles()).list.execute({ area: 'pages' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
});

test('the folders of a part on disk: every kebab-case folder at any depth, in alphabetical order; none when the part has no folder', async () => {
  // inserted out of order at both depths (the fake lists in insertion order): the list is sorted at each depth
  const { list } = setup(new MemoryDesignFiles({ 'ui/wireframes/mobile/zed/.gitkeep': '', 'ui/wireframes/mobile/onboarding/a.json': '{}', 'ui/wireframes/Bad/x.json': '{}', 'ui/wireframes/b-c/.gitkeep': '', 'ui/wireframes/top.json': '{}' }));
  assert.deepEqual(await list.execute({ area: 'wireframes' }), ['b-c', 'mobile', 'mobile/onboarding', 'mobile/zed']);
  assert.deepEqual(await list.execute({ area: 'documents' }), []);
});

test('creating a folder of pages or components keeps it in design.json, sorted, the empty lists removed', async () => {
  const { files, create } = withDesign();
  assert.deepEqual(await create.execute({ area: 'pages', path: ' /new/ ' }), { folder: 'new' });
  assert.equal(files.files.get('design.json'), json({ ...DESIGN, folders: { pages: ['empty', 'new'] } }));
  assert.deepEqual(await create.execute({ area: 'components', path: 'ui-kit', space: 'web' }), { folder: 'ui-kit' });
  assert.deepEqual(designOf(files).spaces, [{ id: 'web', folders: { pages: ['kept'], components: ['ui-kit'] } }]);
  await refusedLater(() => create.execute({ area: 'pages', path: 'main' }), 'folder-exists', 'The folder main already exists', { folder: 'main' });
  await refusedLater(() => create.execute({ area: 'pages', path: 'Bad' }), 'folder-name', NAME('Bad'), { path: 'Bad' });
  await refusedLater(() => create.execute({ area: 'pages', path: '' }), 'folder-name', NAME(''), { path: '' });
});

test('creating a folder of a part on disk makes it with a .gitkeep', async () => {
  const { files, create } = setup(new MemoryDesignFiles());
  assert.deepEqual(await create.execute({ area: 'documents', path: 'notes/old' }), { folder: 'notes/old' });
  assert.deepEqual(contents(files), { 'documents/notes/old/.gitkeep': '' });
  await refusedLater(() => create.execute({ area: 'documents', path: 'notes' }), 'folder-exists', 'The folder notes already exists', { folder: 'notes' });
});

test('a rename to the same name does nothing; into itself, from a missing folder or onto a taken one is refused, in that order', async () => {
  const { files, rename } = withDesign();
  assert.deepEqual(await rename.execute({ area: 'pages', path: 'nope', to: 'nope/' }), { folder: 'nope' });
  await refusedLater(() => rename.execute({ area: 'pages', path: 'nope', to: 'nope/in' }), 'folder-into-itself', 'A folder cannot go into itself: nope → nope/in', { from: 'nope', to: 'nope/in' });
  await refusedLater(() => rename.execute({ area: 'pages', path: 'nope', to: 'main' }), 'folder-missing', 'No folder nope', { folder: 'nope' });
  await refusedLater(() => rename.execute({ area: 'pages', path: 'main', to: 'empty' }), 'folder-exists', 'The folder empty already exists', { folder: 'empty' });
  await refusedLater(() => rename.execute({ area: 'pages', path: 'main', to: 'X' }), 'folder-name', NAME('X'), { path: 'X' });
  assert.equal(files.files.get('design.json'), JSON.stringify(DESIGN));
});

test('a part given as an array of one name is refused: the folder of wireframes is not renamed as plain files', async () => {
  const before = { 'ui/wireframes/mobile/a.json': '{"id":"mobile/a"}', 'ui/wireframes/mobile/a.svg': '' };
  const { files, rename } = setup(new MemoryDesignFiles(before));
  // @ts-expect-error: the part is given as an array
  await refusedLater(() => rename.execute({ area: ['wireframes'], path: 'mobile', to: 'phone' }), 'folder-area', `Not a part with folders: wireframes (${AREA_LIST})`, { name: ['wireframes'] });
  assert.deepEqual(contents(files), before);
});

test('renaming a folder of pages moves the pages inside it and the kept folders, in their space only', async () => {
  const design = { ...DESIGN, pages: [...DESIGN.pages, { id: 'deep', folder: 'main/sub' }, { id: 'other', folder: 'mainly' }], folders: { pages: ['main/kept', 'empty'] } };
  const { files, rename } = withDesign({}, design);
  assert.deepEqual(await rename.execute({ area: 'pages', path: 'main', to: 'site/main' }), { folder: 'site/main' });
  assert.equal(files.files.get('design.json'), json({
    ...design,
    pages: [{ id: 'home', folder: 'site/main' }, { id: 'about' }, { id: 'web-home', space: 'web', folder: 'shop/deep' }, { id: 'deep', folder: 'site/main/sub' }, { id: 'other', folder: 'mainly' }],
    folders: { pages: ['empty', 'site/main/kept'] },
  }));
  assert.deepEqual(await rename.execute({ area: 'pages', path: 'shop', to: 'store', space: 'web' }), { folder: 'store' });
  assert.deepEqual(designOf(files).pages[2], { id: 'web-home', space: 'web', folder: 'store/deep' });
  await refusedLater(() => rename.execute({ area: 'components', path: 'a', to: 'b' }), 'folder-missing', 'No folder a', { folder: 'a' });
});

test('a rename of documents or wireframes leaves out a link that is broken or leads to a folder; the files follow', async () => {
  const wireframe = (id: string) => json({ id, title: 'T', page: null, width: 240, height: 240, note: '', elements: [], updated: '2031-03-04' });
  // in two folders, a broken link and a link to a folder of each kind
  const links = (name: string) => ['ui/wireframes/mobile', 'documents/phone'].flatMap((folder) => [`${folder}/${name}.json`, `${folder}/${name}.md`]);
  const { files, rename } = setup(new LinkedDesignFiles({ 'ui/wireframes/mobile/a.json': wireframe('mobile/a'), 'documents/notes/a.md': 'a\n' }, links('broken'), links('folder')));
  assert.deepEqual(await rename.execute({ area: 'wireframes', path: 'mobile', to: 'phone' }), { folder: 'phone' });
  assert.deepEqual(await rename.execute({ area: 'documents', path: 'notes', to: 'phone' }), { folder: 'phone' });
  assert.deepEqual(pathsOf(files), ['documents/phone/a.md', 'ui/wireframes/phone/a.json', 'ui/wireframes/phone/a.svg']);
});

test('renaming a folder of pages or components when design.json (or the space) has no "folders" key: the entries move, no "folders" key is added', async () => {
  // no "folders" key at the root nor in the space: the point of the test
  const { files, rename } = withDesign({}, { pages: [{ id: 'p', space: 'web', folder: 'old' }], spaces: [{ id: 'web' }] });
  assert.deepEqual(await rename.execute({ area: 'pages', path: 'old', to: 'new', space: 'web' }), { folder: 'new' });
  assert.equal(files.files.get('design.json'), '{\n  "pages": [\n    {\n      "id": "p",\n      "space": "web",\n      "folder": "new"\n    }\n  ],\n  "spaces": [\n    {\n      "id": "web"\n    }\n  ]\n}\n');
  const root = withDesign({}, { components: [{ id: 'c', folder: 'old' }] });
  assert.deepEqual(await root.rename.execute({ area: 'components', path: 'old', to: 'new' }), { folder: 'new' });
  assert.equal(root.files.files.get('design.json'), '{\n  "components": [\n    {\n      "id": "c",\n      "folder": "new"\n    }\n  ]\n}\n');
});

test('renaming a folder of wireframes moves each one through its use case; its empty folders follow with their .gitkeep', async () => {
  const wireframe = (id: string) => json({ id, title: 'T', page: null, width: 240, height: 240, note: '', elements: [], updated: '2031-03-04' });
  const { files, rename } = setup(new MemoryDesignFiles({
    'ui/wireframes/mobile/a.json': wireframe('mobile/a'),
    'ui/wireframes/mobile/a.svg': '',
    'ui/wireframes/mobile/onboarding/b.json': wireframe('mobile/onboarding/b'),
    'ui/wireframes/mobile/empty/.gitkeep': '',
    'ui/wireframes/keep.json': wireframe('keep'),
    'documents/d.md': '![Wireframe: A](../ui/wireframes/mobile/a.svg "dezaign:wireframe/mobile/a")\n',
  }));
  assert.deepEqual(await rename.execute({ area: 'wireframes', path: 'mobile', to: 'phone' }), { folder: 'phone' });
  assert.deepEqual(pathsOf(files), ['documents/d.md', 'ui/wireframes/keep.json', 'ui/wireframes/phone/a.json', 'ui/wireframes/phone/a.svg', 'ui/wireframes/phone/empty/.gitkeep', 'ui/wireframes/phone/onboarding/b.json', 'ui/wireframes/phone/onboarding/b.svg']);
  assert.equal(files.files.get('ui/wireframes/phone/onboarding/b.json'), wireframe('phone/onboarding/b'));
  assert.equal(files.files.get('documents/d.md'), '![Wireframe: A](../ui/wireframes/phone/a.svg "dezaign:wireframe/phone/a")\n');
});

test('renaming a nested folder of diagrams leaves a .gitkeep in the folder it empties', async () => {
  const diagram = json({ id: 'back/pay/p', title: 'P', note: '', width: 320, height: 240, nodes: [], links: [], updated: '2031-03-04' });
  const { files, rename } = setup(new MemoryDesignFiles({ 'architecture/diagrams/back/pay/p.json': diagram }));
  assert.deepEqual(await rename.execute({ area: 'diagrams', path: 'back/pay', to: 'pay' }), { folder: 'pay' });
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/back/.gitkeep', 'architecture/diagrams/pay/p.json', 'architecture/diagrams/pay/p.svg']);
});

test('renaming a folder of documents moves it whole; the links of its documents start from their new folder', async () => {
  const embed = (path: string) => `![Wireframe: Home](${path} "dezaign:wireframe/home")\n`;
  const { files, rename } = setup(new MemoryDesignFiles({ 'documents/notes/a.md': embed('../../ui/wireframes/home.svg'), 'documents/notes/sub/b.txt': 'b', 'documents/notes/old/.gitkeep': '' }));
  assert.deepEqual(await rename.execute({ area: 'documents', path: 'notes', to: 'archive/notes' }), { folder: 'archive/notes' });
  assert.deepEqual(contents(files), { 'documents/archive/notes/a.md': embed('../../../ui/wireframes/home.svg'), 'documents/archive/notes/sub/b.txt': 'b', 'documents/archive/notes/old/.gitkeep': '' });
  await refusedLater(() => rename.execute({ area: 'architecture-docs', path: 'x', to: 'y' }), 'folder-missing', 'No folder x', { folder: 'x' });
});

test('renaming a nested folder of architecture documents leaves a .gitkeep in the folder it empties', async () => {
  const { files, rename } = setup(new MemoryDesignFiles({ 'architecture/docs/a/b/c.md': '# C\n' }));
  assert.deepEqual(await rename.execute({ area: 'architecture-docs', path: 'a/b', to: 'b' }), { folder: 'b' });
  assert.deepEqual(contents(files), { 'architecture/docs/b/c.md': '# C\n', 'architecture/docs/a/.gitkeep': '' });
});

test('deleting a folder of pages: only when no page is in it (or below); the kept folders below go too', async () => {
  const design = { ...DESIGN, folders: { pages: ['empty', 'empty/sub', 'other'] } };
  const { files, del } = withDesign({}, design);
  await refusedLater(() => del.execute({ area: 'pages', path: 'main' }), 'folder-in-use', 'The folder main is not empty: home', { folder: 'main', items: ['home'] });
  assert.deepEqual(await del.execute({ area: 'pages', path: 'empty' }), { folder: 'empty' });
  assert.deepEqual(designOf(files).folders, { pages: ['other'] });
  assert.deepEqual(await del.execute({ area: 'pages', path: 'other' }), { folder: 'other' });
  assert.equal(files.files.get('design.json'), json({ pages: DESIGN.pages, components: DESIGN.components, spaces: DESIGN.spaces }));
  assert.deepEqual(await del.execute({ area: 'components', path: 'never' }), { folder: 'never' });
  await refusedLater(() => del.execute({ area: 'pages', path: 'shop', space: 'web' }), 'folder-in-use', 'The folder shop is not empty: web-home', { folder: 'shop', items: ['web-home'] });
  await refusedLater(() => del.execute({ area: 'pages', path: 'a b' }), 'folder-name', NAME('a b'), { path: 'a b' });
});

test('deleting a folder of a part on disk: only an empty one (a .gitkeep does not count); the folder above keeps a .gitkeep', async () => {
  const { files, del } = setup(new MemoryDesignFiles({ 'documents/a/b/.gitkeep': '', 'documents/a/b/c/.gitkeep': '', 'documents/full/x.md': '', 'documents/full/y/z.md': '', 'documents/top/.gitkeep': '', 'documents/file': '' }));
  await refusedLater(() => del.execute({ area: 'documents', path: 'full' }), 'folder-not-empty', 'The folder full is not empty (2 file(s)): move or delete what it holds first', { folder: 'full', count: 2 });
  await refusedLater(() => del.execute({ area: 'documents', path: 'none' }), 'folder-missing', 'No folder none', { folder: 'none' });
  await refusedLater(() => del.execute({ area: 'documents', path: 'file' }), 'folder-not-a-folder', 'Not a folder: documents/file', { path: 'documents/file' });
  assert.deepEqual(await del.execute({ area: 'documents', path: 'a/b' }), { folder: 'a/b' });
  assert.deepEqual(await del.execute({ area: 'documents', path: 'top' }), { folder: 'top' });
  assert.deepEqual(contents(files), { 'documents/a/.gitkeep': '', 'documents/full/x.md': '', 'documents/full/y/z.md': '', 'documents/file': '' });
});

test('deleting the only folder of a part on disk leaves the part\'s folder empty: no .gitkeep there', async () => {
  const { files, del } = setup(new MemoryDesignFiles({ 'architecture/diagrams/only/.gitkeep': '' }));
  assert.deepEqual(await del.execute({ area: 'diagrams', path: 'only' }), { folder: 'only' });
  assert.deepEqual(contents(files), {});
  assert.equal(await files.kind('architecture/diagrams'), 'folder');
});

test('moving a page or a component into a folder: its "folder" changes and the folder is kept; the root removes it', async () => {
  const { files, move } = withDesign();
  assert.deepEqual(await move.execute({ area: 'pages', id: 'about', to: 'misc' }), { id: 'about' });
  assert.deepEqual(await move.execute({ area: 'pages', id: 'home', to: '' }), { id: 'home' });
  assert.deepEqual(await move.execute({ area: 'components', id: 'card', to: 'empty' }), { id: 'card' });
  assert.deepEqual(await move.execute({ area: 'pages', id: 'about', to: 'empty' }), { id: 'about' });
  assert.equal(files.files.get('design.json'), json({ ...DESIGN, pages: [{ id: 'home' }, { id: 'about', folder: 'empty' }, DESIGN.pages[2]], components: [{ id: 'card', folder: 'empty' }], folders: { pages: ['empty', 'misc'], components: ['empty'] } }));
  assert.deepEqual(await move.execute({ area: 'pages', id: 'web-home', to: 'kept', space: 'web' }), { id: 'web-home' });
  assert.deepEqual(designOf(files).spaces, DESIGN.spaces);
  await refusedLater(() => move.execute({ area: 'pages', id: 'web-home', to: 'x' }), 'folder-item-missing', 'No page web-home in design.json', { kind: 'page', id: 'web-home' });
  await refusedLater(() => move.execute({ area: 'documents', id: 'documents/nope.md', to: 'x' }), 'file-missing', 'No such file: documents/nope.md', { path: 'documents/nope.md', to: 'documents/x/nope.md' });
  await refusedLater(() => move.execute({ area: 'components', id: 'nope', to: 'x' }), 'folder-item-missing', 'No component nope in design.json', { kind: 'component', id: 'nope' });
  await refusedLater(() => move.execute({ area: 'pages', id: 'home', to: 'X' }), 'folder-name', NAME('X'), { path: 'X' });
});

test('moving a wireframe or a diagram into a folder gives its new id; the same place does nothing', async () => {
  const wireframe = json({ id: 'home', title: 'T', page: null, width: 240, height: 240, note: '', elements: [], updated: '2031-03-04' });
  const diagram = json({ id: 'b/p', title: 'P', note: '', width: 320, height: 240, nodes: [], links: [], updated: '2031-03-04' });
  const { files, move } = setup(new MemoryDesignFiles({ 'ui/wireframes/home.json': wireframe, 'architecture/diagrams/b/p.json': diagram }));
  assert.deepEqual(await move.execute({ area: 'wireframes', id: 'home', to: '' }), { id: 'home' });
  assert.deepEqual(await move.execute({ area: 'wireframes', id: 'home', to: 'mobile' }), { id: 'mobile/home' });
  assert.deepEqual(await move.execute({ area: 'diagrams', id: 'b/p', to: '/' }), { id: 'p' });
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/b/.gitkeep', 'architecture/diagrams/p.json', 'architecture/diagrams/p.svg', 'ui/wireframes/mobile/home.json', 'ui/wireframes/mobile/home.svg']);
});

test('moving a document into a folder gives its new path; the same place does nothing', async () => {
  const { files, move } = setup(new MemoryDesignFiles({ 'documents/a.md': 'a\n', 'architecture/docs/x/b.md': 'b\n' }));
  assert.deepEqual(await move.execute({ area: 'documents', id: 'documents/a.md', to: '' }), { id: 'documents/a.md' });
  assert.deepEqual(await move.execute({ area: 'documents', id: 'documents/a.md', to: 'notes' }), { id: 'documents/notes/a.md' });
  assert.deepEqual(await move.execute({ area: 'architecture-docs', id: 'architecture/docs/x/b.md', to: '' }), { id: 'architecture/docs/b.md' });
  assert.deepEqual(contents(files), { 'documents/notes/a.md': 'a\n', 'architecture/docs/b.md': 'b\n', 'architecture/docs/x/.gitkeep': '' });
});

test('a rename of wireframes or diagrams that hold a name with a backslash is refused before anything moves: the folder is removed afterwards', async () => {
  const CASES = { wireframes: 'ui/wireframes', diagrams: 'architecture/diagrams' };
  for (const [area, base] of Object.entries(CASES)) {
    for (const name of ['b\\c.json', 'sub/note\\x.txt']) {
      const content = { [`${base}/mobile/a.json`]: '{}', [`${base}/mobile/a.svg`]: '<svg/>', [`${base}/mobile/sub/.gitkeep`]: '', [`${base}/mobile/${name}`]: 'kept' };
      const { files, rename } = setup(new MemoryDesignFiles(content));
      const path = `${base}/mobile/${name}`;
      await refusedLater(() => rename.execute({ area, path: 'mobile', to: 'phone' }), 'folder-unreadable-name', `${path}: a name with a backslash cannot be moved: rename it first`, { path });
      assert.deepEqual([Object.fromEntries(files.files), files.writes], [content, []]);
    }
  }
});

test('a rename of a folder that holds a path too long for the ports is refused the same way, and says so (DT-39)', async () => {
  const path = `ui/wireframes/mobile/${'a'.repeat(4096)}`;
  const content = { 'ui/wireframes/mobile/a.json': '{}', [path]: 'kept' };
  const { files, rename } = setup(new MemoryDesignFiles(content));
  await refusedLater(() => rename.execute({ area: 'wireframes', path: 'mobile', to: 'phone' }), 'folder-unreadable-name', `${path}: a path of more than 4096 characters cannot be moved: rename it first`, { path });
  assert.deepEqual([Object.fromEntries(files.files), files.writes], [content, []]);
});
