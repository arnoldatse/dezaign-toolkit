// The use case of `npm run migrate` on the in-memory design (behavior of migrate.mjs of 0.1.x; also compared once with the real command
// on a copy of tests/fixtures/designs/old-layout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MigrateDesignUseCase } from '../../dist/toolkit/tools/app/migrate/use-cases.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';

const pathsOf = (files: MemoryDesignFiles) => [...files.files.keys()].sort();
const TSCONFIG_LINE = 'If this project has a tsconfig.json that covers the design folder, add that folder to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';
const MOVED_LINE = 'Then: npm run check, and commit the move (git sees it as renames).';
const CHANGE_LINE = 'Then: run the check command, and commit the change.';
/** What a result says of the texts when there is nothing to convert. */
const NO_TEXTS = { converted: [], problems: [], failed: false };
const ENGLISH = '{"languages":["en"],"defaultLanguage":"en"}';

/** A design that records the moves and the folders made, in call order. */
function recorded(contents: Record<string, string>) {
  const files = new MemoryDesignFiles(contents);
  const calls: string[] = [];
  for (const name of ['makeFolder', 'move', 'removeFolder'] as const) {
    const real = files[name].bind(files) as (...args: string[]) => Promise<void>;
    files[name] = async (...args: string[]) => {
      calls.push(`${name} ${args.join(' -> ')}`);
      return real(...args);
    };
  }
  return { files, calls };
}

test('the old layout moves into ui/, kind by kind, and the old screenshots folder goes once only its .gitkeep is left', async () => {
  const { files, calls } = recorded({
    'design.json': ENGLISH,
    'comments.json': '[]',
    'pages/home/page.md': 'home',
    'components/button/page.md': 'button',
    'tokens/tokens.css': ':root{}',
    'i18n/en.json': '{"home.title":"Home"}',
    'DECISIONS.md': 'decisions',
    'screenshots/.gitkeep': '',
    'screenshots/pages/home.png': 'png',
    'screenshots/wireframes/w.png': 'png',
    'screenshots/diagrams/d.png': 'png',
  });
  const result = await new MigrateDesignUseCase({ files }).execute();
  assert.deepEqual(result, {
    moved: ['pages', 'components', 'tokens', 'i18n', 'DECISIONS.md', 'screenshots/pages → ui/screenshots/pages', 'screenshots/wireframes → ui/screenshots/wireframes', 'screenshots/diagrams → architecture/screenshots/diagrams'],
    skipped: [],
    ...NO_TEXTS,
    converted: ['ui/i18n/en.json'],
    lines: [
      'Moved: pages, components, tokens, i18n, DECISIONS.md, screenshots/pages → ui/screenshots/pages, screenshots/wireframes → ui/screenshots/wireframes, screenshots/diagrams → architecture/screenshots/diagrams',
      'Converted to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json',
      TSCONFIG_LINE,
      CHANGE_LINE,
    ],
  });
  assert.deepEqual(pathsOf(files), [
    'architecture/screenshots/diagrams/d.png',
    'comments.json',
    'design.json',
    'ui/DECISIONS.md',
    'ui/components/button/page.md',
    'ui/i18n/en.ts',
    'ui/i18n/keys.ts',
    'ui/pages/home/page.md',
    'ui/screenshots/pages/home.png',
    'ui/screenshots/wireframes/w.png',
    'ui/tokens/tokens.css',
  ]);
  // the folder of each target is made first, the old folder goes last
  assert.deepEqual(calls, [
    'makeFolder ui', 'move pages -> ui/pages',
    'makeFolder ui', 'move components -> ui/components',
    'makeFolder ui', 'move tokens -> ui/tokens',
    'makeFolder ui', 'move i18n -> ui/i18n',
    'makeFolder ui', 'move DECISIONS.md -> ui/DECISIONS.md',
    'makeFolder ui/screenshots', 'move screenshots/pages -> ui/screenshots/pages',
    'makeFolder ui/screenshots', 'move screenshots/wireframes -> ui/screenshots/wireframes',
    'makeFolder architecture/screenshots', 'move screenshots/diagrams -> architecture/screenshots/diagrams',
    'makeFolder ui/i18n', 'makeFolder ui/i18n',
    'removeFolder screenshots',
  ]);
});

