// A file that is not UTF-8 is never damaged (DT-72, CR-72): every use case that writes a text back, or copies it, refuses it before
// its first write, folder or move. Each refusal is tried on a case that succeeds with the same file in UTF-8 (CR-56: one fault).
// The relink use cases are the real ones (CR-14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AddCommentUseCase, DeleteCommentUseCase, DeleteOldDoneCommentsUseCase, EditCommentUseCase, ListCommentsUseCase, MoveCommentAnchorUseCase, PreviewOldDoneCommentsUseCase, ReviewCommentsUseCase, SetCommentStatusUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { ListDiagramsUseCase, MoveDiagramUseCase, ReadDiagramUseCase, RedrawDiagramsUseCase, SaveDiagramUseCase } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import { FixEmbedPathsUseCase, ListDocumentsUseCase, MoveDocumentUseCase, ReadDocumentUseCase, RelinkEmbedsUseCase, RelinkPagesUseCase, WriteDocumentUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { CreateFolderUseCase, DeleteFolderUseCase, ListFoldersUseCase, MoveItemUseCase, RenameFolderUseCase } from '../../dist/toolkit/tools/app/folders/use-cases.mjs';
import { AdoptUseCase, InitUseCase, InstallSkillsUseCase } from '../../dist/toolkit/tools/app/setup/use-cases.mjs';
import { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, DescribeSpacesUseCase, MoveSpaceEntryUseCase, RenameSpaceUseCase, UpdateSpaceUseCase } from '../../dist/toolkit/tools/app/spaces/use-cases.mjs';
import { ReadTextUseCase, SetTextUseCase } from '../../dist/toolkit/tools/app/texts/use-cases.mjs';
import { CreateThemeUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../../dist/toolkit/tools/app/themes/use-cases.mjs';
import { ListWireframesUseCase, MoveWireframeUseCase, ReadWireframeUseCase, RedrawWireframesUseCase, SaveWireframeUseCase } from '../../dist/toolkit/tools/app/wireframes/use-cases.mjs';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mts';
import { MemoryFileTimes } from './helpers/memory-file-times.mts';
import { packageFiles, world } from './helpers/setup-world.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';
import type { MemoryProjectFiles } from './helpers/memory-project-files.mts';
import type { CommentsFile } from '../../dist/toolkit/tools/core/comments.mjs';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

const clock = new FixedClock();
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
/** The text in Latin-1: its "é" is one byte that is not UTF-8. */
const latin1 = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));
const notUtf8 = (path: string): [string, string, { path: string }] => ['file-not-utf8', `${path} is not UTF-8 text: save it as UTF-8 first`, { path }];

// every file (bytes and texts as they are) and folder of a fake, in order
const snapshot = (files: MemoryDesignFiles | MemoryProjectFiles) => ({ files: [...files.files], folders: [...files.folders].sort() });

/** `action` on the design `fixture` with `path` in Latin-1 is refused, and nothing changes; in UTF-8 it succeeds. */
async function refusedUntouched(fixture: Record<string, string>, path: string, action: (files: MemoryDesignFiles) => unknown) {
  const good = new MemoryDesignFiles(fixture);
  await action(good);
  const bad = new MemoryDesignFiles({ ...fixture, [path]: latin1(fixture[path]!) }); // `!`: every test names a file of its fixture
  const before = snapshot(bad);
  await refusedLater(() => action(bad), ...notUtf8(path));
  assert.deepEqual(snapshot(bad), before);
  assert.deepEqual(bad.writes, []);
}

const toolkit = () => new MemoryToolkitFiles({ 'shapes/rect.svg': '<svg viewBox="0 0 160 80"><rect/></svg>' });

/** The use cases wired on a design, with the real relink use cases. */
function setup(files: MemoryDesignFiles) {
  const relinkEmbeds = new RelinkEmbedsUseCase({ files });
  const relinkPages = new RelinkPagesUseCase({ files });
  const fixEmbedPaths = new FixEmbedPathsUseCase({ files });
  const ports = { files, clock, toolkit: toolkit(), owner: 'Ana' };
  const moveWireframe = new MoveWireframeUseCase({ ...ports, relinkEmbeds });
  const moveDiagram = new MoveDiagramUseCase({ ...ports, relinkEmbeds });
  const moveDocument = new MoveDocumentUseCase({ files, fixEmbedPaths });
  const movers = { files, moveWireframe, moveDiagram, moveDocument, fixEmbedPaths, relinkEmbeds };
  const listWireframes = new ListWireframesUseCase(ports);
  const listDiagrams = new ListDiagramsUseCase(ports);
  return {
    moveWireframe,
    moveDiagram,
    moveDocument,
    saveWireframe: new SaveWireframeUseCase(ports),
    saveDiagram: new SaveDiagramUseCase(ports),
    redrawWireframes: new RedrawWireframesUseCase({ ...ports, listWireframes }),
    redrawDiagrams: new RedrawDiagramsUseCase({ ...ports, listDiagrams }),
    writeDocument: new WriteDocumentUseCase({ files }),
    createSpace: new CreateSpaceUseCase({ files }),
    updateSpace: new UpdateSpaceUseCase({ files }),
    renameSpace: new RenameSpaceUseCase({ files, relinkPages }),
    deleteSpace: new DeleteSpaceUseCase({ files }),
    createSpaceSpec: new CreateSpaceSpecUseCase({ files }),
    moveSpaceEntry: new MoveSpaceEntryUseCase({ files, relinkPages }),
    createFolder: new CreateFolderUseCase({ files }),
    renameFolder: new RenameFolderUseCase(movers),
    deleteFolder: new DeleteFolderUseCase({ files }),
    moveItem: new MoveItemUseCase(movers),
    createTheme: new CreateThemeUseCase({ files }),
    setApplicationTheme: new SetApplicationThemeUseCase({ files }),
    addComment: new AddCommentUseCase(ports),
    setCommentStatus: new SetCommentStatusUseCase(ports),
    moveCommentAnchor: new MoveCommentAnchorUseCase(ports),
    editComment: new EditCommentUseCase(ports),
    deleteComment: new DeleteCommentUseCase(ports),
    deleteOldDone: new DeleteOldDoneCommentsUseCase(ports),
    setText: new SetTextUseCase({ files }),
  };
}

