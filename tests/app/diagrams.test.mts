// The use cases of the architecture diagrams and their shapes, on the in-memory design and toolkit (behavior of the diagrams store
// of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeleteDiagramUseCase, ListDiagramsUseCase, ListShapesUseCase, MoveDiagramUseCase, ReadDiagramUseCase, RedrawDiagramsUseCase, SaveDiagramUseCase } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import { RelinkEmbedsUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { COLORS } from '../../dist/toolkit/lib/core/diagram.js';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';

const clock = new FixedClock();
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const contents = (files: MemoryDesignFiles) => Object.fromEntries(files.files);
const pathsOf = (files: MemoryDesignFiles) => [...files.files.keys()].sort();
const RECT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80" data-label="Box"><title>Box</title><rect/></svg>';
const NOTE = '<svg viewBox="0 0 10 10" data-note="true" data-zone="true" data-text="top" data-fit="contain"><circle/></svg>';
const toolkit = () => new MemoryToolkitFiles({ 'shapes/rect.svg': RECT, 'shapes/note.svg': NOTE });
/** The diagram "b/p" as saved on the day of the clock. */
const SAVED = { id: 'b/p', title: 'P', note: '', width: 320, height: 240, nodes: [], links: [], updated: '2031-03-04' };
/** The lines of the image of a diagram titled `title` (empty, or with the nodes drawn by `others` and counted by `count`), but the third (its style sheet, pinned by tests/core). */
const svgLines = (title: string, { others = '', count = 0 } = {}) => [
  '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="318" viewBox="0 0 480 318">',
  `<title>Diagram: ${title}</title>`,
  '<rect width="480" height="318" fill="#f6f7f9"/>',
  '<rect width="320" height="240" fill="#ffffff" stroke="#d5d8de"/>',
  '',
  '',
  others,
  '',
  '<line x1="0" y1="248" x2="480" y2="248" stroke="#d5d8de"/>',
  `<text x="24" y="279.0" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="15" font-weight="700" fill="#2b2f36" text-anchor="start"><tspan x="24" dy="0">${title} · ${count} elements, 0 links</tspan></text>`,
  '</svg>',
  '',
];
const linesOf = (svg: string) => svg.split('\n').filter((line, index) => index !== 2);
// A project shape that replaces the base "rect" (RECT: viewBox 0 0 160 80, stretched, <rect/>): its viewBox, its fit and its
// inner drawing are the ones the image must show, so a use case that gives renderSvg the base shapes only is caught.
const MY_RECT = '<svg viewBox="0 0 9 9" data-fit="contain"><ellipse/></svg>';
const NODE = { id: 'n1', shape: 'rect', x: 10, y: 20, w: 100, h: 50 };
/** The node NODE drawn with MY_RECT: x, y, w, h of NODE, viewBox 0 0 9 9, contain = xMidYMid meet, the ink of COLORS.default, <ellipse/>. */
const MY_RECT_NODE = '<g data-id="n1"><svg x="10" y="20" width="100" height="50" viewBox="0 0 9 9" preserveAspectRatio="xMidYMid meet" overflow="visible" color="#2b2f36" class="dz-shape" style="color:#2b2f36"><g class="dz-default"><ellipse/></g></svg></g>';
const WITH_NODE = (title: string) => svgLines(title, { others: MY_RECT_NODE, count: 1 });
/** A design whose read of one file throws a defect (a TypeError), not an error of the data. */
const withDefect = (files: MemoryDesignFiles, path: string) => {
  const read = files.read.bind(files);
  files.read = async (asked: string) => {
    if (asked === path) throw new TypeError('defect');
    return read(asked);
  };
  return files;
};

test('the shapes: the toolkit ones, then the project ones (which replace a base one of the same id); bad ones are reported (a folder read: the text of the DesignFiles fake)', async () => {
  // inserted out of order (the fake lists in insertion order): the errors come in the order of the sorted names
  const files = new MemoryDesignFiles({ 'architecture/shapes/dir.svg/x': '', 'architecture/shapes/rect.svg': RECT.replace('"Box"', '"Mine"'), 'architecture/shapes/Big.svg': RECT });
  const { shapes, errors } = await new ListShapesUseCase({ files, toolkit: new MemoryToolkitFiles({ 'shapes/rect.svg': RECT, 'shapes/note.svg': NOTE, 'shapes/broken.svg': '<svg>', 'shapes/read.md': '' }) }).execute();
  assert.deepEqual([...shapes], [
    ['note', { id: 'note', label: 'note', title: 'note', viewBox: '0 0 10 10', text: 'top', fit: 'contain', zone: true, note: true, inner: '<circle/>', source: 'toolkit' }],
    ['rect', { id: 'rect', label: 'Mine', title: 'Box', viewBox: '0 0 160 80', text: 'inside', fit: 'stretch', zone: false, note: false, inner: '<rect/>', source: 'project' }],
  ]);
  assert.deepEqual(errors, [
    'toolkit/shapes/broken.svg: a viewBox is needed ("0 0 160 80")',
    'architecture/shapes/Big.svg: the name must be kebab-case',
    // a folder read as a file: the fake gives null, so the text is the file-missing one; the contract suite of unit 3a pins the adapter's
    'architecture/shapes/No such file: architecture/shapes/dir.svg',
  ]);
  const none = await new ListShapesUseCase({ files: new MemoryDesignFiles(), toolkit: new MemoryToolkitFiles() }).execute();
  assert.deepEqual({ shapes: [...none.shapes], errors: none.errors }, { shapes: [], errors: [] });
});