test('what is already in its new place stays where it was and is said; a second run moves nothing', async () => {
  const { files, calls } = recorded({
    'pages/old.md': 'old',
    'ui/pages/new.md': 'new',
    'screenshots/pages/a.png': 'a',
    'ui/screenshots/pages/b.png': 'b',
    'screenshots/spec/s.png': 's',
  });
  const result = await new MigrateDesignUseCase({ files }).execute();
  assert.deepEqual(result, {
    moved: ['screenshots/spec → ui/screenshots/spec'],
    skipped: ['pages', 'screenshots/pages'],
    ...NO_TEXTS,
    lines: [
      'Moved: screenshots/spec → ui/screenshots/spec',
      'Left in place (already in their new place, merge them by hand): pages, screenshots/pages',
      MOVED_LINE,
    ],
  });
  assert.deepEqual(calls, ['makeFolder ui/screenshots', 'move screenshots/spec -> ui/screenshots/spec']);
  assert.deepEqual(pathsOf(files), ['pages/old.md', 'screenshots/pages/a.png', 'ui/pages/new.md', 'ui/screenshots/pages/b.png', 'ui/screenshots/spec/s.png']);
  // the second run: the moved one is not at the old place any more, the skipped ones still are
  const again = await new MigrateDesignUseCase({ files }).execute();
  assert.deepEqual(again, { moved: [], skipped: ['pages', 'screenshots/pages'], ...NO_TEXTS, lines: ['Left in place (already in their new place, merge them by hand): pages, screenshots/pages'] });
});

test('a design already in the current layout has nothing to move and is left as it is', async () => {
  const { files, calls } = recorded({ 'design.json': '{}', 'ui/pages/home/page.md': 'home', 'architecture/diagrams/d.json': '{}' });
  const before = pathsOf(files);
  assert.deepEqual(await new MigrateDesignUseCase({ files }).execute(), { moved: [], skipped: [], ...NO_TEXTS, lines: ['Nothing to move: the design is already in the current layout.'] });
  assert.deepEqual(calls, []);
  assert.deepEqual(pathsOf(files), before);
});

test('the old screenshots folder stays while it holds anything but its .gitkeep, and goes alone when only its .gitkeep is left', async () => {
  const kept = recorded({ 'screenshots/.gitkeep': '', 'screenshots/notes.txt': 'n' });
  assert.deepEqual(await new MigrateDesignUseCase({ files: kept.files }).execute(), { moved: [], skipped: [], ...NO_TEXTS, lines: ['Nothing to move: the design is already in the current layout.'] });
  assert.deepEqual(kept.calls, []);
  assert.deepEqual(pathsOf(kept.files), ['screenshots/.gitkeep', 'screenshots/notes.txt']);

  const alone = recorded({ 'screenshots/.gitkeep': '' });
  assert.deepEqual(await new MigrateDesignUseCase({ files: alone.files }).execute(), { moved: [], skipped: [], ...NO_TEXTS, lines: ['Nothing to move: the design is already in the current layout.'] });
  assert.deepEqual(alone.calls, ['removeFolder screenshots']);
  assert.deepEqual(pathsOf(alone.files), []);

  // an empty one too (nothing but its .gitkeep is true of it)
  const empty = recorded({});
  await empty.files.makeFolder('screenshots');
  empty.calls.length = 0;
  await new MigrateDesignUseCase({ files: empty.files }).execute();
  assert.deepEqual(empty.calls, ['removeFolder screenshots']);
});

test('a file named like the old screenshots folder is left alone (0.1.x crashed reading it as a folder)', async () => {
  const { files, calls } = recorded({ screenshots: 'a file' });
  assert.deepEqual(await new MigrateDesignUseCase({ files }).execute(), { moved: [], skipped: [], ...NO_TEXTS, lines: ['Nothing to move: the design is already in the current layout.'] });
  assert.deepEqual(calls, []);
  assert.deepEqual(pathsOf(files), ['screenshots']);
});

test('what the file system refuses stays refused: a move whose folder cannot be made rejects and nothing after it is done', async () => {
  const { files, calls } = recorded({ 'pages/home.md': 'h', 'tokens/t.css': 't' });
  files.makeFolder = async () => {
    throw new Error('EEXIST: file already exists, mkdir ui');
  };
  await assert.rejects(new MigrateDesignUseCase({ files }).execute(), { message: 'EEXIST: file already exists, mkdir ui' });
  assert.deepEqual(calls, []);
  assert.deepEqual(pathsOf(files), ['pages/home.md', 'tokens/t.css']);
});