// `as string` below: a file the use case wrote is a text in the fake, which also holds the bytes of the fixtures.
// A `!` on a text of a project: the test or the use case has just written the file, and a missing one fails the test.
type Wired = ReturnType<typeof setup>;
type Action = (use: Wired) => Promise<unknown>;

// -- design.json

const DESIGN = {
  name: 'Été',
  languages: ['en'],
  defaultLanguage: 'en',
  themes: [{ id: 'dark', title: 'Dark' }],
  spaces: [{ id: 'web', title: 'Web' }, { id: 'empty', title: 'Empty' }],
  pages: [{ id: 'home', folder: 'main' }],
  components: [],
  folders: { pages: ['spare'] },
};
const DESIGN_FIXTURE = {
  'design.json': json(DESIGN),
  'ui/web/.gitkeep': '',
  'ui/empty/.gitkeep': '',
  'ui/pages/home/index.html': '',
  'ui/tokens/tokens.css': ':root {\n  --a: 1px;\n}\n',
  'ui/tokens/themes/dark.css': ":root[data-theme='dark'] {\n  --a: 2px;\n}\n",
};

// the use cases that write design.json: six of spaces, four of folders, two of themes
const DESIGN_WRITERS = {
  'space creation': (use) => use.createSpace.execute({ id: 'shop', title: 'Shop' }),
  'space change': (use) => use.updateSpace.execute({ id: 'web', title: 'Site' }),
  'space rename': (use) => use.renameSpace.execute({ id: 'web', to: 'site' }),
  'space deletion': (use) => use.deleteSpace.execute({ id: 'empty' }),
  'space spec': (use) => use.createSpaceSpec.execute({ id: 'web' }),
  'move of a page into a space': (use) => use.moveSpaceEntry.execute({ kind: 'pages', id: 'home', to: 'web' }),
  'page folder creation': (use) => use.createFolder.execute({ area: 'pages', path: 'new' }),
  'page folder rename': (use) => use.renameFolder.execute({ area: 'pages', path: 'spare', to: 'other' }),
  'page folder deletion': (use) => use.deleteFolder.execute({ area: 'pages', path: 'spare' }),
  'move of a page into a folder': (use) => use.moveItem.execute({ area: 'pages', id: 'home', to: 'spare' }),
  'theme creation': (use) => use.createTheme.execute({ id: 'night' }),
  'application theme': (use) => use.setApplicationTheme.execute({ id: 'dark' }),
} satisfies Record<string, Action>;

for (const [name, action] of Object.entries(DESIGN_WRITERS)) {
  test(`${name}: a design.json that is not UTF-8 is refused before anything changes`, async () => {
    await refusedUntouched(DESIGN_FIXTURE, 'design.json', (files) => action(setup(files)));
  });
}

test('a design.json in UTF-16 gets the same clear refusal, not file-not-json', async () => {
  for (const action of [DESIGN_WRITERS['page folder creation'], DESIGN_WRITERS['page folder rename'], DESIGN_WRITERS['page folder deletion']]) {
    const files = new MemoryDesignFiles({ ...DESIGN_FIXTURE, 'design.json': new Uint8Array(Buffer.from(json(DESIGN), 'utf16le')) });
    const before = snapshot(files);
    await refusedLater(() => action(setup(files)), ...notUtf8('design.json'));
    assert.deepEqual([snapshot(files), files.writes], [before, []]);
  }
});

test('the spaces of a design.json that is not UTF-8 are still described', async () => {
  const files = new MemoryDesignFiles({ 'design.json': latin1(json({ spaces: [{ id: 'web', title: 'Été' }] })) });
  const spaces = await new DescribeSpacesUseCase({ files }).execute();
  assert.deepEqual(spaces.map((space) => space.id), ['', 'web']);
});

test('design.json keeps its CRLF line endings when a space changes', async () => {
  const files = new MemoryDesignFiles({ 'design.json': json(DESIGN).replaceAll('\n', '\r\n') });
  await setup(files).updateSpace.execute({ id: 'web', title: 'Web' });
  assert.equal(files.files.get('design.json'), json(DESIGN).replaceAll('\n', '\r\n'));
});

// -- comments.json

const COMMENTS = json({ comments: [{ id: 'C-001', status: 'open', page: '/web/pages/home/', anchor: { selector: '.a' }, body: 'Été', history: [{ on: '2030-01-01', by: 'Ana', status: 'done', note: '' }] }] });
const COMMENT_EDITS = {
  add: (use) => use.addComment.execute({ body: 'x', page: '/pages/home/', anchor: { selector: '.a' }, lang: 'en' }),
  status: (use) => use.setCommentStatus.execute({ id: 'C-001', status: 'resolved' }),
  anchor: (use) => use.moveCommentAnchor.execute({ id: 'C-001', anchor: { selector: '.b' } }),
  edit: (use) => use.editComment.execute({ id: 'C-001', body: 'y' }),
  delete: (use) => use.deleteComment.execute({ id: 'C-001' }),
  'deletion of the old done ones': (use) => use.deleteOldDone.execute(),
} satisfies Record<string, Action>;

