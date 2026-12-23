// Rules of `npm run migrate` (toolkit/tools/core/migration.mts): exact literals observed from 0.1.x, except the options,
// the dry run and `isEmptiedBy`, from DT-67 (plan 2026-12-22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refused } from './helpers/refused.mts';
import type { TextConversion } from '../../dist/toolkit/tools/core/migration.mjs';
import { OLD_LAYOUT, isOnlyGitkeep, migrationReport, planMigration, probedPaths, isEmptiedBy, migrateOptions, migrationPreview, placeNow, planTextConversion, designToConvert, isConverted } from '../../dist/toolkit/tools/core/migration.mjs';

// Each `!` below: the test builds or reads that element just above, so it is there.

test('what moves into ui/, frozen, and the old screenshots folder', () => {
  assert.deepEqual({ ...OLD_LAYOUT, uiEntries: [...OLD_LAYOUT.uiEntries], screenshotKinds: [...OLD_LAYOUT.screenshotKinds] }, { uiEntries: ['pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md'], screenshots: 'screenshots', pages: 'pages', screenshotKinds: ['pages', 'components', 'spec', 'wireframes', 'diagrams'] });
  assert.deepEqual([Object.isFrozen(OLD_LAYOUT), Object.isFrozen(OLD_LAYOUT.uiEntries), Object.isFrozen(OLD_LAYOUT.screenshotKinds)], [true, true, true]);
});

test('the paths the plan looks at: the old and new place of each entry, then of each kind of picture', () => {
  assert.deepEqual(probedPaths(), [
    'pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md',
    'ui/pages', 'ui/components', 'ui/tokens', 'ui/styles', 'ui/i18n', 'ui/spec', 'ui/wireframes', 'ui/changes', 'ui/DECISIONS.md',
    'screenshots/pages', 'ui/screenshots/pages',
    'screenshots/components', 'ui/screenshots/components',
    'screenshots/spec', 'ui/screenshots/spec',
    'screenshots/wireframes', 'ui/screenshots/wireframes',
    'screenshots/diagrams', 'architecture/screenshots/diagrams',
  ]);
});

test('an old design: every entry present moves, its pictures go to the part they show', () => {
  const present = new Set(['pages', 'DECISIONS.md', 'tokens', 'screenshots/pages', 'screenshots/diagrams']);
  assert.deepEqual(planMigration(present), {
    moves: [
      { from: 'pages', to: 'ui/pages', label: 'pages' },
      { from: 'tokens', to: 'ui/tokens', label: 'tokens' },
      { from: 'DECISIONS.md', to: 'ui/DECISIONS.md', label: 'DECISIONS.md' },
      { from: 'screenshots/pages', to: 'ui/screenshots/pages', label: 'screenshots/pages → ui/screenshots/pages' },
      { from: 'screenshots/diagrams', to: 'architecture/screenshots/diagrams', label: 'screenshots/diagrams → architecture/screenshots/diagrams' },
    ],
    skipped: [],
  });
});

test('a place already taken is left, an entry that is not there is ignored (both sides of each test)', () => {
  const present = new Set(['pages', 'ui/pages', 'components', 'ui/styles', 'screenshots/spec', 'ui/screenshots/spec', 'screenshots/wireframes', 'ui/screenshots/pages']);
  assert.deepEqual(planMigration(present), {
    moves: [
      { from: 'components', to: 'ui/components', label: 'components' },
      { from: 'screenshots/wireframes', to: 'ui/screenshots/wireframes', label: 'screenshots/wireframes → ui/screenshots/wireframes' },
    ],
    skipped: ['pages', 'screenshots/spec'],
  });
});

test('a design already migrated has nothing to move', () => {
  assert.deepEqual(planMigration(new Set(['ui/pages', 'ui/screenshots/pages', 'design.json'])), { moves: [], skipped: [] });
});

test('the old screenshots folder goes when nothing but .gitkeep is left, an empty one too', () => {
  assert.deepEqual([isOnlyGitkeep(['.gitkeep']), isOnlyGitkeep([]), isOnlyGitkeep(['.gitkeep', 'a.png']), isOnlyGitkeep(['pages'])], [true, true, false, false]);
});