const contentsOf = (files: MemoryDesignFiles) => [...files.files.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
const DRY = 'Dry run: nothing changed.';
const REMOVE = 'Would remove: screenshots (nothing left in it)';

test('a dry run says what would move and go and changes nothing; the run that follows does just that', async () => {
  const { files, calls } = recorded({
    'design.json': '{}',
    'pages/home/page.md': 'home',
    'tokens/tokens.css': ':root{}',
    'screenshots/.gitkeep': '',
    'screenshots/pages/home.png': 'png',
    'screenshots/diagrams/d.png': 'png',
  });
  const before = contentsOf(files);
  const useCase = new MigrateDesignUseCase({ files });
  const preview = await useCase.execute({ dryRun: true });
  assert.deepEqual(preview, {
    moved: ['pages', 'tokens', 'screenshots/pages → ui/screenshots/pages', 'screenshots/diagrams → architecture/screenshots/diagrams'],
    skipped: [],
    ...NO_TEXTS,
    lines: ['Would move: pages, tokens, screenshots/pages → ui/screenshots/pages, screenshots/diagrams → architecture/screenshots/diagrams', REMOVE, DRY],
  });
  assert.deepEqual(calls, []);
  assert.deepEqual(files.writes, []);
  assert.deepEqual(contentsOf(files), before);
  const run = await useCase.execute();
  assert.deepEqual([run.moved, run.skipped], [['pages', 'tokens', 'screenshots/pages → ui/screenshots/pages', 'screenshots/diagrams → architecture/screenshots/diagrams'], []]);
  assert.equal(calls.at(-1), 'removeFolder screenshots');
});

test('a dry run: a place taken, a current layout, a folder left with .gitkeep only or with a kind that stays', async () => {
  const cases: [Record<string, string>, string[], string[], string[]][] = [
    [{ 'pages/a.md': 'a', 'ui/pages/b.md': 'b' }, [], ['pages'], ['Would stay in place (already in their new place, merge them by hand): pages', DRY]],
    [{ 'ui/pages/b.md': 'b' }, [], [], ['Nothing to move: the design is already in the current layout.', DRY]],
    [{ 'screenshots/.gitkeep': '' }, [], [], ['Nothing to move: the design is already in the current layout.', REMOVE, DRY]],
    [{ 'screenshots/spec/s.png': 's', 'ui/screenshots/spec/t.png': 't' }, [], ['screenshots/spec'], ['Would stay in place (already in their new place, merge them by hand): screenshots/spec', DRY]],
    [{ screenshots: 'a file' }, [], [], ['Nothing to move: the design is already in the current layout.', DRY]],
  ];
  assert.equal(cases.length, 5);
  for (const [contents, moved, skipped, lines] of cases) {
    const { files, calls } = recorded(contents);
    const before = contentsOf(files);
    assert.deepEqual(await new MigrateDesignUseCase({ files }).execute({ dryRun: true }), { moved, skipped, ...NO_TEXTS, lines });
    assert.deepEqual(calls, []);
    assert.deepEqual(contentsOf(files), before);
  }
});

test("a dry run from npm's option says how to migrate", async () => {
  const { files, calls } = recorded({ 'pages/a.md': 'a' });
  const { lines } = await new MigrateDesignUseCase({ files }).execute({ dryRun: true, fromNpm: true });
  assert.deepEqual(lines, ['Would move: pages', "Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)"]);
  assert.deepEqual(calls, []);
});

test('a picture that arrives during the moves is not removed with the old screenshots folder', async () => {
  const { files, calls } = recorded({ 'screenshots/.gitkeep': '', 'screenshots/pages/a.png': 'a' });
  const move = files.move;
  files.move = async (from, to) => {
    await move(from, to);
    await files.makeFolder('screenshots/pages');
    await files.write('screenshots/pages/x.png', 'x');
  };
  await new MigrateDesignUseCase({ files }).execute();
  assert.deepEqual(calls.filter((call) => call.startsWith('removeFolder')), []);
  assert.deepEqual(pathsOf(files), ['screenshots/.gitkeep', 'screenshots/pages/x.png', 'ui/screenshots/pages/a.png']);
});