for (const [name, action] of Object.entries(COMMENT_EDITS)) {
  test(`comment ${name}: a comments.json that is not UTF-8 is refused before it is written`, async () => {
    await refusedUntouched({ 'comments.json': COMMENTS }, 'comments.json', (files) => action(setup(files)));
  });
}

test('a comments.json that is not UTF-8 is still listed', async () => {
  const files = new MemoryDesignFiles({ 'comments.json': latin1(COMMENTS) });
  assert.deepEqual((await new ListCommentsUseCase({ files }).execute()).map((comment) => comment.id), ['C-001']);
});

const SPACE_FIXTURE = { ...DESIGN_FIXTURE, 'comments.json': COMMENTS, 'ui/web/pages/about/index.html': '' };

test('space rename and page move: a comments.json that is not UTF-8 is refused before the folder moves', async () => {
  await refusedUntouched(SPACE_FIXTURE, 'comments.json', (files) => setup(files).renameSpace.execute({ id: 'web', to: 'site' }));
  await refusedUntouched(SPACE_FIXTURE, 'comments.json', (files) => setup(files).moveSpaceEntry.execute({ kind: 'pages', id: 'home', to: 'web' }));
});

test('space rename: a comments.json that is not JSON stops it before the folder moves', async () => {
  const files = new MemoryDesignFiles({ ...DESIGN_FIXTURE, 'comments.json': 'not json' });
  const before = snapshot(files);
  await refusedNotJson(() => setup(files).renameSpace.execute({ id: 'web', to: 'site' }), 'comments.json');
  assert.deepEqual(snapshot(files), before);
});

// -- the JSON texts

const TEXT_DESIGN = json({ languages: ['en'], defaultLanguage: 'en', spaces: [{ id: 'web', title: 'Web' }], pages: [{ id: 'login', space: 'web' }], components: [] });
const TEXT_FIXTURE = {
  'design.json': TEXT_DESIGN,
  'ui/web/pages/login/index.html': '',
  'ui/web/i18n/en.json': '{"login.title":"Entrée"}\n',
  'ui/i18n/en.json': '{"home.title":"Été"}\n',
};
const movePage = (files: MemoryDesignFiles) => setup(files).moveSpaceEntry.execute({ kind: 'pages', id: 'login', from: 'web' });

test('a text set in a JSON file that is not UTF-8 is refused', async () => {
  await refusedUntouched(TEXT_FIXTURE, 'ui/i18n/en.json', (files) => setup(files).setText.execute({ lang: 'en', key: 'home.title', value: 'Home' }));
});

test('a page move whose source texts, then whose target texts, are not UTF-8 is refused before the folder moves', async () => {
  await refusedUntouched(TEXT_FIXTURE, 'ui/web/i18n/en.json', movePage);
  await refusedUntouched(TEXT_FIXTURE, 'ui/i18n/en.json', movePage);
});

// -- the documents

const link = (path: string, kind: string, id: string) => `![A](${path} "dezaign:${kind}/${id}")`;
const WIREFRAME_LINK = link('../ui/wireframes/a.svg', 'wireframe', 'a');

test('a save over a document that is not UTF-8 is refused: the editor was given damaged text', async () => {
  await refusedUntouched({ 'documents/a.md': 'Été\n' }, 'documents/a.md', (files) => setup(files).writeDocument.execute({ path: 'documents/a.md', text: 'x' }));
});

test('a document that is not UTF-8 is still read', async () => {
  const files = new MemoryDesignFiles({ 'documents/a.md': latin1('Été\n') });
  assert.deepEqual(await new ReadDocumentUseCase({ files }).execute({ path: 'documents/a.md' }), { path: 'documents/a.md', text: '\uFFFDt\uFFFD\n' });
});

test('a document move and a folder rename with a link to rewrite are refused when the document is not UTF-8', async () => {
  const fixture = { 'documents/old/a.md': `Été ${link('../../ui/wireframes/a.svg', 'wireframe', 'a')}\n` };
  await refusedUntouched(fixture, 'documents/old/a.md', (files) => setup(files).moveDocument.execute({ from: 'documents/old/a.md', to: 'documents/a.md' }));
  await refusedUntouched(fixture, 'documents/old/a.md', (files) => setup(files).renameFolder.execute({ area: 'documents', path: 'old', to: 'new/deep' }));
});

test('a document that is not UTF-8 and whose links stay is moved with its bytes as they are', async () => {
  // the link is written from the same depth after the move
  const bytes = latin1(`Été ${link('../../ui/wireframes/a.svg', 'wireframe', 'a')}\n`);
  const files = new MemoryDesignFiles({ 'documents/old/a.md': bytes });
  await setup(files).moveDocument.execute({ from: 'documents/old/a.md', to: 'documents/new/a.md' });
  assert.equal(files.files.get('documents/new/a.md'), bytes);
  assert.deepEqual(files.writes, ['documents/old/.gitkeep']);
});