test('the report: what moved, what stayed, or nothing; the last line only after a move', () => {
  assert.deepEqual(migrationReport(['pages', 'tokens'], []), ['Moved: pages, tokens', 'Then: npm run check, and commit the move (git sees it as renames).']);
  assert.deepEqual(migrationReport([], ['spec']), ['Left in place (already in their new place, merge them by hand): spec']);
  assert.deepEqual(migrationReport(['pages'], ['spec', 'i18n']), ['Moved: pages', 'Left in place (already in their new place, merge them by hand): spec, i18n', 'Then: npm run check, and commit the move (git sees it as renames).']);
  assert.deepEqual(migrationReport([], []), ['Nothing to move: the design is already in the current layout.']);
});

test('the only option is --dry-run, given once, twice or not at all', () => {
  assert.deepEqual([migrateOptions([], undefined), migrateOptions(['--dry-run'], undefined), migrateOptions(['--dry-run', '--dry-run'], undefined)], [
    { dryRun: false, fromNpm: false },
    { dryRun: true, fromNpm: false },
    { dryRun: true, fromNpm: false },
  ]);
});

test('every other word is refused, the first one named', () => {
  const refusals: [string[], string][] = [
    [['--dryrun'], '--dryrun'],
    [['--dry-run=true'], '--dry-run=true'],
    [['-n'], '-n'],
    [['--help'], '--help'],
    [['ui'], 'ui'],
    [[''], ''],
    [['--dry-run', 'x'], 'x'],
    [['x', 'y'], 'x'],
  ];
  assert.equal(refusals.length, 8);
  for (const [args, arg] of refusals) refused(() => migrateOptions(args, undefined), 'unknown-argument', `unknown argument "${arg}" (the only option is --dry-run)`, { arg });
});

test('npm_config_dry_run is off only when empty, false, 0 or null; any other value is a dry run', () => {
  const off = [undefined, '', 'false', '0', 'null'];
  const on = ['true', '1', 'yes', 'TRUE', 'False'];
  assert.deepEqual([off.length, on.length], [5, 5]);
  for (const value of off) assert.deepEqual(migrateOptions([], value), { dryRun: false, fromNpm: false });
  for (const value of on) assert.deepEqual(migrateOptions([], value), { dryRun: true, fromNpm: true });
});

test('--dry-run on the command line is a dry run whatever npm says, and an unknown word is refused', () => {
  assert.deepEqual(migrateOptions(['--dry-run'], 'false'), { dryRun: true, fromNpm: false });
  // given both ways, the command line wins: no word about npm
  assert.deepEqual(migrateOptions(['--dry-run'], 'true'), { dryRun: true, fromNpm: false });
  refused(() => migrateOptions(['--dryrun'], 'true'), 'unknown-argument', 'unknown argument "--dryrun" (the only option is --dry-run)', { arg: '--dryrun' });
});

test('the preview: what would move, stay and go, or nothing to move; always that nothing changed', () => {
  const preview = (moved: string[], skipped: string[], emptied: boolean) => migrationPreview({ moved, skipped, emptied, fromNpm: false });
  assert.deepEqual(preview(['pages', 'tokens'], [], false), ['Would move: pages, tokens', 'Dry run: nothing changed.']);
  assert.deepEqual(preview([], ['spec', 'i18n'], false), ['Would stay in place (already in their new place, merge them by hand): spec, i18n', 'Dry run: nothing changed.']);
  assert.deepEqual(preview(['pages'], ['spec'], true), [
    'Would move: pages',
    'Would stay in place (already in their new place, merge them by hand): spec',
    'Would remove: screenshots (nothing left in it)',
    'Dry run: nothing changed.',
  ]);
  assert.deepEqual(preview([], [], false), ['Nothing to move: the design is already in the current layout.', 'Dry run: nothing changed.']);
  assert.deepEqual(preview([], [], true), ['Nothing to move: the design is already in the current layout.', 'Would remove: screenshots (nothing left in it)', 'Dry run: nothing changed.']);
});

test('a dry run asked to npm says so and how to migrate', () => {
  assert.deepEqual(migrationPreview({ moved: ['pages'], skipped: [], emptied: false, fromNpm: true }), ['Would move: pages', "Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)"]);
});

