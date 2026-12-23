// What the in-memory fakes refuse, as their ports do (CR-16): a fake that gives more than its port would let a use case pass its tests
// and fail with the adapter. One test per refusal, until the contract suites of unit 3a run the same checks on the adapters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeAnchorBrowser } from './helpers/fake-browser.mts';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { MemoryProjectFiles, MemoryTempFolders } from './helpers/memory-project-files.mts';

test('a closed browser session of the anchors check refuses to open another page', async () => {
  const events: string[] = [];
  const session = await new FakeAnchorBrowser(events).launch();
  await session.close();
  await assert.rejects(() => session.openPage('http://localhost/a'), { message: 'the browser is closed' });
  assert.deepEqual(events, ['browser launch', 'browser close']);
});

test('a folder made below a file is refused with ENOTDIR, as mkdir -p does', async () => {
  const files = new MemoryProjectFiles({ 'a/b': 'text' });
  await assert.rejects(() => files.makeFolder('a/b/c'), { message: "ENOTDIR: not a directory, mkdir 'a/b/c'" });
  await assert.rejects(() => files.makeFolder('a/b'), { message: "EEXIST: file already exists, mkdir 'a/b'" });
  assert.deepEqual([files.paths(), [...files.folders].sort()], [['a/b'], ['', 'a']]);
  await files.makeFolder('a/d/e');
  assert.deepEqual([...files.folders].sort(), ['', 'a', 'a/d', 'a/d/e']);
});

test('a design folder made below a file is refused with ENOTDIR too', async () => {
  const files = new MemoryDesignFiles({ 'a/b': 'text' });
  await assert.rejects(() => files.makeFolder('a/b/c'), { message: "ENOTDIR: not a directory, mkdir 'a/b/c'" });
  await assert.rejects(() => files.makeFolder('a/b'), { message: "EEXIST: file already exists, mkdir 'a/b'" });
  await files.makeFolder('a/d/e');
  assert.equal([...files.folders].includes('a/d/e'), true);
});

test('a temporary folder that was removed holds nothing and refuses every later call', async () => {
  const folders = new MemoryTempFolders();
  const work = await folders.make('x-');
  await work.files.makeFolder('clone');
  await work.files.write('clone/a.txt', 'a');
  await work.remove();
  // one folder was made, hence the `!`
  assert.deepEqual([folders.made[0]!.removed, work.files.paths()], [true, []]);
  const gone = "(the folder was removed)";
  for (const [name, call] of [
    ['read', () => work.files.read('clone/a.txt')],
    ['readBytes', () => work.files.readBytes('clone/a.txt')],
    ['write', () => work.files.write('clone/a.txt', 'b')],
    ['writeBytes', () => work.files.writeBytes('a.txt', new Uint8Array())],
    ['makeFolder', () => work.files.makeFolder('clone')],
    ['list', () => work.files.list('')],
    ['kind', () => work.files.kind('clone')],
    ['removeFile', () => work.files.removeFile('a.txt')],
    ['removeFolder', () => work.files.removeFolder('clone')],
    ['move', () => work.files.move('a', 'b')],
  ] as [name: string, call: () => Promise<unknown>][]) await assert.rejects(call, (error) => (error as Error).message.endsWith(gone), name);
});