test('space rename, page move and canvas move with a matching link in a document that is not UTF-8 are refused', async () => {
  const space = { ...DESIGN_FIXTURE, 'design.json': json({ ...DESIGN, pages: [...DESIGN.pages, { id: 'about', space: 'web' }] }), 'ui/web/pages/about/index.html': '', 'documents/a.md': `Été ${link('../ui/web/pages/about/index.html', 'page', 'web/about')}\n` };
  await refusedUntouched(space, 'documents/a.md', (files) => setup(files).renameSpace.execute({ id: 'web', to: 'site' }));
  await refusedUntouched(space, 'documents/a.md', (files) => setup(files).moveSpaceEntry.execute({ kind: 'pages', id: 'about', from: 'web' }));
  const wireframe = { 'ui/wireframes/a.json': '{"id":"a"}', 'documents/a.md': `Été ${WIREFRAME_LINK}\n` };
  await refusedUntouched(wireframe, 'documents/a.md', (files) => setup(files).moveWireframe.execute({ from: 'a', to: 'b' }));
  const diagram = { 'architecture/diagrams/a.json': '{"id":"a"}', 'documents/a.md': `Été ${link('../architecture/diagrams/a.svg', 'diagram', 'a')}\n` };
  await refusedUntouched(diagram, 'documents/a.md', (files) => setup(files).moveDiagram.execute({ from: 'a', to: 'b' }));
});

test('a space is renamed beside a document that is not UTF-8 and names none of its pages: its bytes are the same', async () => {
  const bytes = latin1(`Été ${link('../ui/pages/home/index.html', 'page', 'home')}\n`);
  const files = new MemoryDesignFiles({ ...DESIGN_FIXTURE, 'documents/a.md': bytes });
  await setup(files).renameSpace.execute({ id: 'web', to: 'site' });
  assert.equal(files.files.get('documents/a.md'), bytes);
});

test('a document that starts with a byte order mark keeps it when its links are made again', async () => {
  const files = new MemoryDesignFiles({ 'documents/a.md': `\uFEFF${WIREFRAME_LINK}\n` });
  await setup(files).moveDocument.execute({ from: 'documents/a.md', to: 'documents/sub/a.md' });
  assert.equal(files.files.get('documents/sub/a.md'), `\uFEFF${link('../../ui/wireframes/a.svg', 'wireframe', 'a')}\n`);
});

test('the writes planned for a moved document are not made where no file is (a relative link broken by the move)', async () => {
  const files = new MemoryDesignFiles({ 'documents/a.md': 'a\n' });
  await new FixEmbedPathsUseCase({ files }).execute({ writes: [{ path: 'documents/gone.md', change: () => 'x' }, { path: 'documents/a.md', change: () => 'b\n' }] });
  assert.deepEqual([...files.files], [['documents/a.md', 'b\n']]);
});

// -- wireframes and diagrams

const CANVASES: { kind: string; link: string; folder: string; Move: 'moveWireframe' | 'moveDiagram'; Save: 'saveWireframe' | 'saveDiagram'; Redraw: 'redrawWireframes' | 'redrawDiagrams' }[] = [
  { kind: 'wireframes', link: 'wireframe', folder: 'ui/wireframes', Move: 'moveWireframe', Save: 'saveWireframe', Redraw: 'redrawWireframes' },
  { kind: 'diagrams', link: 'diagram', folder: 'architecture/diagrams', Move: 'moveDiagram', Save: 'saveDiagram', Redraw: 'redrawDiagrams' },
];

for (const { kind, link: canvas, folder, Move, Save, Redraw } of CANVASES) {
  const item = (id: string) => `{"id":"${id}","title":"Été"}`;
  const fixture = { [`${folder}/old/a.json`]: item('old/a'), [`${folder}/old/b.json`]: item('old/b'), [`${folder}/old/a.svg`]: 'stale' };
  const bad = `${folder}/old/b.json`;

  test(`${kind}: move, save over and redraw refuse a JSON that is not UTF-8 before anything changes`, async () => {
    await refusedUntouched(fixture, bad, (files) => setup(files)[Move].execute({ from: 'old/b', to: 'b' }));
    await refusedUntouched(fixture, bad, (files) => setup(files)[Move].check({ from: 'old/b', to: 'b' }));
    await refusedUntouched(fixture, bad, (files) => setup(files)[Save].execute({ id: 'old/b', title: 'New' }));
    await refusedUntouched(fixture, bad, (files) => setup(files)[Redraw].execute());
  });

  test(`${kind}: a folder rename whose second item is not UTF-8 moves nothing, not even the first`, async () => {
    await refusedUntouched(fixture, bad, (files) => setup(files).renameFolder.execute({ area: kind, path: 'old', to: 'new' }));
  });

  test(`${kind}: a folder rename whose second item is shown by a document that is not UTF-8 moves nothing`, async () => {
    const shown = { ...fixture, 'documents/a.md': `Été ${link(`../${folder}/old/b.svg`, canvas, 'old/b')}\n` };
    await refusedUntouched(shown, 'documents/a.md', (files) => setup(files).renameFolder.execute({ area: kind, path: 'old', to: 'new' }));
  });

  test(`${kind}: a move checked writes nothing`, async () => {
    const files = new MemoryDesignFiles(fixture);
    await setup(files)[Move].check({ from: 'old/a', to: 'a' });
    assert.deepEqual([files.writes, [...files.files.keys()]], [[], Object.keys(fixture)]);
  });
}

test('a wireframe and a diagram that are not UTF-8 are still listed and read', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': latin1('{"id":"a","title":"Été"}'), 'architecture/diagrams/a.json': latin1('{"id":"a","title":"Été"}') });
  assert.deepEqual((await new ListWireframesUseCase({ files, clock }).execute()).map((row) => row.id), ['a']);
  assert.deepEqual((await new ListDiagramsUseCase({ files, clock, toolkit: toolkit() }).execute()).map((row) => row.id), ['a']);
  assert.equal((await new ReadWireframeUseCase({ files, clock }).execute({ id: 'a' })).title, '\uFFFDt\uFFFD');
  assert.equal((await new ReadDiagramUseCase({ files, clock }).execute({ id: 'a' })).title, '\uFFFDt\uFFFD');
});

