// The use cases of the wireframes, on the in-memory design (behavior of the wireframes store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeleteWireframeUseCase, ListWireframesUseCase, MoveWireframeUseCase, ReadWireframeUseCase, RedrawWireframesUseCase, SaveWireframeUseCase } from '../../dist/toolkit/tools/app/wireframes/use-cases.mjs';
import { RelinkEmbedsUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { FixedClock, MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';

const clock = new FixedClock();
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const contents = (files: MemoryDesignFiles) => Object.fromEntries(files.files);
/** The wireframe "m/a" as saved on the day of the clock, and its image. */
const SAVED = { id: 'm/a', title: 'A', page: null, width: 240, height: 240, note: '', elements: [], updated: '2031-03-04' };
const svgOf = (title: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="318" viewBox="0 0 360 318">
<title>Wireframe: ${title}</title>
<rect width="360" height="318" fill="#f6f7f9"/>
<rect width="240" height="240" fill="#ffffff" stroke="#d5d8de"/>


<line x1="0" y1="248" x2="360" y2="248" stroke="#d5d8de"/>
<text x="24" y="279" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="15" font-weight="700" fill="#2b2f36" text-anchor="start"><tspan x="24" dy="0">${title} · 240 × 240</tspan></text>
</svg>
`;

test('the list: every wireframe that can be read, by id, with what the list shows of it', async () => {
  const home = { id: 'home', title: 'Home', page: 'home', width: 375, height: 812, note: 'the screen', elements: [{ id: 'e1', type: 'box', x: 0, y: 0, w: 40, h: 40, note: 'nav' }, { id: 'e2', type: 'text', x: 0, y: 60, w: 40, h: 40 }], updated: '2026-11-02' };
  // m/a inserted before home (the fake lists in insertion order): the list is in the order of the sorted ids
  const files = new MemoryDesignFiles({
    'ui/wireframes/m/a.json': JSON.stringify({ id: 'm/a' }),
    'ui/wireframes/home.json': JSON.stringify(home),
    'ui/wireframes/home.svg': '<svg/>',
    'ui/wireframes/broken.json': 'not json',
    'ui/wireframes/Bad.json': JSON.stringify({ id: 'home' }),
  });
  assert.deepEqual(await new ListWireframesUseCase({ files, clock }).execute(), [
    { id: 'home', title: 'Home', page: 'home', width: 375, height: 812, elements: 2, notes: 2, updated: '2026-11-02' },
    { id: 'm/a', title: 'm/a', page: null, width: 240, height: 240, elements: 0, notes: 0, updated: '2031-03-04' },
  ]);
  assert.deepEqual(await new ListWireframesUseCase({ files: new MemoryDesignFiles(), clock }).execute(), []);
});

test('the list leaves out a wireframe it cannot read, but a defect (a TypeError) is thrown, not swallowed', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': '{"id":"a"}', 'ui/wireframes/b.json': '{"id":"b"}' });
  const read = files.read.bind(files);
  files.read = async (path) => {
    if (path === 'ui/wireframes/b.json') throw new TypeError('defect');
    return read(path);
  };
  await assert.rejects(() => new ListWireframesUseCase({ files, clock }).execute(), { name: 'TypeError', message: 'defect' });
});

test('a wireframe is read normalized (no date: the day of the clock); a bad id is refused, a missing one is file-missing', async () => {
  const read = new ReadWireframeUseCase({ files: new MemoryDesignFiles({ 'ui/wireframes/m/a.json': '{"id":"m/a","title":"A","width":10,"height":240}' }), clock });
  assert.deepEqual(await read.execute({ id: 'm/a' }), SAVED);
  await refusedLater(() => read.execute({ id: 'Bad' }), 'wireframe-id', 'Not a wireframe id: Bad', { id: 'Bad' });
  await refusedLater(() => read.execute({ id: 'nope' }), 'file-missing', 'No such file: ui/wireframes/nope.json', { path: 'ui/wireframes/nope.json' });
});

test('saving writes the JSON (dated by the clock) and the image, makes the folder and removes its .gitkeep', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/m/.gitkeep': '' });
  assert.deepEqual(await new SaveWireframeUseCase({ files, clock }).execute({ id: 'm/a', title: 'A', updated: '2020-01-01' }), SAVED);
  assert.deepEqual(contents(files), { 'ui/wireframes/m/a.json': json(SAVED), 'ui/wireframes/m/a.svg': svgOf('A') });
  const other = new MemoryDesignFiles();
  await new SaveWireframeUseCase({ files: other, clock }).execute({ id: 'n/b/c', title: 'C' });
  assert.deepEqual(Object.keys(contents(other)), ['ui/wireframes/n/b/c.json', 'ui/wireframes/n/b/c.svg']);
});

test('a wireframe that is not valid is refused with the plain error of lib/core (unchanged), nothing written', async () => {
  const files = new MemoryDesignFiles();
  await assert.rejects(() => new SaveWireframeUseCase({ files, clock }).execute({ id: 'Bad' }), { name: 'Error', message: 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): Bad' });
  // @ts-expect-error: no wireframe at all is given
  await assert.rejects(() => new SaveWireframeUseCase({ files, clock }).execute(undefined), { name: 'Error', message: 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): ' });
  assert.deepEqual(contents(files), {});
});

test('deleting removes the JSON and the image; the folder left empty keeps a .gitkeep, the wireframes folder none', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/m/a.json': '{}', 'ui/wireframes/m/a.svg': '', 'ui/wireframes/b.json': '{}', 'ui/wireframes/b.svg': '' });
  const del = new DeleteWireframeUseCase({ files });
  assert.deepEqual(await del.execute({ id: 'm/a' }), { id: 'm/a' });
  assert.deepEqual(await del.execute({ id: 'b' }), { id: 'b' });
  assert.deepEqual(await del.execute({ id: 'gone' }), { id: 'gone' });
  assert.deepEqual(contents(files), { 'ui/wireframes/m/.gitkeep': '' });
  await refusedLater(() => del.execute({ id: '../x' }), 'wireframe-id', 'Not a wireframe id: ../x', { id: '../x' });
});

test('deleting the only wireframe of the wireframes folder leaves it empty: no .gitkeep there', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/b.json': '{}', 'ui/wireframes/b.svg': '' });
  assert.deepEqual(await new DeleteWireframeUseCase({ files }).execute({ id: 'b' }), { id: 'b' });
  assert.deepEqual(contents(files), {});
  assert.equal(await files.kind('ui/wireframes'), 'folder');
});

test('deleting a wireframe inside a folder that does not exist does nothing and writes nothing', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/b.json': '{}' });
  assert.deepEqual(await new DeleteWireframeUseCase({ files }).execute({ id: 'nope/gone' }), { id: 'nope/gone' });
  assert.deepEqual(contents(files), { 'ui/wireframes/b.json': '{}' });
  assert.deepEqual(files.writes, []);
});

test('deleting a wireframe whose JSON path is a folder (x.json holds a.json) is refused by removeFile: the folder, its content and the image stay, nothing is written', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/x.json/a.json': '{}', 'ui/wireframes/x.svg': 'svg' });
  await assert.rejects(() => new DeleteWireframeUseCase({ files }).execute({ id: 'x' }), { name: 'Error', message: "EISDIR: illegal operation on a directory, rm 'ui/wireframes/x.json'" });
  assert.deepEqual(contents(files), { 'ui/wireframes/x.json/a.json': '{}', 'ui/wireframes/x.svg': 'svg' });
  assert.equal(await files.kind('ui/wireframes/x.json'), 'folder');
  assert.deepEqual(files.writes, []);
});

test('the image is made again from the JSON as it is on disk; the JSON is not written', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/m/a.json': '{"id":"m/a","title":"Hand"}' });
  const listWireframes = new ListWireframesUseCase({ files, clock });
  assert.equal(await new RedrawWireframesUseCase({ files, clock, listWireframes }).execute(), 1);
  assert.deepEqual(contents(files), { 'ui/wireframes/m/a.json': '{"id":"m/a","title":"Hand"}', 'ui/wireframes/m/a.svg': svgOf('Hand') });
});

test('a move takes the JSON and the image to the new id, keeps the folder it leaves and relinks the documents', async () => {
  const files = new MemoryDesignFiles({
    'ui/wireframes/old/a.json': json({ ...SAVED, id: 'old/a', updated: '2020-01-01' }),
    'ui/wireframes/old/a.svg': 'old',
    'ui/wireframes/m/.gitkeep': '',
    'documents/d.md': '![Wireframe: A](../ui/wireframes/old/a.svg "dezaign:wireframe/old/a")\n',
  });
  const move = new MoveWireframeUseCase({ files, clock, relinkEmbeds: new RelinkEmbedsUseCase({ files }) });
  assert.deepEqual(await move.execute({ from: 'old/a', to: 'm/a' }), SAVED);
  assert.deepEqual(contents(files), {
    'ui/wireframes/m/a.json': json(SAVED),
    'ui/wireframes/m/a.svg': svgOf('A'),
    'ui/wireframes/old/.gitkeep': '',
    'documents/d.md': '![Wireframe: A](../ui/wireframes/m/a.svg "dezaign:wireframe/m/a")\n',
  });
});

test('a move from the wireframes folder itself into a sub-folder of it leaves only the moved JSON and image (no .gitkeep anywhere)', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': json({ ...SAVED, id: 'a', title: 'A' }), 'ui/wireframes/a.svg': 'old' });
  await new MoveWireframeUseCase({ files, clock, relinkEmbeds: new RelinkEmbedsUseCase({ files }) }).execute({ from: 'a', to: 'm/a' });
  assert.deepEqual(contents(files), { 'ui/wireframes/m/a.json': json(SAVED), 'ui/wireframes/m/a.svg': svgOf('A') });
});

test('a move checks the new id first, then refuses a taken one, then needs the old one; the documents follow only a done move', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': json({ ...SAVED, id: 'a' }), 'ui/wireframes/b.json': json({ ...SAVED, id: 'b' }) });
  const calls: unknown[] = [];
  const move = new MoveWireframeUseCase({ files, clock, relinkEmbeds: { plan: async (input: unknown) => input, execute: async ({ writes }: { writes: unknown }) => calls.push(writes) } as unknown as RelinkEmbedsUseCase }); // a fake that only records, with its own shapes
  await refusedLater(() => move.execute({ from: 'Bad', to: 'Nope' }), 'wireframe-id', 'Not a wireframe id: Nope', { id: 'Nope' });
  await refusedLater(() => move.execute({ from: 'Bad', to: 'b' }), 'wireframe-exists', 'b already exists', { id: 'b' });
  await refusedLater(() => move.execute({ from: 'Bad', to: 'c' }), 'wireframe-id', 'Not a wireframe id: Bad', { id: 'Bad' });
  await refusedLater(() => move.execute({ from: 'x', to: 'c' }), 'file-missing', 'No such file: ui/wireframes/x.json', { path: 'ui/wireframes/x.json' });
  assert.deepEqual(calls, []);
  await move.execute({ from: 'a', to: 'c' });
  assert.deepEqual(calls, [{ kind: 'wireframe', moves: [{ from: 'a', to: 'c' }] }]);
  assert.deepEqual(Object.keys(contents(files)), ['ui/wireframes/b.json', 'ui/wireframes/c.json', 'ui/wireframes/c.svg']);
});

test('every image of the wireframes is made again, and counted', async () => {
  const files = new MemoryDesignFiles({ 'ui/wireframes/a.json': JSON.stringify({ id: 'a', title: 'A' }), 'ui/wireframes/m/b.json': JSON.stringify({ id: 'm/b', title: 'B' }), 'ui/wireframes/a.svg': 'stale' });
  const redraw = new RedrawWireframesUseCase({ files, clock, listWireframes: new ListWireframesUseCase({ files, clock }) });
  assert.equal(await redraw.execute(), 2);
  assert.equal((files.files.get('ui/wireframes/a.svg') as string).startsWith('<svg'), true);
  assert.equal(files.files.has('ui/wireframes/m/b.svg'), true);
});