test('the list: every diagram that can be read, by id, its notes counted with the shapes', async () => {
  const overview = { id: 'overview', title: 'Overview', note: 'n', width: 800, height: 600, nodes: [{ id: 'n1', shape: 'rect', x: 0, y: 0, w: 80, h: 40 }, { id: 'n2', shape: 'note', x: 200, y: 0, w: 80, h: 40, label: 'sticky' }], links: [{ id: 'l1', from: 'n1', to: 'n2', note: 'why' }], updated: '2026-11-02' };
  const files = new MemoryDesignFiles({
    'architecture/diagrams/overview.json': JSON.stringify(overview),
    'architecture/diagrams/overview.svg': '<svg/>',
    'architecture/diagrams/b/p.json': '{"id":"b/p"}',
    'architecture/diagrams/broken.json': '{',
    'architecture/diagrams/Bad.json': '{"id":"overview"}',
  });
  assert.deepEqual(await new ListDiagramsUseCase({ files, toolkit: toolkit(), clock }).execute(), [
    { id: 'b/p', title: 'b/p', nodes: 0, links: 0, notes: 0, updated: '2031-03-04' },
    { id: 'overview', title: 'Overview', nodes: 2, links: 1, notes: 3, updated: '2026-11-02' },
  ]);
});

test('the list leaves out a diagram it cannot read, but a defect (a TypeError) is thrown, not swallowed', async () => {
  const files = withDefect(new MemoryDesignFiles({ 'architecture/diagrams/a.json': '{"id":"a"}', 'architecture/diagrams/b.json': '{"id":"b"}' }), 'architecture/diagrams/b.json');
  await assert.rejects(() => new ListDiagramsUseCase({ files, toolkit: toolkit(), clock }).execute(), { name: 'TypeError', message: 'defect' });
});

test('a diagram is read normalized, any shape allowed; a bad id is refused, a missing one is file-missing', async () => {
  const read = new ReadDiagramUseCase({ files: new MemoryDesignFiles({ 'architecture/diagrams/b/p.json': '{"id":"b/p","title":"P","nodes":[{"shape":"star"}]}' }), clock });
  assert.deepEqual(await read.execute({ id: 'b/p' }), { ...SAVED, nodes: [{ id: 'n1', shape: 'star', x: 0, y: 0, w: 8, h: 8, label: '', note: '', color: 'default' }] });
  await refusedLater(() => read.execute({ id: 'B' }), 'diagram-id', 'Not a diagram id: B', { id: 'B' });
  await refusedLater(() => read.execute({ id: 'nope' }), 'file-missing', 'No such file: architecture/diagrams/nope.json', { path: 'architecture/diagrams/nope.json' });
});

test('saving writes the JSON (dated by the clock) and the image, makes the folder and removes its .gitkeep', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/b/.gitkeep': '' });
  assert.deepEqual(await new SaveDiagramUseCase({ files, toolkit: toolkit(), clock }).execute({ id: 'b/p', title: 'P', updated: '2020-01-01' }), SAVED);
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/b/p.json', 'architecture/diagrams/b/p.svg']);
  assert.equal(files.files.get('architecture/diagrams/b/p.json'), json(SAVED));
  assert.deepEqual(linesOf(files.files.get('architecture/diagrams/b/p.svg') as string), svgLines('P'));
});

test('saving draws each node with the shape of the project when it replaces a base one', async () => {
  const files = new MemoryDesignFiles({ 'architecture/shapes/rect.svg': MY_RECT });
  await new SaveDiagramUseCase({ files, toolkit: toolkit(), clock }).execute({ id: 'b/p', title: 'P', nodes: [NODE] });
  assert.deepEqual(linesOf(files.files.get('architecture/diagrams/b/p.svg') as string), WITH_NODE('P'));
});