const NODE = { id: 'n1', shape: 'mine', x: 0, y: 0, w: 80, h: 40 };
const SHAPE = 'architecture/shapes/mine.svg';
const SHAPE_FIXTURE = {
  'architecture/diagrams/a.json': JSON.stringify({ id: 'a', title: 'A', nodes: [NODE] }),
  [SHAPE]: '<svg viewBox="0 0 10 10"><text>Été</text></svg>',
};

test('a project shape that the diagram uses and that is not UTF-8 refuses the save, the redraw and the move', async () => {
  await refusedUntouched(SHAPE_FIXTURE, SHAPE, (files) => setup(files).saveDiagram.execute({ id: 'a', nodes: [NODE] }));
  await refusedUntouched(SHAPE_FIXTURE, SHAPE, (files) => setup(files).redrawDiagrams.execute());
  await refusedUntouched(SHAPE_FIXTURE, SHAPE, (files) => setup(files).moveDiagram.execute({ from: 'a', to: 'b' }));
});

test('a folder rename whose second diagram uses a project shape that is not UTF-8 moves nothing', async () => {
  const fixture = { ...SHAPE_FIXTURE, 'architecture/diagrams/old/a.json': '{"id":"old/a"}', 'architecture/diagrams/old/b.json': JSON.stringify({ id: 'old/b', nodes: [NODE] }) };
  await refusedUntouched(fixture, SHAPE, (files) => setup(files).renameFolder.execute({ area: 'diagrams', path: 'old', to: 'new' }));
});

test('a project shape that is not UTF-8 and that the diagram does not use blocks nothing', async () => {
  const files = new MemoryDesignFiles({ ...SHAPE_FIXTURE, 'architecture/shapes/other.svg': latin1('<svg viewBox="0 0 10 10"><text>é</text></svg>') });
  await setup(files).moveDiagram.execute({ from: 'a', to: 'b' });
  assert.equal(await files.kind('architecture/diagrams/b.svg'), 'file');
});

test('a diagram move with an unknown shape is refused before the move', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/a.json': JSON.stringify({ id: 'a', nodes: [NODE] }) });
  const before = snapshot(files);
  await assert.rejects(() => setup(files).moveDiagram.execute({ from: 'a', to: 'm/b' }), { message: 'Unknown shape: mine (one of rect)' });
  assert.deepEqual(snapshot(files), before);
});

// -- what is only shown still opens, and a file that is only read does not stop a write

test('the folders of the pages, the review of the comments and their preview, the list of the documents and a text still open', async () => {
  const design = new MemoryDesignFiles({ 'design.json': latin1(json(DESIGN)) });
  assert.deepEqual(await new ListFoldersUseCase({ files: design }).execute({ area: 'pages' }), ['main', 'spare']);
  const comments = new MemoryDesignFiles({ 'comments.json': latin1(COMMENTS) });
  const steps: (string[] | string)[] = [];
  for await (const step of new ReviewCommentsUseCase({ files: comments, clock }).execute({ which: 'all' })) steps.push(step.comments?.map((comment) => comment.body) ?? typeof step.advice);
  assert.deepEqual(steps, [['\uFFFDt\uFFFD'], 'string']);
  assert.deepEqual((await new PreviewOldDoneCommentsUseCase({ files: comments, clock }).execute()).map((comment) => comment.id), []);
  const documents = new MemoryDesignFiles({ 'documents/a.md': latin1('# Été\n') });
  const times = new MemoryFileTimes({ 'documents/a.md': Date.UTC(2031, 0, 2) });
  assert.deepEqual(await new ListDocumentsUseCase({ files: documents, times }).execute({ root: 'documents' }), [{ path: 'documents/a.md', title: '\uFFFDt\uFFFD', folder: '', updated: '2031-01-02' }]);
  const texts = new MemoryDesignFiles({ ...TEXT_FIXTURE, 'ui/i18n/en.json': latin1(TEXT_FIXTURE['ui/i18n/en.json']) });
  assert.deepEqual((await new ReadTextUseCase({ files: texts }).execute({ key: 'home.title' })).values, { 'home.title': { en: '\uFFFDt\uFFFD' } });
});

test('a token and a text are set beside a design.json that is not UTF-8: only their file is written', async () => {
  const bytes = latin1(json({ ...DESIGN, spaces: [{ id: 'web', title: 'Été' }] }));
  const files = new MemoryDesignFiles({ ...DESIGN_FIXTURE, 'design.json': bytes, 'ui/i18n/en.json': '{"home.title":"Home"}\n' });
  const token = new SetThemeTokenUseCase({ files });
  await token.execute({ name: '--a', value: '3px' });
  await token.execute({ name: '--a', value: '4px', space: 'web' });
  await setup(files).setText.execute({ lang: 'en', key: 'home.title', value: 'Start' });
  assert.deepEqual(files.writes, ['ui/tokens/tokens.css', 'ui/web/tokens/tokens.css', 'ui/i18n/en.json']);
  assert.equal(files.files.get('design.json'), bytes);
});

// -- the input is checked before the file it would replace (two faults on purpose)

test('a document too long over a document that is not UTF-8: the size is refused first', async () => {
  const files = new MemoryDesignFiles({ 'documents/a.md': latin1('Été\n') });
  await refusedLater(() => setup(files).writeDocument.execute({ path: 'documents/a.md', text: 'x'.repeat(2_000_001) }), 'document-size', 'A document is at most 2 MB');
  assert.deepEqual(files.writes, []);
});