test('the moves empty the old screenshots folder when they take all of it but .gitkeep', () => {
  const moves = [
    { from: 'screenshots/pages', to: 'ui/screenshots/pages', label: 'screenshots/pages → ui/screenshots/pages' },
    { from: 'screenshots/spec', to: 'ui/screenshots/spec', label: 'screenshots/spec → ui/screenshots/spec' },
  ];
  assert.deepEqual(
    [isEmptiedBy(moves, ['.gitkeep', 'pages', 'spec']), isEmptiedBy(moves, ['pages', 'spec', 'wireframes']), isEmptiedBy(moves, ['pages', 'a.png']), isEmptiedBy([], ['.gitkeep']), isEmptiedBy([], []), isEmptiedBy([], ['pages'])],
    [true, false, false, true, true, false],
  );
  // a move from the root of the design is not one from the screenshots folder
  assert.equal(isEmptiedBy([{ from: 'pages', to: 'ui/pages', label: 'pages' }], ['pages']), false);
});

test('a file is read where it is now: before its move, or where it stays', () => {
  const moves = [{ from: 'i18n', to: 'ui/i18n', label: 'i18n' }];
  assert.deepEqual(['ui/i18n/en.json', 'ui/i18n', 'ui/client/i18n/en.json', 'design.json'].map((path) => placeNow(moves, path)), ['i18n/en.json', 'i18n', 'ui/client/i18n/en.json', 'design.json']);
});

const space = (id: string, files: Record<string, string | null>, typed = false, kept: string[] = []) => ({ id, typed, files: new Map(Object.entries(files)), kept });
const plan = (spaces: ReturnType<typeof space>[], languages = ['en', 'fr'], defaultLanguage = 'en') => planTextConversion({ languages, defaultLanguage, spaces });

test('conversion: the languages then keys.ts, the order of the default language, the line endings of each file', () => {
  const result = plan([space('', { en: '{\r\n"b.b": "B",\r\n"a.a": "A"\r\n}', fr: '\uFEFF{"a.a": "a", "b.b": "b"}' }), space('client', { en: '{}', fr: '{}' })]) as TextConversion;
  assert.deepEqual(result.writes.map(({ path }) => path), ['ui/i18n/en.ts', 'ui/i18n/fr.ts', 'ui/i18n/keys.ts', 'ui/client/i18n/en.ts', 'ui/client/i18n/fr.ts', 'ui/client/i18n/keys.ts']);
  assert.equal(result.writes[0]!.text, "import type { StringsType } from './keys.js';\r\nconst en: StringsType = {\r\n  'b.b': 'B',\r\n  'a.a': 'A',\r\n};\r\nexport default en;\r\n");
  assert.equal(result.writes[1]!.text, "import type { StringsType } from './keys.js';\nconst fr: StringsType = {\n  'b.b': 'b',\n  'a.a': 'a',\n};\nexport default fr;\n");
  assert.equal(result.writes[2]!.text, "export const StringKeys = {\r\n  'b.b': 'b.b',\r\n  'a.a': 'a.a',\r\n} as const;\r\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\r\nexport type StringsType = Record<StringKeys, string>;\r\n");
  assert.deepEqual(result.removals, ['ui/i18n/en.json', 'ui/i18n/fr.json', 'ui/client/i18n/en.json', 'ui/client/i18n/fr.json']);
  assert.deepEqual(result.left, []);
});

test('conversion: languages with a region, an underscore or one letter', () => {
  const files = { 'pt-BR': '{"a.a":"A"}', 'es-419': '{"a.a":"A"}', en_US: '{"a.a":"A"}', e: '{"a.a":"A"}' };
  const result = plan([space('', files)], ['pt-BR', 'es-419', 'en_US', 'e'], 'pt-BR') as TextConversion;
  assert.deepEqual(result.writes.map(({ path }) => path), ['ui/i18n/pt-BR.ts', 'ui/i18n/es-419.ts', 'ui/i18n/en_US.ts', 'ui/i18n/e.ts', 'ui/i18n/keys.ts']);
  assert.deepEqual(result.writes.slice(0, 4).map(({ text }) => text.split('\n')[1]), ['const ptBR: StringsType = {', 'const es419: StringsType = {', 'const en_US: StringsType = {', 'const e: StringsType = {']);
});