test('a diagram with a shape that does not exist is refused with the plain error of lib/core (unchanged)', async () => {
  const files = new MemoryDesignFiles();
  await assert.rejects(() => new SaveDiagramUseCase({ files, toolkit: toolkit(), clock }).execute({ id: 'b/p', nodes: [{ shape: 'star' }] }), { name: 'Error', message: 'Unknown shape: star (one of note, rect)' });
  assert.deepEqual(contents(files), {});
});

test('a drawing that fails leaves everything as it was, for a save and for a move: the diagram is drawn before the first write, folder or move', async (t) => {
  // no input makes the drawing fail: a broken entry of the colour table stands for a failure of renderSvg
  const { red } = COLORS;
  // @ts-expect-error: a colour is three values, not a number
  COLORS.red = 0;
  t.after(() => {
    COLORS.red = red;
  });
  const nodes = [{ ...NODE, color: 'red' }];
  const design = {
    'architecture/diagrams/old/p.json': json({ ...SAVED, id: 'old/p', nodes }),
    'architecture/diagrams/old/p.svg': 'old',
    'architecture/docs/d.md': '![Diagram: P](../diagrams/old/p.svg "dezaign:diagram/old/p")\n',
  };
  const files = new MemoryDesignFiles(design);
  const folders = [...files.folders].sort();
  const failure = { name: 'TypeError', message: 'number 0 is not iterable (cannot read property Symbol(Symbol.iterator))' };
  const save = new SaveDiagramUseCase({ files, toolkit: toolkit(), clock });
  const move = new MoveDiagramUseCase({ files, toolkit: toolkit(), clock, relinkEmbeds: new RelinkEmbedsUseCase({ files }) });
  await assert.rejects(() => save.execute({ id: 'new/p', title: 'P', nodes }), failure);
  await assert.rejects(() => save.execute({ id: 'old/p', title: 'Changed', nodes }), failure);
  await assert.rejects(() => move.check({ from: 'old/p', to: 'b/p' }), failure);
  await assert.rejects(() => move.execute({ from: 'old/p', to: 'b/p' }), failure);
  assert.deepEqual(contents(files), design);
  assert.deepEqual([...files.folders].sort(), folders);
});

test('deleting removes the JSON and the image; the folder left empty keeps a .gitkeep, the diagrams folder none', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/b/p.json': '{}', 'architecture/diagrams/b/p.svg': '', 'architecture/diagrams/o.json': '{}' });
  const del = new DeleteDiagramUseCase({ files });
  assert.deepEqual(await del.execute({ id: 'b/p' }), { id: 'b/p' });
  assert.deepEqual(await del.execute({ id: 'o' }), { id: 'o' });
  assert.deepEqual(contents(files), { 'architecture/diagrams/b/.gitkeep': '' });
  await refusedLater(() => del.execute({ id: 'b/' }), 'diagram-id', 'Not a diagram id: b/', { id: 'b/' });
});

test('deleting the only diagram of the diagrams folder leaves it empty: no .gitkeep there', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/o.json': '{}', 'architecture/diagrams/o.svg': '' });
  assert.deepEqual(await new DeleteDiagramUseCase({ files }).execute({ id: 'o' }), { id: 'o' });
  assert.deepEqual(contents(files), {});
  assert.equal(await files.kind('architecture/diagrams'), 'folder');
});

test('deleting a diagram inside a folder that does not exist does nothing and writes nothing', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/o.json': '{}' });
  assert.deepEqual(await new DeleteDiagramUseCase({ files }).execute({ id: 'nope/gone' }), { id: 'nope/gone' });
  assert.deepEqual(contents(files), { 'architecture/diagrams/o.json': '{}' });
  assert.deepEqual(files.writes, []);
});

test('deleting a diagram whose JSON path is a folder (o.json holds a.json) is refused by removeFile: the folder, its content and the image stay, nothing is written', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/o.json/a.json': '{}', 'architecture/diagrams/o.svg': 'svg' });
  await assert.rejects(() => new DeleteDiagramUseCase({ files }).execute({ id: 'o' }), { name: 'Error', message: "EISDIR: illegal operation on a directory, rm 'architecture/diagrams/o.json'" });
  assert.deepEqual(contents(files), { 'architecture/diagrams/o.json/a.json': '{}', 'architecture/diagrams/o.svg': 'svg' });
  assert.equal(await files.kind('architecture/diagrams/o.json'), 'folder');
  assert.deepEqual(files.writes, []);
});