test('a wireframe that is not valid and a diagram with an unknown shape, over files that are not UTF-8: the input is refused first', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': latin1('{"id":"a","title":"Été"}'), 'architecture/diagrams/a.json': latin1('{"id":"a","title":"Été"}') });
  await assert.rejects(() => setup(files).saveWireframe.execute({ id: 'A' }), { name: 'Error', message: 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): A' });
  await assert.rejects(() => setup(files).saveDiagram.execute({ id: 'a', nodes: [{ shape: 'none' }] }), { message: 'Unknown shape: none (one of rect)' });
  assert.deepEqual(files.writes, []);
});

// -- what changed between the plan and the write is kept

/** `files` with `change` made just before the first move (another program writing meanwhile). */
function changedAtMove(files: MemoryDesignFiles, change: () => unknown) {
  const move = files.move.bind(files);
  let done = false;
  files.move = async (from, to) => {
    if (!done) change();
    done = true;
    await move(from, to);
  };
  return files;
}

const PAGE_LINK = '![A](../ui/web/pages/about/index.html "dezaign:page/web/about")';
const followFixture = () => ({
  ...DESIGN_FIXTURE,
  'design.json': json({ ...DESIGN, pages: [{ id: 'about', space: 'web' }] }),
  'ui/web/pages/about/index.html': '',
  'comments.json': json({ comments: [{ id: 'C-001', page: '/web/pages/about/' }] }),
  'documents/a.md': `${PAGE_LINK}\n`,
});

for (const [name, run, page, ref] of [
  ['space rename', (use) => use.renameSpace.execute({ id: 'web', to: 'site' }), '/site/pages/about/', 'site/about'],
  ['page move', (use) => use.moveSpaceEntry.execute({ kind: 'pages', id: 'about', from: 'web' }), '/pages/about/', 'about'],
] satisfies [string, Action, string, string][]) {
  test(`${name}: a comment and a document line added during the move are kept`, async () => {
    const files = new MemoryDesignFiles(followFixture());
    changedAtMove(files, () => {
      files.files.set('comments.json', json({ comments: [{ id: 'C-001', page: '/web/pages/about/' }, { id: 'C-002', page: '/web/pages/about/' }] }));
      files.files.set('documents/a.md', `${PAGE_LINK}\nadded\n`);
    });
    await run(setup(files));
    assert.deepEqual((JSON.parse(files.files.get('comments.json') as string) as Required<CommentsFile>).comments.map((comment) => [comment.id, comment.page]), [['C-001', page], ['C-002', page]]);
    assert.equal((files.files.get('documents/a.md') as string).endsWith(`"dezaign:page/${ref}")\nadded\n`), true);
  });
}

test('a comments.json and a document that are not UTF-8 any more after the move are left as they are, the other writes made, then refused', async () => {
  const comments = latin1(json({ comments: [{ id: 'C-001', page: '/web/pages/about/', body: 'Été' }] }));
  const files = new MemoryDesignFiles(followFixture());
  changedAtMove(files, () => files.files.set('comments.json', comments));
  await refusedLater(() => setup(files).renameSpace.execute({ id: 'web', to: 'site' }), ...notUtf8('comments.json'));
  assert.equal(files.files.get('comments.json'), comments);
  assert.equal(files.files.get('documents/a.md'), '![A](../ui/site/pages/about/index.html "dezaign:page/site/about")\n');
  const doc = latin1(`Été ${PAGE_LINK}\n`);
  const two = new MemoryDesignFiles({ ...followFixture(), 'documents/b.md': `${PAGE_LINK}\n` });
  changedAtMove(two, () => two.files.set('documents/a.md', doc));
  await refusedLater(() => setup(two).renameSpace.execute({ id: 'web', to: 'site' }), ...notUtf8('documents/a.md'));
  assert.equal(two.files.get('documents/a.md'), doc);
  assert.equal(two.files.get('documents/b.md'), '![A](../ui/site/pages/about/index.html "dezaign:page/site/about")\n');
});

test('a document moved, alone or with its folder, or following a canvas, keeps the line added during the move', async () => {
  const text = `${link('../../ui/wireframes/a.svg', 'wireframe', 'a')}\n`;
  for (const [run, path, target] of [
    [(use) => use.moveDocument.execute({ from: 'documents/old/a.md', to: 'documents/a.md' }), 'documents/old/a.md', 'documents/a.md'],
    [(use) => use.renameFolder.execute({ area: 'documents', path: 'old', to: 'new/deep' }), 'documents/old/a.md', 'documents/new/deep/a.md'],
  ] satisfies [Action, string, string][]) {
    const files = new MemoryDesignFiles({ [path]: text });
    changedAtMove(files, () => files.files.set(path, `${text}added\n`));
    await run(setup(files));
    assert.equal((files.files.get(target) as string).endsWith('added\n'), true);
  }
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': '{"id":"a"}', 'documents/a.md': `${link('../ui/wireframes/a.svg', 'wireframe', 'a')}\n` });
  changedAtMove(files, () => files.files.set('documents/a.md', `${link('../ui/wireframes/a.svg', 'wireframe', 'a')}\nadded\n`));
  await setup(files).moveWireframe.execute({ from: 'a', to: 'b' });
  assert.equal(files.files.get('documents/a.md'), `${link('../ui/wireframes/b.svg', 'wireframe', 'b')}\nadded\n`);
});

test('a wireframe and a diagram saved while the documents are read for their move keep that save', async () => {
  for (const [Move, folder] of [['moveWireframe', 'ui/wireframes'], ['moveDiagram', 'architecture/diagrams']] satisfies ['moveWireframe' | 'moveDiagram', string][]) {
    const files = new MemoryDesignFiles({ [`${folder}/a.json`]: '{"id":"a","title":"Old"}', 'documents/a.md': 'x\n' });
    const read = files.readToEdit.bind(files);
    files.readToEdit = async (path) => {
      if (path === 'documents/a.md') files.files.set(`${folder}/a.json`, '{"id":"a","title":"New"}');
      return read(path);
    };
    await setup(files)[Move].execute({ from: 'a', to: 'b' });
    assert.equal((JSON.parse(files.files.get(`${folder}/b.json`) as string) as { title: string }).title, 'New');
  }
});