test('conversion: a key named as a property every object has is missed like another', () => {
  assert.deepEqual(plan([space('', { en: '{"constructor":"A"}', fr: '{"toString":"B"}' })]), { problems: ['ui/i18n/fr.json: missing constructor', 'ui/i18n/fr.json: toString not in en.json'] });
});

test('conversion: a typed space, a space without texts and a language not in design.json are left as they are', () => {
  const result = plan([space('', {}, true, ['en']), space('s', { en: null, fr: null }), space('t', {}, false, ['de'])]);
  assert.deepEqual(result, { writes: [], removals: [], left: ['ui/i18n/en.json', 'ui/t/i18n/de.json'] });
  assert.deepEqual((plan([space('', { en: '{}', fr: '{}' }, false, ['de'])]) as TextConversion).left, ['ui/i18n/de.json']);
  // nothing to convert: the languages of design.json are not looked at
  assert.deepEqual(plan([], ['en'], 'zz'), { writes: [], removals: [], left: [] });
});

test('conversion: one problem anywhere converts nothing, and every one is said', () => {
  assert.deepEqual(plan([space('', { en: '{"a.a":"A"}', fr: '{"a.a":"A"}' }), space('a', { en: '{nope', fr: null }), space('b', { en: '[]', fr: 'null' }), space('c', { en: '{"a.a":1,"__proto__":"x"}', fr: '"t"' })]), {
    problems: [
      'ui/a/i18n/en.json: not valid JSON',
      'ui/a/i18n/fr.json: missing',
      'ui/b/i18n/en.json: not a set of texts',
      'ui/b/i18n/fr.json: not a set of texts',
      'ui/c/i18n/en.json: a.a is not a text',
      'ui/c/i18n/en.json: __proto__ cannot be a key',
      'ui/c/i18n/fr.json: not a set of texts',
    ],
  });
  assert.deepEqual(plan([space('', { en: '{"a.a":"A","b.b":"B"}', fr: '{"a.a":"A","c.c":"C"}' })]), { problems: ['ui/i18n/fr.json: missing b.b', 'ui/i18n/fr.json: c.c not in en.json'] });
});

test('conversion: a language that cannot name a file, or a default language that is none of them', () => {
  const spaces = [space('', { en: '{}' })];
  // @ts-expect-error: codes that are not texts
  assert.deepEqual(plan(spaces, ['en', 'Keys', '../x', 'en/x', null, 5, 'en', 'EN'], 'fr'), {
    problems: [
      'design.json: "Keys" cannot name a text file',
      'design.json: "../x" cannot name a text file',
      'design.json: "en/x" cannot name a text file',
      'design.json: "null" cannot name a text file',
      'design.json: "5" cannot name a text file',
      'design.json: the language "en" is there twice',
      'design.json: the language "EN" is there twice',
      'design.json: the default language fr is not one of the languages',
    ],
  });
});

const TSCONFIG_LINE = 'If this project has a tsconfig.json that covers the design folder, add that folder to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';
test('what the command says about the texts, in a dry run and after a run', () => {
  const converted = ['ui/i18n/en.json'];
  const problems = ['ui/i18n/fr.json: missing'];
  assert.deepEqual(migrationPreview({ moved: [], skipped: [], emptied: false, fromNpm: false, converted }), ['Nothing to move: the design is already in the current layout.', 'Would convert to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json', TSCONFIG_LINE, 'Dry run: nothing changed.']);
  assert.deepEqual(migrationPreview({ moved: ['i18n'], skipped: [], emptied: false, fromNpm: false, problems }), ['Would move: i18n', 'Texts that would not be converted (none would be):', '  ui/i18n/fr.json: missing', 'Dry run: nothing changed.']);
  assert.deepEqual(migrationReport(['i18n'], [], { converted }), ['Moved: i18n', 'Converted to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json', TSCONFIG_LINE, 'Then: run the check command, and commit the change.']);
  const left = ['ui/i18n/de.json', 'ui/s/i18n/en.json'];
  assert.deepEqual(migrationPreview({ moved: ['i18n'], skipped: [], emptied: false, fromNpm: false, left }), ['Would move: i18n', 'Would stay as JSON, not converted: ui/i18n/de.json, ui/s/i18n/en.json', 'Dry run: nothing changed.']);
  assert.deepEqual(migrationReport([], [], { converted, left }), ['Nothing to move: the design is already in the current layout.', 'Converted to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json', 'Left as JSON, not converted: ui/i18n/de.json, ui/s/i18n/en.json', TSCONFIG_LINE, 'Then: run the check command, and commit the change.']);
  assert.deepEqual(migrationReport(['i18n'], [], { problems }), ['Moved: i18n', 'Texts not converted (none was):', '  ui/i18n/fr.json: missing', 'Then: npm run check, and commit the move (git sees it as renames).']);
});