test('the image is made again from the JSON as it is on disk; the JSON is not written', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/b/p.json': '{"id":"b/p","title":"Hand"}' });
  const redraw = (design: MemoryDesignFiles) => new RedrawDiagramsUseCase({ files: design, toolkit: toolkit(), clock, listDiagrams: new ListDiagramsUseCase({ files: design, toolkit: toolkit(), clock }) }).execute();
  assert.equal(await redraw(files), 1);
  assert.equal(files.files.get('architecture/diagrams/b/p.json'), '{"id":"b/p","title":"Hand"}');
  assert.deepEqual(linesOf(files.files.get('architecture/diagrams/b/p.svg') as string), svgLines('Hand'));
  const mine = new MemoryDesignFiles({ 'architecture/shapes/rect.svg': MY_RECT, 'architecture/diagrams/b/p.json': JSON.stringify({ id: 'b/p', title: 'Hand', nodes: [NODE] }) });
  await redraw(mine);
  assert.deepEqual(linesOf(mine.files.get('architecture/diagrams/b/p.svg') as string), WITH_NODE('Hand'));
});

test('a move takes the JSON and the image to the new id, keeps the folder it leaves and relinks the documents', async () => {
  const files = new MemoryDesignFiles({
    'architecture/diagrams/old/p.json': json({ ...SAVED, id: 'old/p' }),
    'architecture/diagrams/old/p.svg': 'old',
    'architecture/docs/d.md': '![Diagram: P](../diagrams/old/p.svg "dezaign:diagram/old/p")\n',
  });
  const move = new MoveDiagramUseCase({ files, toolkit: toolkit(), clock, relinkEmbeds: new RelinkEmbedsUseCase({ files }) });
  assert.deepEqual(await move.execute({ from: 'old/p', to: 'b/p' }), SAVED);
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/b/p.json', 'architecture/diagrams/b/p.svg', 'architecture/diagrams/old/.gitkeep', 'architecture/docs/d.md']);
  assert.equal(files.files.get('architecture/diagrams/b/p.json'), json(SAVED));
  assert.equal(files.files.get('architecture/docs/d.md'), '![Diagram: P](../diagrams/b/p.svg "dezaign:diagram/b/p")\n');
});

test('a moved diagram is drawn again with the shape of the project; a move from the diagrams folder itself into a sub-folder of it leaves only the moved files (no .gitkeep anywhere)', async () => {
  const files = new MemoryDesignFiles({ 'architecture/shapes/rect.svg': MY_RECT, 'architecture/diagrams/p.json': json({ ...SAVED, id: 'p', nodes: [NODE] }), 'architecture/diagrams/p.svg': 'old' });
  await new MoveDiagramUseCase({ files, toolkit: toolkit(), clock, relinkEmbeds: new RelinkEmbedsUseCase({ files }) }).execute({ from: 'p', to: 'b/p' });
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/b/p.json', 'architecture/diagrams/b/p.svg', 'architecture/shapes/rect.svg']);
  assert.deepEqual(linesOf(files.files.get('architecture/diagrams/b/p.svg') as string), WITH_NODE('P'));
});

test('a move checks the new id first, then refuses a taken one, then needs the old one; the documents follow only a done move', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/a.json': json({ ...SAVED, id: 'a' }), 'architecture/diagrams/b.json': '{}' });
  const calls: unknown[] = [];
  const move = new MoveDiagramUseCase({ files, toolkit: toolkit(), clock, relinkEmbeds: { plan: async (input: unknown) => input, execute: async ({ writes }: { writes: unknown }) => calls.push(writes) } as unknown as RelinkEmbedsUseCase }); // a fake that only records, with its own shapes
  await refusedLater(() => move.execute({ from: 'X', to: 'Y' }), 'diagram-id', 'Not a diagram id: Y', { id: 'Y' });
  await refusedLater(() => move.execute({ from: 'X', to: 'b' }), 'diagram-exists', 'b already exists', { id: 'b' });
  await refusedLater(() => move.execute({ from: 'X', to: 'c' }), 'diagram-id', 'Not a diagram id: X', { id: 'X' });
  await refusedLater(() => move.execute({ from: 'x', to: 'c' }), 'file-missing', 'No such file: architecture/diagrams/x.json', { path: 'architecture/diagrams/x.json' });
  assert.deepEqual(calls, []);
  await move.execute({ from: 'a', to: 'c' });
  assert.deepEqual(calls, [{ kind: 'diagram', moves: [{ from: 'a', to: 'c' }] }]);
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/b.json', 'architecture/diagrams/c.json', 'architecture/diagrams/c.svg']);
});

test('every image of the diagrams is made again, and counted', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/a.json': JSON.stringify({ id: 'a', title: 'A' }), 'architecture/diagrams/a.svg': 'stale' });
  const toolkit = new MemoryToolkitFiles({});
  const redraw = new RedrawDiagramsUseCase({ files, toolkit, clock, listDiagrams: new ListDiagramsUseCase({ files, toolkit, clock }) });
  assert.equal(await redraw.execute(), 1);
  assert.equal((files.files.get('architecture/diagrams/a.svg') as string).startsWith('<svg'), true);
});