test('the design.json and the texts changed while the documents are read are kept by a space rename and a page move', async () => {
  for (const run of [(use) => use.renameSpace.execute({ id: 'web', to: 'site' }), (use) => use.moveSpaceEntry.execute({ kind: 'pages', id: 'about', from: 'web' })] satisfies Action[]) {
    const files = new MemoryDesignFiles({ ...followFixture(), 'ui/web/i18n/en.json': '{"about.title":"Old"}\n' });
    const read = files.readToEdit.bind(files);
    files.readToEdit = async (path) => {
      if (path === 'documents/a.md') {
        files.files.set('design.json', json({ ...DESIGN, name: 'Changed', pages: [{ id: 'about', space: 'web' }] }));
        files.files.set('ui/web/i18n/en.json', '{"about.title":"New"}\n');
      }
      return read(path);
    };
    await run(setup(files));
    assert.equal((JSON.parse(files.files.get('design.json') as string) as DesignConfig).name, 'Changed');
    const texts = files.files.get('ui/i18n/en.json') ?? files.files.get('ui/site/i18n/en.json');
    assert.equal((JSON.parse(texts as string) as Record<string, string>)['about.title'], 'New');
  }
});

test('an image redrawn after its wireframe or diagram was saved during the redraw shows that save', async () => {
  for (const [Redraw, folder] of [['redrawWireframes', 'ui/wireframes'], ['redrawDiagrams', 'architecture/diagrams']] satisfies ['redrawWireframes' | 'redrawDiagrams', string][]) {
    const files = new MemoryDesignFiles({ [`${folder}/a.json`]: '{"id":"a","title":"A"}', [`${folder}/b.json`]: '{"id":"b","title":"Old"}' });
    const write = files.write.bind(files);
    files.write = async (path, text) => {
      if (path === `${folder}/a.svg`) files.files.set(`${folder}/b.json`, '{"id":"b","title":"Fresh"}');
      return write(path, text);
    };
    assert.equal(await setup(files)[Redraw].execute(), 2);
    assert.equal((files.files.get(`${folder}/b.svg`) as string).includes('Fresh'), true);
  }
});

// -- a damaged text sent back by a screen that was given the file before it was saved as UTF-8

const damaged = (path: string): [string, string, { path: string }] => ['text-damaged', `The new text for ${path} holds damaged characters (U+FFFD) and the saved one does not: reload the page, then make your changes again`, { path }];
const BAD = '\uFFFDt\uFFFD';

const SENT_BACK: [string, string, string, Action][] = [
  ['document save', 'documents/a.md', 'Été\n', (use) => use.writeDocument.execute({ path: 'documents/a.md', text: `${BAD}\nedit\n` })],
  ['wireframe save', 'ui/wireframes/a.json', '{"id":"a","title":"Été"}', (use) => use.saveWireframe.execute({ id: 'a', title: BAD })],
  ['diagram save', 'architecture/diagrams/a.json', '{"id":"a","title":"Été"}', (use) => use.saveDiagram.execute({ id: 'a', title: BAD })],
  ['set text', 'ui/i18n/en.json', TEXT_FIXTURE['ui/i18n/en.json'], (use) => use.setText.execute({ lang: 'en', key: 'home.title', value: `${BAD}!` })],
  ['comment edit', 'comments.json', COMMENTS, (use) => use.editComment.execute({ id: 'C-001', body: `${BAD}!` })],
  ['space title', 'design.json', json({ ...DESIGN, spaces: [{ id: 'web', title: 'Été' }] }), (use) => use.updateSpace.execute({ id: 'web', title: BAD })],
];

for (const [name, path, text, run] of SENT_BACK) {
  const base = { ...TEXT_FIXTURE, [path]: text };

  test(`${name}: refused while the file is Latin-1, then still refused once it is saved as UTF-8, its bytes unchanged`, async () => {
    const files = new MemoryDesignFiles({ ...base, [path]: latin1(text) });
    await refusedLater(() => run(setup(files)), ...notUtf8(path));
    files.files.set(path, text);
    const before = snapshot(files);
    await refusedLater(() => run(setup(files)), ...damaged(path));
    assert.deepEqual([snapshot(files), files.writes], [before, []]);
  });

  test(`${name}: a value that holds U+FFFD already is still saved`, async () => {
    const files = new MemoryDesignFiles({ ...base, [path]: text.replaceAll('é', '\uFFFD').replaceAll('É', '\uFFFD') });
    await run(setup(files));
    assert.deepEqual(files.writes[0], path);
  });
}

test('a comment edit is refused even when another comment holds U+FFFD', async () => {
  const files = new MemoryDesignFiles({ 'comments.json': json({ comments: [{ id: 'C-001', status: 'open', body: 'Été', history: [] }, { id: 'C-002', status: 'open', body: BAD, history: [] }] }) });
  const before = snapshot(files);
  await refusedLater(() => setup(files).editComment.execute({ id: 'C-001', body: BAD }), ...damaged('comments.json'));
  assert.deepEqual([snapshot(files), files.writes], [before, []]);
});