test('design.json gives the conversion its languages and the folders of its spaces, cleaned and once each', () => {
  const text = '\uFEFF{"languages":["en"],"defaultLanguage":"en","spaces":[{"id":"./client/"},{"id":"client"},{"title":"no id"}]}';
  assert.deepEqual(designToConvert(text), { languages: ['en'], defaultLanguage: 'en', spaces: ['', 'client'] });
});

test('design.json the conversion cannot use says why', () => {
  const cases: [string | null, string][] = [
    [null, 'missing'],
    ['{ bad', 'not valid JSON'],
    ['null', '"languages" is not a list'],
    ['{}', '"languages" is not a list'],
    ['{"languages":[],"spaces":1}', '"spaces" is not a list'],
    ['{"languages":[],"spaces":[{"id":"a/../b"}]}', 'the space "a/../b" cannot name a folder'],
  ];
  assert.equal(cases.length, 6);
  for (const [text, why] of cases) assert.deepEqual(designToConvert(text), { problems: [`design.json: ${why}`] });
});

test('a .json file converts in a space that is not typed, for a language of the design only', () => {
  assert.deepEqual([isConverted(false, 'en', ['en']), isConverted(true, 'en', ['en']), isConverted(false, 'de', ['en']), isConverted(false, 'EN', ['en'])], [true, false, false, false]);
});

test('conversion: a key that is there twice is refused, also when written with an escape; a key of a text is not one', () => {
  const twice = ['{"a.a":"A","a.a":"B"}', '\uFEFF{"a.a":"A","a\\u002ea":"B"}'];
  assert.equal(twice.length, 2);
  for (const text of twice) assert.deepEqual(plan([space('', { en: text })], ['en']), { problems: ['ui/i18n/en.json: a.a is there twice'] });
  assert.deepEqual(plan([space('', { en: '{"a.a":{"b":"1","b":"2"}}' })], ['en']), { problems: ['ui/i18n/en.json: a.a is not a text'] });
  assert.equal((plan([space('', { en: '{"a.a":"a.a","b.b":"\\"a.a\\": {["}' })], ['en']) as { problems?: string[] }).problems, undefined);
});

test('conversion: a list of languages that names no file is refused when there are texts, and only then', () => {
  const texts = [space('', {}, false, ['en', 'fr'])];
  assert.deepEqual(plan(texts, [], 'en'), { problems: ['design.json: no language is listed', 'design.json: the default language en is not one of the languages'] });
  // @ts-expect-error: codes that are not texts
  assert.deepEqual(plan(texts, [null, 1], 'en'), { problems: ['design.json: "null" cannot name a text file', 'design.json: "1" cannot name a text file', 'design.json: the default language en is not one of the languages'] });
  assert.deepEqual(plan([space('', {})], [], 'en'), { writes: [], removals: [], left: [] });
  assert.deepEqual(plan([space('', {}, true, ['en'])], [], 'en'), { writes: [], removals: [], left: ['ui/i18n/en.json'] });
});

test('conversion: a file whose name differs by its case is named', () => {
  assert.deepEqual(plan([space('', { fr: '{}' }, false, ['EN'])]), { problems: ['ui/i18n/en.json: missing (EN.json is there: rename it to en.json)'] });
  assert.deepEqual(plan([space('', {}, false, ['EN', 'FR'])]), {
    problems: ['ui/i18n/en.json: missing (EN.json is there: rename it to en.json)', 'ui/i18n/fr.json: missing (FR.json is there: rename it to fr.json)'],
  });
});
