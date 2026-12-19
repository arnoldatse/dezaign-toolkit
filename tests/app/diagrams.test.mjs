// The use cases of the architecture diagrams and their shapes, on the in-memory design and toolkit (behavior of the diagrams store
// of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeleteDiagramUseCase, ListDiagramsUseCase, ListShapesUseCase, MoveDiagramUseCase, ReadDiagramUseCase, SaveDiagramUseCase, WriteDiagramSvgUseCase } from '../../toolkit/tools/app/diagrams/use-cases.mjs';
import { RelinkEmbedsUseCase } from '../../toolkit/tools/app/documents/use-cases.mjs';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mjs';
import { refusedLater } from './helpers/refused.mjs';

const clock = new FixedClock();
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const contents = (files) => Object.fromEntries(files.files);
const pathsOf = (files) => [...files.files.keys()].sort();
const RECT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80" data-label="Box"><title>Box</title><rect/></svg>';
const NOTE = '<svg viewBox="0 0 10 10" data-note="true" data-zone="true" data-text="top" data-fit="contain"><circle/></svg>';
const toolkit = () => new MemoryToolkitFiles({ 'shapes/rect.svg': RECT, 'shapes/note.svg': NOTE });
/** The diagram "b/p" as saved on the day of the clock. */
const SAVED = { id: 'b/p', title: 'P', note: '', width: 320, height: 240, nodes: [], links: [], updated: '2026-12-18' };
/** The lines of the image of an empty diagram titled `title`, but the third (its style sheet, pinned by tests/core). */
const svgLines = (title) => [
  '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="318" viewBox="0 0 480 318">',
  `<title>Diagram: ${title}</title>`,
  '<rect width="480" height="318" fill="#f6f7f9"/>',
  '<rect width="320" height="240" fill="#ffffff" stroke="#d5d8de"/>',
  '',
  '',
  '',
  '',
  '<line x1="0" y1="248" x2="480" y2="248" stroke="#d5d8de"/>',
  `<text x="24" y="279.0" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="15" font-weight="700" fill="#2b2f36" text-anchor="start"><tspan x="24" dy="0">${title} · 0 elements, 0 links</tspan></text>`,
  '</svg>',
  '',
];
const linesOf = (svg) => svg.split('\n').filter((line, index) => index !== 2);

test('the shapes: the toolkit ones, then the project ones (which replace a base one of the same id); bad ones are reported', async () => {
  const files = new MemoryDesignFiles({ 'architecture/shapes/rect.svg': RECT.replace('"Box"', '"Mine"'), 'architecture/shapes/Big.svg': RECT, 'architecture/shapes/dir.svg/x': '' });
  const errors = [];
  const shapes = await new ListShapesUseCase({ files, toolkit: new MemoryToolkitFiles({ 'shapes/rect.svg': RECT, 'shapes/note.svg': NOTE, 'shapes/broken.svg': '<svg>', 'shapes/read.md': '' }) }).execute({ errors });
  assert.deepEqual([...shapes], [
    ['note', { id: 'note', label: 'note', title: 'note', viewBox: '0 0 10 10', text: 'top', fit: 'contain', zone: true, note: true, inner: '<circle/>', source: 'toolkit' }],
    ['rect', { id: 'rect', label: 'Mine', title: 'Box', viewBox: '0 0 160 80', text: 'inside', fit: 'stretch', zone: false, note: false, inner: '<rect/>', source: 'project' }],
  ]);
  assert.deepEqual(errors, [
    'toolkit/shapes/broken.svg: a viewBox is needed ("0 0 160 80")',
    'architecture/shapes/Big.svg: the name must be kebab-case',
    'architecture/shapes/No such file: architecture/shapes/dir.svg',
  ]);
  assert.deepEqual([...(await new ListShapesUseCase({ files: new MemoryDesignFiles(), toolkit: new MemoryToolkitFiles() }).execute())], []);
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
    { id: 'b/p', title: 'b/p', nodes: 0, links: 0, notes: 0, updated: '2026-12-18' },
    { id: 'overview', title: 'Overview', nodes: 2, links: 1, notes: 3, updated: '2026-11-02' },
  ]);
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
  assert.deepEqual(linesOf(files.files.get('architecture/diagrams/b/p.svg')), svgLines('P'));
});

test('a diagram with a shape that does not exist is refused with the plain error of lib/core (unchanged)', async () => {
  const files = new MemoryDesignFiles();
  await assert.rejects(() => new SaveDiagramUseCase({ files, toolkit: toolkit(), clock }).execute({ id: 'b/p', nodes: [{ shape: 'star' }] }), { name: 'Error', message: 'Unknown shape: star (one of note, rect)' });
  assert.deepEqual(contents(files), {});
});

test('deleting removes the JSON and the image; the folder left empty keeps a .gitkeep, the diagrams folder none', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/b/p.json': '{}', 'architecture/diagrams/b/p.svg': '', 'architecture/diagrams/o.json': '{}' });
  const del = new DeleteDiagramUseCase({ files });
  assert.deepEqual(await del.execute({ id: 'b/p' }), { id: 'b/p' });
  assert.deepEqual(await del.execute({ id: 'o' }), { id: 'o' });
  assert.deepEqual(contents(files), { 'architecture/diagrams/b/.gitkeep': '' });
  await refusedLater(() => del.execute({ id: 'b/' }), 'diagram-id', 'Not a diagram id: b/', { id: 'b/' });
});

test('the image is made again from the JSON as it is on disk; the JSON is not written', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/b/p.json': '{"id":"b/p","title":"Hand"}' });
  assert.deepEqual(await new WriteDiagramSvgUseCase({ files, toolkit: toolkit(), clock }).execute({ id: 'b/p' }), { ...SAVED, title: 'Hand' });
  assert.equal(files.files.get('architecture/diagrams/b/p.json'), '{"id":"b/p","title":"Hand"}');
  assert.deepEqual(linesOf(files.files.get('architecture/diagrams/b/p.svg')), svgLines('Hand'));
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

test('a move checks the new id first, then refuses a taken one, then needs the old one; the documents follow only a done move', async () => {
  const files = new MemoryDesignFiles({ 'architecture/diagrams/a.json': json({ ...SAVED, id: 'a' }), 'architecture/diagrams/b.json': '{}' });
  const calls = [];
  const move = new MoveDiagramUseCase({ files, toolkit: toolkit(), clock, relinkEmbeds: { execute: async (input) => calls.push(input) } });
  await refusedLater(() => move.execute({ from: 'X', to: 'Y' }), 'diagram-id', 'Not a diagram id: Y', { id: 'Y' });
  await refusedLater(() => move.execute({ from: 'X', to: 'b' }), 'diagram-exists', 'b already exists', { id: 'b' });
  await refusedLater(() => move.execute({ from: 'X', to: 'c' }), 'diagram-id', 'Not a diagram id: X', { id: 'X' });
  await refusedLater(() => move.execute({ from: 'x', to: 'c' }), 'file-missing', 'No such file: architecture/diagrams/x.json', { path: 'architecture/diagrams/x.json' });
  assert.deepEqual(calls, []);
  await move.execute({ from: 'a', to: 'c' });
  assert.deepEqual(calls, [{ kind: 'diagram', from: 'a', to: 'c' }]);
  assert.deepEqual(pathsOf(files), ['architecture/diagrams/b.json', 'architecture/diagrams/c.json', 'architecture/diagrams/c.svg']);
});