test('a new document, wireframe, diagram and text that hold U+FFFD are saved: nothing is replaced', async () => {
  const design = json({ languages: ['en', 'fr'], defaultLanguage: 'en', pages: [], components: [] });
  const files = new MemoryDesignFiles({ 'design.json': design, 'ui/i18n/en.json': '{"home.title":"Home"}\n', 'ui/i18n/fr.json': '{}\n' });
  // the key has no value yet in French: nothing is replaced
  await setup(files).setText.execute({ lang: 'fr', key: 'home.title', value: BAD });
  await setup(files).writeDocument.execute({ path: 'documents/n.md', text: BAD });
  await setup(files).saveWireframe.execute({ id: 'n', title: BAD });
  await setup(files).saveDiagram.execute({ id: 'n', title: BAD });
  assert.deepEqual(files.writes, ['ui/i18n/fr.json', 'documents/n.md', 'ui/wireframes/n.json', 'ui/wireframes/n.svg', 'architecture/diagrams/n.json', 'architecture/diagrams/n.svg']);
});

// -- setup: init and adopt

const NOTE_AND_IGNORE = ['.gitignore', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
const textOf = (file: string) => (file.endsWith('package.json') ? '{"name":"Été"}\n' : '# Été\n');
const CLONE = {
  'design/toolkit/lib/runtime.js': '',
  'design/content/design.json': '{"name":"Mine"}\n',
  'design/content/comments.json': '{"comments":[]}\n',
};
const INSTALLS: { name: string; Use: typeof InitUseCase | typeof AdoptUseCase; flag: string; project: Record<string, string>; files: string[] }[] = [
  { name: 'init --root', Use: InitUseCase, flag: '--root', project: {}, files: ['package.json', ...NOTE_AND_IGNORE] },
  { name: 'init --inside', Use: InitUseCase, flag: '--inside', project: {}, files: ['package.json', ...NOTE_AND_IGNORE] },
  { name: 'adopt --root', Use: AdoptUseCase, flag: '--root', project: CLONE, files: ['package.json', ...NOTE_AND_IGNORE] },
  { name: 'adopt --inside', Use: AdoptUseCase, flag: '--inside', project: CLONE, files: ['design/content/package.json', ...NOTE_AND_IGNORE] },
];

for (const { name, Use, flag, project, files } of INSTALLS) {
  test(`${name}: a file it would rewrite or copy that is not UTF-8 is refused before anything is copied, moved or written`, async () => {
    const run = (w: ReturnType<typeof world>) => new Use(w).execute({ args: ['--yes', '--no-install', flag] });
    for (const file of files) {
      await run(world({ project: { ...project, [file]: textOf(file) } }));
      const w = world({ project: { ...project, [file]: latin1(textOf(file)) } });
      const before = snapshot(w.project);
      await refusedLater(() => run(w), ...notUtf8(file));
      assert.deepEqual([snapshot(w.project), w.project.writes], [before, []]);
    }
  });
}

test('adopt --dry-run does not announce a package.json that is not UTF-8: nothing is written (D7)', async () => {
  const w = world({ project: { ...CLONE, 'package.json': latin1(textOf('package.json')) } });
  const before = snapshot(w.project);
  assert.deepEqual(await new AdoptUseCase(w).execute({ args: ['--dry-run'] }), { adopted: false });
  assert.deepEqual([snapshot(w.project), w.project.writes], [before, []]);
});

test('.gitignore and AGENTS.md keep their byte order mark', async () => {
  const w = world({ project: { '.gitignore': '\uFEFFdist\n', 'AGENTS.md': '\uFEFF# Été\n' } });
  await new InitUseCase(w).execute({ args: ['--yes', '--no-install', '--root'] });
  assert.equal(w.project.text('.gitignore')!.slice(0, 6), '\uFEFFdist\n');
  assert.equal(w.project.text('AGENTS.md')!.slice(0, 5), '\uFEFF# Ét');
});

test('a review agent of the package that is not UTF-8 is refused before anything is written, by skills, init and adopt', async () => {
  const agent = '.agents/agents/design-guardian.md';
  for (const [Use, project, args] of [[InstallSkillsUseCase, {}, []], [InitUseCase, {}, ['--yes', '--no-install']], [AdoptUseCase, CLONE, ['--yes', '--no-install', '--inside']]] satisfies [typeof InstallSkillsUseCase | typeof InitUseCase | typeof AdoptUseCase, Record<string, string>, string[]][]) {
    const w = world({ project, package: { ...packageFiles(), [agent]: latin1('é') } });
    const before = snapshot(w.project);
    await refusedLater(() => new Use(w).execute({ args }), ...notUtf8(agent));
    assert.deepEqual([snapshot(w.project), w.project.writes], [before, []]);
  }
});

test('a git owner name that is damaged is not copied into design.json: the owner of the example stays', async () => {
  const w = world({ owner: 'Ats\uFFFD', package: { ...packageFiles(), 'content/design.json': '{"owner":"Example","pages":[],"components":[],"languages":["en"]}\n' } });
  await new InitUseCase(w).execute({ args: ['--yes', '--no-install', '--root'] });
  assert.equal((JSON.parse(w.project.text('design/design.json')!) as DesignConfig).owner, 'Example');
});

test('a comments.json that is not JSON any more after the move is left as it is, the documents are rewritten, then it is refused', async () => {
  const comments = '{"comments":[s3cr3t';
  const files = new MemoryDesignFiles(followFixture());
  changedAtMove(files, () => files.files.set('comments.json', comments));
  await refusedNotJson(() => setup(files).renameSpace.execute({ id: 'web', to: 'site' }), 'comments.json');
  assert.equal(files.files.get('comments.json'), comments);
  assert.equal(files.files.get('documents/a.md'), '![A](../ui/site/pages/about/index.html "dezaign:page/site/about")\n');
});
