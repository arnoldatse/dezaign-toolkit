// The use case of `npm run check`, on the in-memory design (behavior of check.mjs of 0.1.x). The designs and the lines they give are
// in helpers/check-scenarios.mts (the lines were compared with the command on the same files). The use cases of the shapes, the
// documents and the journal are the real ones, wired as the composition root will wire them (CR-14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CheckDesignUseCase } from '../../dist/toolkit/tools/app/check/use-cases.mjs';
import { filesWith, lenient } from '../../dist/toolkit/tools/app/check/reads.mjs';
import { ListShapesUseCase } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import { ListDocumentsUseCase, ReadDocumentUseCase } from '../../dist/toolkit/tools/app/documents/use-cases.mjs';
import { ReadChangesUseCase, ReadDecisionsUseCase } from '../../dist/toolkit/tools/app/journal/use-cases.mjs';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mts';
import { MemoryFileTimes } from './helpers/memory-file-times.mts';
import { CONFIG, validDesign } from './helpers/check-design.mts';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { CHANGE, DONE, SCENARIOS } from './helpers/check-scenarios.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';
import { fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';
import { typeCheckerMissingError, typeCheckerSilentError } from '../../dist/toolkit/tools/app/check/errors.mjs';
import { FakeTypeChecker } from './helpers/fake-type-checker.mts';
import { typeCheckerContract } from './helpers/type-checker-contract.mts';
import type { TypeCheckInput } from '../../dist/toolkit/tools/app/check/ports.mjs';
import type { Clock } from '../../dist/toolkit/tools/app/ports.mjs';
// Each `!` below: the test builds or reads that element just above, so it is there.

typeCheckerContract('fake type checker', () => new FakeTypeChecker(), () => new FakeTypeChecker({ silent: true }), () => new FakeTypeChecker({ failure: typeCheckerMissingError() }));

const clock = new FixedClock();
const withoutNulls = (files: Record<string, string | Uint8Array | null>) => Object.fromEntries(Object.entries(files).filter(([, text]) => text !== null)) as Record<string, string | Uint8Array>;

/** The use case on a design: the valid one changed by `files` (null removes a file), or only the files of `only`; `times` and `shapes` as in the scenarios. */
type SetupOptions = {
  config?: object | undefined;
  files?: Record<string, string | Uint8Array | null>;
  only?: Record<string, string> | null;
  times?: Record<string, number>;
  shapes?: Record<string, string>;
  clockOf?: Clock;
  links?: string[];
  folderLinks?: string[];
  library?: Record<string, string>;
  checker?: FakeTypeChecker;
};
function setup({ config = CONFIG, files = {}, only = null, times = {}, shapes = {}, clockOf = clock, links = [], folderLinks = [], library = {}, checker = new FakeTypeChecker() }: SetupOptions = {}) {
  // the folder of each link is there
  const parents = [...links, ...folderLinks].filter((path) => path.includes('/')).map((path) => [`${path.slice(0, path.lastIndexOf('/'))}/.gitkeep`, '']);
  const design = new LinkedDesignFiles({ ...Object.fromEntries(parents), ...(only ?? withoutNulls({ ...validDesign(config), ...files })) }, links, folderLinks);
  const fileTimes = new MemoryFileTimes(times);
  // the documents listed by the use case have a day: any document of the design was changed on 2031-01-01
  const allTimes = { modifiedAt: async (path: string) => (await fileTimes.modifiedAt(path)) ?? (path.endsWith('.md') && design.files.has(path) ? Date.UTC(2031, 0, 1) : null) };
  const toolkit = new MemoryToolkitFiles(library);
  const check = new CheckDesignUseCase({
    toolkit,
    checker,
    files: design,
    times: allTimes,
    clock: clockOf,
    listShapes: new ListShapesUseCase({ files: design, toolkit: new MemoryToolkitFiles(shapes) }),
    listDocuments: new ListDocumentsUseCase({ files: design, times: allTimes }),
    readDocument: new ReadDocumentUseCase({ files: design }),
    readChanges: new ReadChangesUseCase({ files: design }),
    readDecisions: new ReadDecisionsUseCase({ files: design }),
  });
  return { design, check, checker, toolkit };
}

for (const { name, expected, exitCode, ...design } of SCENARIOS) {
  test(`check: ${name}`, async () => {
    const { design: files, check } = setup(design);
    const result = await check.execute({ designDir: 'content' });
    assert.deepEqual(result.lines, expected);
    assert.equal(result.exitCode, exitCode);
    // the report is made of the warnings, then the errors, each with its prefix, then the verdict
    assert.deepEqual(result.lines.slice(0, -1), [...result.warnings.map((text) => `warning: ${text}`), ...result.errors.map((text) => `error: ${text}`)]);
    assert.deepEqual(files.writes, []);
  });
}

test('check: the warnings alone do not fail the check; one error does (exit 1, its count in the verdict)', async () => {
  const warned = await setup().check.execute({ designDir: 'content' });
  assert.deepEqual({ errors: warned.errors, warnings: warned.warnings.length, exitCode: warned.exitCode }, { errors: [], warnings: 2, exitCode: 0 });
  const failed = await setup({ files: { 'ui/spec/index.html': null } }).check.execute({ designDir: 'content' });
  assert.deepEqual({ errors: failed.errors, exitCode: failed.exitCode, verdict: failed.lines.at(-1) }, { errors: ['spec/index.html: missing (the design specification page)'], exitCode: 1, verdict: '\n1 error(s)' });
});

test('check: a design in the old layout (no ui/, its pages at the root) is told to migrate, and nothing else is read', async () => {
  const design = new MemoryDesignFiles({ 'design.json': '{', 'pages/home/index.html': '<p></p>' });
  const never = { execute: async () => assert.fail('nothing else is read') };
  const check = new CheckDesignUseCase({ files: design, times: new MemoryFileTimes(), clock, listShapes: never, listDocuments: never, readDocument: never, readChanges: never, readDecisions: never, toolkit: { read: never.execute, list: never.execute, kind: never.execute }, checker: { check: never.execute, close: never.execute } } as unknown as ConstructorParameters<typeof CheckDesignUseCase>[0]); // ports that fail the test when asked, with no shape of their own
  assert.deepEqual(await check.execute({ designDir: 'design' }), {
    errors: [],
    warnings: [],
    lines: ['error: the design is in the old layout (design/pages/…): run npm run migrate (it moves the UI design into design/ui/)'],
    exitCode: 1,
  });
  assert.deepEqual(design.reads, []);
});

test('check: no ui/ and no old pages is not the old layout: the check goes on; old pages next to a ui/ are not the old layout either', async () => {
  const bare = await setup({ only: { 'design.json': JSON.stringify(CONFIG) } }).check.execute({ designDir: 'content' });
  assert.deepEqual([bare.errors, bare.exitCode], [[
    'No such file: ui/tokens/tokens.css',
    'No such file: ui/DECISIONS.md',
    'pages/home: declared in design.json, folder missing',
    'components/button: declared in design.json, folder missing',
    'components/index.js: button not imported',
    'components/components.css: button not imported',
    'spec/index.html: missing (the design specification page)',
    'spec/screens.json: missing (the design specification page)',
    'i18n/en.json: missing',
    'i18n/fr.json: missing',
  ], 1]);
  assert.equal((await setup({ files: { 'pages/home/index.html': '<p></p>' } }).check.execute({ designDir: 'content' })).exitCode, 0);
});

const JSON_TEXTS = 'i18n/: texts in JSON, still read; the migrate command converts them to typed texts';
const NO_SHOTS = 'no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design';
const UNREACHABLE = (path: string) => `${path}: cannot be read (a broken link, or a link that leads outside the design): copy it into the design`;
const SPEC_MISSING = 'spec/index.html: missing (the design specification page)';
const resultWith = (errors: string[], warnings: string[] = []) => ({ errors, warnings: [JSON_TEXTS, NO_SHOTS, ...warnings], lines: [...[JSON_TEXTS, NO_SHOTS, ...warnings].map((text) => `warning: ${text}`), ...errors.map((text) => `error: ${text}`), `\n${errors.length} error(s)`], exitCode: 1 });

test('check: a missing tokens.css or DECISIONS.md is listed and the check goes on', async () => {
  const run = (files: Record<string, string | null>) => setup({ files: { 'ui/spec/index.html': null, ...files } }).check.execute({ designDir: 'content' });
  assert.deepEqual(await run({ 'ui/tokens/tokens.css': null }), resultWith(['No such file: ui/tokens/tokens.css', SPEC_MISSING]));
  assert.deepEqual(await run({ 'ui/DECISIONS.md': null }), resultWith(['No such file: ui/DECISIONS.md', SPEC_MISSING]));
  assert.deepEqual(await run({ 'ui/tokens/tokens.css': null, 'ui/DECISIONS.md': null }), resultWith(['No such file: ui/tokens/tokens.css', 'No such file: ui/DECISIONS.md', SPEC_MISSING]));
  // a folder in place of the file is not the file
  assert.deepEqual(await run({ 'ui/tokens/tokens.css': null, 'ui/tokens/tokens.css/a.txt': '' }), resultWith(['No such file: ui/tokens/tokens.css', SPEC_MISSING]));
});

test('check: without tokens.css the token names of a theme are not compared; without DECISIONS.md the changes are still checked', async () => {
  const theme = { 'ui/tokens/themes/dark.css': ":root[data-theme='dark'] {\n  --color-nope: #000;\n}\n" };
  const config = { ...CONFIG, themes: [{ id: 'dark', title: 'Dark' }] };
  const themed = await setup({ config, files: { ...theme, 'ui/tokens/tokens.css': null } }).check.execute({ designDir: 'content' });
  assert.deepEqual(themed, resultWith(['No such file: ui/tokens/tokens.css']));
  const changed = await setup({ files: { 'ui/DECISIONS.md': null, 'ui/changes/DC-001-a.md': 'not a change\n' } }).check.execute({ designDir: 'content' });
  assert.deepEqual(changed, resultWith(['No such file: ui/DECISIONS.md', 'changes/DC-001-a.md: no front matter']));
  const done = await setup({ files: { 'ui/DECISIONS.md': null, 'ui/changes/DC-001-first.md': `${CHANGE(DONE)}\n## What changed\n\n## Why\n` } }).check.execute({ designDir: 'content' });
  assert.deepEqual(done, resultWith(['No such file: ui/DECISIONS.md'], ['changes/DC-001-first.md: done but not in the backlog yet (npm run status)']));
});

test('check: without design.json the missing required files are listed and nothing else is checked', async () => {
  const run = (files: Record<string, string | null>) => setup({ files: { 'ui/spec/index.html': null, ...files } }).check.execute({ designDir: 'content' });
  const only = (errors: string[]) => ({ errors, warnings: [], lines: [...errors.map((text) => `error: ${text}`), `\n${errors.length} error(s)`], exitCode: 1 });
  assert.deepEqual(await run({ 'design.json': null }), only(['No such file: design.json']));
  assert.deepEqual(await run({ 'design.json': null, 'ui/DECISIONS.md': null }), only(['No such file: design.json', 'No such file: ui/DECISIONS.md']));
  // the links that cannot be reached are still said
  const linked = await setup({ files: { 'design.json': null }, links: ['ui/assets/logo'] }).check.execute({ designDir: 'content' });
  assert.deepEqual(linked, {
    errors: ['No such file: design.json'],
    warnings: [UNREACHABLE('ui/assets/logo')],
    lines: [`warning: ${UNREACHABLE('ui/assets/logo')}`, 'error: No such file: design.json', '\n1 error(s)'],
    exitCode: 1,
  });
});

test('check: what still stops the check (a damaged design.json, no "pages")', async () => {
  const run = (files: Record<string, string>, config?: object) => setup({ files, config }).check.execute({ designDir: 'content' });
  await refusedNotJson(() => run({ 'design.json': '{' }), 'design.json');
  await assert.rejects(() => run({}, { ...CONFIG, pages: undefined }), { name: 'TypeError', message: 'config.pages is not iterable' });
});

test('check: a file that is listed and has no time is file-missing (a screenshot or a file it shows that went away during the check)', async () => {
  const files = { 'ui/screenshots/pages/home/default.png': 'png' };
  await refusedLater(() => setup({ files, times: {} }).check.execute({ designDir: 'content' }), 'file-missing', 'No such file: ui/screenshots/pages/home/default.png', { path: 'ui/screenshots/pages/home/default.png' });
  await refusedLater(() => setup({ files, times: { 'ui/screenshots/pages/home/default.png': 1 } }).check.execute({ designDir: 'content' }), 'file-missing', 'No such file: ui/pages/home/index.html', { path: 'ui/pages/home/index.html' });
});

test('check: the date of the clock is the one the canvases are made on (read once for the wireframes, once for the diagrams)', async () => {
  const days: string[] = [];
  const spy = { today: () => (days.push('read'), '2031-03-04'), now: () => 0 };
  await setup({ clockOf: spy }).check.execute({ designDir: 'content' });
  assert.deepEqual(days, ['read', 'read']);
});

test('reads: a path the port refuses is a file that is not there, a path it allows goes through', async () => {
  const seen: string[] = [];
  const port = { read: async (path: string) => (seen.push(path), 'text'), readToEdit: async (path: string) => (seen.push(path), 'strict'), list: async (path: string) => (seen.push(path), [{ name: 'a', folder: false }]), kind: async (path: string) => (seen.push(path), 'file' as const) };
  const files = lenient(port);
  for (const path of ['', 'ui', 'ui/pages/home']) {
    assert.deepEqual([await files.read(path), await files.readToEdit(path), await files.list(path), await files.kind(path)], ['text', 'strict', [{ name: 'a', folder: false }], 'file']);
  }
  for (const path of ['ui/../x', '..', 'ui\\x']) {
    assert.deepEqual([await files.read(path), await files.readToEdit(path), await files.list(path), await files.kind(path)], [null, null, [], null]);
  }
  assert.deepEqual(seen, ['', '', '', '', 'ui', 'ui', 'ui', 'ui', 'ui/pages/home', 'ui/pages/home', 'ui/pages/home', 'ui/pages/home']);
  // the `.` and empty segments of a path of design.json are dropped, as the join of 0.1.x did
  seen.length = 0;
  for (const path of ['/ui', 'ui//x', 'ui/./x']) await files.read(path);
  assert.deepEqual(seen, ['ui', 'ui/x', 'ui/x']);
});

test('reads: the files with an extension below some folders, as paths from the design (a folder named like a file is not one)', async () => {
  const files = new MemoryDesignFiles({ 'p/a.html': '', 'p/s/b.js': '', 'p/s/c.css': '', 'p/d.html/e.txt': '', 'q/f.html': '', 'r/g.html': '' });
  assert.deepEqual(await filesWith(files, ['p', 'q'], ['.html', '.js']), ['p/a.html', 'p/s/b.js', 'q/f.html']);
  assert.deepEqual(await filesWith(files, ['none'], ['.html']), []);
});

test('check: a canvas whose JSON has no time (it went away during the check) is not older than its image', async () => {
  const files = { 'ui/wireframes/a.json': '{"id":"a","title":"A","screens":[]}', 'ui/wireframes/a.svg': '<svg/>' };
  const result = await setup({ files, times: { 'ui/wireframes/a.svg': 1 } }).check.execute({ designDir: 'content' });
  assert.deepEqual(result.errors.concat(result.warnings.filter((text) => text.startsWith('wireframes/'))), []);
});

test('reads: the `.` and empty segments of a folder are dropped from the paths given back, and `..` is still refused', async () => {
  const files = lenient(new MemoryDesignFiles({ 'ui/p/a.html': 'x', 'ui/client/p/b.html': 'y' }));
  assert.deepEqual(await filesWith(files, ['ui/./p', 'ui//p', './ui/client/p'], ['.html']), ['ui/p/a.html', 'ui/p/a.html', 'ui/client/p/b.html']);
  assert.deepEqual(await filesWith(files, ['ui/x/../p'], ['.html']), []);
});

test('check: each listed entry that cannot be reached is one warning, in path order, and does not stop the check', async () => {
  // one of each kind the check reads: a stylesheet, a theme, a document, a change, a source of a page, a picture, a root file, a root folder
  const links = ['ui/styles/out.css', 'ui/tokens/themes/out.css', 'documents/out.md', 'ui/changes/DC-009-out.md', 'comments.json', 'architecture', 'ui/assets/logo', 'ui/pages/home/out.js', 'ui/screenshots/pages/home/out.png'];
  const { check } = setup({ links, files: { 'ui/screenshots/pages/home/a.png': 'png' }, times: { 'ui/screenshots/pages/home/a.png': 9, 'ui/pages/home/index.html': 1, 'ui/pages/home/page.md': 1, 'ui/pages/home/screens.json': 1 } });
  const result = await check.execute({ designDir: 'content' });
  assert.deepEqual(result.errors, []);
  assert.equal(result.exitCode, 0);
  assert.deepEqual(result.warnings, [
    ...['architecture', 'comments.json', 'documents/out.md', 'ui/assets/logo', 'ui/changes/DC-009-out.md', 'ui/pages/home/out.js', 'ui/screenshots/pages/home/out.png', 'ui/styles/out.css', 'ui/tokens/themes/out.css'].map(UNREACHABLE),
    JSON_TEXTS,
    'components/button: no screenshot yet (npm run shoot)',
  ]);
});

test('check: a required file behind a link that cannot be reached is reported with the link, and nothing else is checked', async () => {
  const CASES = {
    'design.json': ['design.json'],
    'ui': ['ui/tokens/tokens.css', 'ui/DECISIONS.md'],
    'ui/tokens': ['ui/tokens/tokens.css'],
    'ui/tokens/tokens.css': ['ui/tokens/tokens.css'],
    'ui/DECISIONS.md': ['ui/DECISIONS.md'],
  };
  for (const [link, missing] of Object.entries(CASES)) {
    // nothing of the design is left behind the link
    const only = Object.fromEntries(Object.entries(validDesign()).filter(([path]) => path !== link && !path.startsWith(`${link}/`)));
    const result = await setup({ only, links: [link] }).check.execute({ designDir: 'content' });
    const errors = missing.map((path) => `No such file: ${path}`);
    assert.deepEqual(result, {
      errors,
      warnings: [UNREACHABLE(link)],
      lines: [`warning: ${UNREACHABLE(link)}`, ...errors.map((text) => `error: ${text}`), `\n${errors.length} error(s)`],
      exitCode: 1,
    });
  }
});

test('check: a required file that is simply not there is one error, the links elsewhere stay warnings', async () => {
  const { check } = setup({ files: { 'ui/tokens/tokens.css': null }, links: ['ui/assets/logo'] });
  const result = await check.execute({ designDir: 'content' });
  assert.deepEqual([result.errors, result.warnings, result.exitCode], [['No such file: ui/tokens/tokens.css'], [UNREACHABLE('ui/assets/logo'), JSON_TEXTS, NO_SHOTS], 1]);
});

test('check: a link to a folder of the design is not warned about, and one named like a file to read does not stop the check', async () => {
  const folderLinks = ['ui/assets/inside', 'ui/styles/linked.css', 'documents/linked.md', 'ui/changes/DC-009-linked.md', 'ui/pages/home/linked.html'];
  const result = await setup({ folderLinks }).check.execute({ designDir: 'content' });
  assert.deepEqual([result.errors, result.warnings, result.exitCode], [[], [JSON_TEXTS, 'no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design'], 0]);
});

test('check: a wireframe, a diagram or a shape that cannot be reached keeps its error besides the warning', async () => {
  const links = ['ui/wireframes/w.json', 'architecture/diagrams/d.json', 'architecture/shapes/s.svg'];
  const result = await setup({ links }).check.execute({ designDir: 'content' });
  assert.deepEqual(result.warnings, [
    ...['architecture/diagrams/d.json', 'architecture/shapes/s.svg', 'ui/wireframes/w.json'].map(UNREACHABLE),
    JSON_TEXTS,
    'no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
  ]);
  assert.deepEqual(result.errors, [
    'wireframes/w.json: No such file: ui/wireframes/w.json',
    'architecture/shapes/No such file: architecture/shapes/s.svg',
    'architecture/diagrams/d.json: No such file: architecture/diagrams/d.json',
  ]);
  assert.equal(result.exitCode, 1);
});

test('check: a name with a NUL character is reported like any unusable name, the file system is not asked about it', async () => {
  const bad = 'a\u0000b';
  const shown = (what: string) => `design.json: "a\\u0000b" is not a name that can be used in a path (${what})`;
  const CASES = {
    'page id': { pages: [...CONFIG.pages, { id: bad, title: 'B', status: 'draft' }] },
    'component id': { components: [...CONFIG.components, { id: bad, title: 'B', status: 'draft' }] },
    'theme id': { themes: [{ id: bad, title: 'B' }] },
    'language': { languages: ['en', 'fr', bad] },
  };
  for (const [what, change] of Object.entries(CASES)) {
    const result = await setup({ config: { ...CONFIG, ...change } }).check.execute({ designDir: 'content' });
    assert.deepEqual([what, result.errors.filter((text) => text.startsWith('design.json: "')), result.exitCode], [what, [shown(what)], 1]);
  }
});

test('check: what is not the design (a toolkit, packages) is not looked at for links', async () => {
  const result = await setup({ links: ['toolkit/out.js', 'node_modules/out'] }).check.execute({ designDir: 'content' });
  assert.deepEqual(result.warnings.filter((text) => text.includes('cannot be read')), []);
});

test('reads: a link that is not a file is not among the files of a folder', async () => {
  const files = new LinkedDesignFiles({ 'p/a.html': '' }, ['p/out.html'], ['p/folder.html']);
  assert.deepEqual(await filesWith(files, ['p'], ['.html']), ['p/a.html']);
});

const BACKSLASH = (path: string) => `${path}: cannot be read (a backslash in its name): rename it`;

test('check: a file or a folder with a backslash in its name is warned about and does not stop the check', async () => {
  const files = { 'ui/styles/a\\b.css': '', 'documents/a\\b.md': '', 'documents/c\\d/e.md': '', 'ui/changes/DC-009\\x.md': '', 'ui/changes/no\\te.txt': '' };
  const result = await setup({ files }).check.execute({ designDir: 'content' });
  assert.deepEqual([result.errors, result.exitCode], [[], 0]);
  assert.deepEqual(result.warnings, [
    ...['documents/a\\b.md', 'documents/c\\d', 'ui/changes/DC-009\\x.md', 'ui/changes/no\\te.txt', 'ui/styles/a\\b.css'].map(BACKSLASH),
    JSON_TEXTS,
    NO_SHOTS,
  ]);
});

test('check: a wireframe or a diagram with a backslash in its name keeps its error besides the warning, and no time is asked', async () => {
  const result = await setup({ files: { 'ui/wireframes/a\\b.json': '{}', 'architecture/diagrams/a\\b.json': '{}' } }).check.execute({ designDir: 'content' });
  assert.deepEqual(result.warnings, [...['architecture/diagrams/a\\b.json', 'ui/wireframes/a\\b.json'].map(BACKSLASH), JSON_TEXTS, NO_SHOTS]);
  assert.deepEqual(result.errors, [
    'wireframes/a\\b.json: No such file: ui/wireframes/a\\b.json',
    'architecture/diagrams/a\\b.json: No such file: architecture/diagrams/a\\b.json',
  ]);
  assert.equal(result.exitCode, 1);
});

test('check: git\'s folder of a repository nested in the design, or its file for a submodule, is not reported (DT-39)', async () => {
  const { check } = setup({ files: { 'documents/vendor/.git': 'gitdir: x\n', 'documents/clone/.git/config': 'x' } });
  const result = await check.execute({ designDir: 'content' });
  assert.deepEqual(result.warnings.filter((text) => text.includes('.git')), []);
});

test('check: the texts of a typed space, a key missing in a language and a .json file left beside', async () => {
  const keys = "export const StringKeys = {\n  'home.title': 'home.title',\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n";
  const lang = (code: string, body: string) => `import type { StringsType } from './keys.js';\nconst ${code}: StringsType = {\n${body}};\nexport default ${code};\n`;
  const { check } = setup({ files: { 'ui/i18n/keys.ts': keys, 'ui/i18n/en.ts': lang('en', "  'home.title': 'Home',\n"), 'ui/i18n/fr.ts': lang('fr', ''), 'ui/i18n/fr.json': null } });
  const result = await check.execute({ designDir: 'content' });
  assert.deepEqual(result.errors, ['i18n/fr.ts: missing home.title']);
  assert.deepEqual(result.warnings, ['i18n/en.json: not used (this space has typed texts), delete it', NO_SHOTS]);
});

test('check: a typed text file that is not UTF-8 is an error, as for the server; a JSON one is read as before', async () => {
  const keys = "export const StringKeys = {\n  'home.title': 'home.title',\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n";
  const lang = (code: string) => `import type { StringsType } from './keys.js';\nconst ${code}: StringsType = {\n  'home.title': 'Caf\u00e9',\n};\nexport default ${code};\n`;
  const latin = (text: string) => Buffer.from(text, 'latin1');
  const typed = { 'ui/i18n/keys.ts': keys, 'ui/i18n/en.ts': lang('en'), 'ui/i18n/fr.ts': lang('fr'), 'ui/i18n/en.json': null, 'ui/i18n/fr.json': null };
  const errorsOf = async (files: Record<string, string | Uint8Array | null>) => (await setup({ files }).check.execute({ designDir: 'content' })).errors;
  assert.deepEqual(await errorsOf({ ...typed, 'ui/i18n/fr.ts': latin(lang('fr')) }), ['i18n/fr.ts is not UTF-8 text: save it as UTF-8 first']);
  assert.deepEqual(await errorsOf({ ...typed, 'ui/i18n/keys.ts': latin(`// \u00e9\n${keys}`) }), ['i18n/keys.ts is not UTF-8 text: save it as UTF-8 first']);
  assert.deepEqual(await errorsOf({ 'ui/i18n/fr.json': latin('{"home.title":"Caf\u00e9"}') }), []);

  // a space of its own, typed, the shared one sound
  const config = { ...CONFIG, spaces: [{ id: 'client', title: 'Client' }] };
  const spaced = { ...typed, 'ui/client/i18n/keys.ts': keys, 'ui/client/i18n/en.ts': lang('en'), 'ui/client/i18n/fr.ts': latin(lang('fr')) };
  assert.deepEqual((await setup({ config, files: spaced }).check.execute({ designDir: 'content' })).errors, ['client/i18n/fr.ts is not UTF-8 text: save it as UTF-8 first']);

  // a read that fails for another reason is not said to be a matter of encoding: the check rejects
  const { design, check } = setup({ files: typed });
  const readToEdit = design.readToEdit.bind(design);
  design.readToEdit = async (path) => {
    if (path === 'ui/i18n/fr.ts') throw failure;
    return readToEdit(path);
  };
  let failure = new Error('EACCES');
  await assert.rejects(check.execute({ designDir: 'content' }), { message: 'EACCES' });
  failure = fileMissingError('ui/i18n/fr.ts');
  await assert.rejects(check.execute({ designDir: 'content' }), { code: 'file-missing' });
});

// -- the TypeScript scripts of a design

const latinScript = Buffer.from('// \u00e9\n', 'latin1');
const TYPED_COMPONENT = { 'ui/components/index.js': null, 'ui/components/index.ts': "import './button/button.js';\n", 'ui/components/button/button.js': null, 'ui/components/button/button.ts': 'export {};\n' };

test('check: a component and its registry in TypeScript are accepted; an index.ts that misses one is named', async () => {
  const sound = await setup({ files: TYPED_COMPONENT }).check.execute({ designDir: 'content' });
  assert.deepEqual([sound.errors, sound.warnings], [[], [JSON_TEXTS, NO_SHOTS]]);
  const missing = await setup({ files: { ...TYPED_COMPONENT, 'ui/components/index.ts': '' } }).check.execute({ designDir: 'content' });
  assert.deepEqual(missing.errors, ['components/index.ts: button not imported']);
  // index.js is the registry when both are there
  const both = await setup({ files: { 'ui/components/index.ts': '' } }).check.execute({ designDir: 'content' });
  assert.deepEqual([both.errors, both.warnings], [[], ['components/index.js: served instead of components/index.ts (delete one of the two)', JSON_TEXTS, NO_SHOTS]]);
});

test('check: a .ts is read for the text keys and the components it uses', async () => {
  const config = { ...CONFIG, spaces: [{ id: 'client', title: 'Client' }, { id: 'other', title: 'Other' }], components: [...CONFIG.components, { id: 'card', space: 'client', status: 'draft' }] };
  const files = {
    'ui/client/components/index.js': "import './card/card.js';\n",
    'ui/client/components/components.css': "@import url('/client/components/card/card.css');\n",
    'ui/client/components/card/card.js': '',
    'ui/client/components/card/card.css': '',
    'ui/client/components/card/card.md': '# Card\n\n## How the design builds it\n\n## Implementing it\n',
    'ui/client/components/card/demo.html': '',
    'ui/client/components/card/screens.json': '[]\n',
    'ui/components/button/more.ts': "export const markup = `<ds-card></ds-card><p data-i18n=\"button.label\"></p>`;\n",
  };
  const { errors } = await setup({ config, files }).check.execute({ designDir: 'content' });
  assert.deepEqual(errors, [
    'ui/components/button/more.ts: text key button.label not in the en.json of i18n/',
    'ui/components/button/more.ts: uses ds-card, a component of client, not seen from the shared space (move it up to a space both see)',
  ]);
});

test('check: a picture older than a .ts of its component is out of date', async () => {
  const shot = 'ui/screenshots/components/button/desktop.png';
  const run = (changed: number) => setup({ files: { [shot]: 'png', 'ui/components/button/more.ts': '' }, times: { ...Object.fromEntries(Object.keys(validDesign(CONFIG)).map((path) => [path, 1000])), [shot]: 2000, 'ui/components/button/more.ts': changed } }).check.execute({ designDir: 'content' });
  const stale = (result: { warnings: string[] }) => result.warnings.filter((text) => text.includes('button'));
  assert.equal(stale(await run(1500)).length, 0);
  assert.equal(stale(await run(3000)).length, 1);
});

test('check: a script that is not UTF-8 is an error, as for the server; a declaration and a .js are read as before', async () => {
  const config = { ...CONFIG, spaces: [{ id: 'client', title: 'Client' }] };
  const run = async (files: Record<string, string | Uint8Array>) => (await setup({ config, files }).check.execute({ designDir: 'content' })).errors;
  assert.deepEqual(await run({ 'ui/lib/dom.ts': latinScript, 'ui/client/lib/dom.ts': latinScript }), [
    'lib/dom.ts is not UTF-8 text: save it as UTF-8 first',
    'client/lib/dom.ts is not UTF-8 text: save it as UTF-8 first',
  ]);
  assert.deepEqual(await run({ 'ui/lib/dom.d.ts': latinScript, 'ui/lib/dom.js': latinScript }), []);
  // another failure of the read is not said to be a matter of encoding
  const { design, check } = setup({ files: { 'ui/lib/dom.ts': '' } });
  const readToEdit = design.readToEdit.bind(design);
  design.readToEdit = async (path) => {
    if (path === 'ui/lib/dom.ts') throw failure;
    return readToEdit(path);
  };
  let failure = new Error('EACCES');
  await assert.rejects(check.execute({ designDir: 'content' }), { message: 'EACCES' });
  failure = fileMissingError('ui/lib/dom.ts');
  await assert.rejects(check.execute({ designDir: 'content' }), { code: 'file-missing' });
});

test('check: an empty index.js is the registry: the index.ts beside it does not count', async () => {
  const { errors } = await setup({ files: { 'ui/components/index.js': '', 'ui/components/index.ts': "import './button/button.js';\n" } }).check.execute({ designDir: 'content' });
  assert.deepEqual(errors, ['components/index.js: button not imported']);
});

test('check: a .ts its .js hides is not read, so its encoding is not an error', async () => {
  const { errors, warnings } = await setup({ files: { 'ui/lib/a.ts': latinScript, 'ui/lib/a.js': '' } }).check.execute({ designDir: 'content' });
  assert.deepEqual([errors, warnings], [[], ['lib/a.js: served instead of lib/a.ts (delete one of the two)', JSON_TEXTS, NO_SHOTS]]);
});

test('check: a declaration is no script: its keys, its components and its time are not looked at', async () => {
  const shot = 'ui/screenshots/components/button/desktop.png';
  const declaration = 'ui/components/button/button.d.ts';
  const times = { ...Object.fromEntries(Object.keys(validDesign(CONFIG)).map((path) => [path, 1000])), [shot]: 2000, [declaration]: 3000 };
  const config = { ...CONFIG, spaces: [{ id: 'client', title: 'Client' }], components: [...CONFIG.components, { id: 'card', space: 'client', status: 'draft' }] };
  const files = { [shot]: 'png', [declaration]: 'export const markup: \'<ds-card></ds-card><p data-i18n="no.key"></p>\';\n' };
  const { errors, warnings } = await setup({ config, files, times }).check.execute({ designDir: 'content' });
  assert.deepEqual([...errors, ...warnings].filter((text) => /no\.key|ds-card|older than the design/.test(text)), []);
});

test('check: a .d.js is not a declaration to leave out: its keys are looked at, as in 0.1.x', async () => {
  const files = { 'ui/components/button/x.d.js': '<p data-i18n="no.key"></p>' };
  const { errors } = await setup({ files }).check.execute({ designDir: 'content' });
  assert.deepEqual(errors, ['ui/components/button/x.d.js: text key no.key not in the en.json of i18n/']);
});

test('check: in i18n/, only the typed texts the text checks read are left to them; every other .ts that is not UTF-8 is said, once', async () => {
  const keys = "export const StringKeys = {\n  'home.title': 'home.title',\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n";
  const lang = (code: string) => `import type { StringsType } from './keys.js';\nconst ${code}: StringsType = {\n  'home.title': 'x',\n};\nexport default ${code};\n`;
  const notUtf8 = (path: string) => `${path} is not UTF-8 text: save it as UTF-8 first`;
  const typed = { 'ui/i18n/keys.ts': keys, 'ui/i18n/en.ts': lang('en'), 'ui/i18n/fr.ts': lang('fr'), 'ui/i18n/en.json': null, 'ui/i18n/fr.json': null };
  // a shared space and one of its own, the second also with an id written with a slash
  for (const id of ['client', 'client/']) {
    const config = { ...CONFIG, spaces: [{ id, title: 'Client' }] };
    const errorsOf = async (files: Record<string, string | Uint8Array | null>) => (await setup({ config, files }).check.execute({ designDir: 'content' })).errors.filter((text) => text.includes('UTF-8'));
    assert.deepEqual(await errorsOf({ ...typed, 'ui/i18n/helper.ts': latinScript }), [notUtf8('i18n/helper.ts')]);
    assert.deepEqual(await errorsOf({ ...typed, 'ui/i18n/de.ts': latinScript }), [notUtf8('i18n/de.ts')]);
    assert.deepEqual(await errorsOf({ 'ui/i18n/helper.ts': latinScript }), [notUtf8('i18n/helper.ts')]);
    assert.deepEqual(await errorsOf({ 'ui/i18n/fr.ts': latinScript }), [notUtf8('i18n/fr.ts')]);
    assert.deepEqual(await errorsOf({ ...typed, 'ui/client/i18n/fr.ts': latinScript }), [notUtf8('client/i18n/fr.ts')]);
    const own = await errorsOf({ 'ui/client/i18n/keys.ts': keys, 'ui/client/i18n/en.ts': lang('en'), 'ui/client/i18n/fr.ts': latinScript });
    assert.equal(own.length, 1, own.join('\n'));
  }
});

// -- the types of a design's TypeScript

const HELPER = 'ui/pages/home/helper.ts';
const WRONG_TYPE = "export const a = 1;\nexport const b: number = 'text';\n";
const LIBRARY = { 'lib/component.js': '// component\n', 'lib/component.d.ts': '// types\n', 'lib/core/spaces.js': '// spaces\n', 'lib/core/spaces.d.ts': '', 'lib/runtime.css': '', 'lib/i18n/en.json': '{}', 'lib/diagram.ts': '', 'shapes/x.js': '' };
const checkOf = (setUp: ReturnType<typeof setup>) => setUp.check.execute({ designDir: 'content' });

test('check: a design with no TypeScript of its own never calls the type checker, nor reads toolkit/lib', async () => {
  const keys = "export const StringKeys = {\n  'home.title': 'home.title',\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n";
  const lang = (code: string) => `import type { StringsType } from './keys.js';\nconst ${code}: StringsType = {\n  'home.title': 'x',\n};\nexport default ${code};\n`;
  const typedTexts = { 'ui/i18n/keys.ts': keys, 'ui/i18n/en.ts': lang('en'), 'ui/i18n/fr.ts': lang('fr'), 'ui/i18n/en.json': null, 'ui/i18n/fr.json': null };
  const designs = {
    javascript: {},
    'typed texts only': typedTexts,
    'a declaration': { 'ui/lib/dom.d.ts': '' },
    'a .ts its .js hides': { [HELPER]: WRONG_TYPE, 'ui/pages/home/helper.js': '' },
    'a .ts among the pictures': { 'ui/screenshots/pages/home/x.ts': WRONG_TYPE },
    'a .ts outside ui/': { 'tools/x.ts': WRONG_TYPE },
  };
  for (const [name, files] of Object.entries(designs)) {
    const set = setup({ files, checker: new FakeTypeChecker({ failure: typeCheckerSilentError() }) });
    set.toolkit.list = async () => assert.fail(`${name}: toolkit read`);
    const result = await checkOf(set);
    assert.deepEqual([result.errors, set.checker.checked], [[], []], name);
  }
});

test('check: a script of its own, even empty, calls the type checker, a helper in i18n/ too', async () => {
  for (const [path, text] of [[HELPER, ''], ['ui/i18n/helper.ts', 'export {};\n'], ['ui/client/i18n/fr.ts', 'export {};\n'], ['ui/screenshots-old/x.ts', 'export {};\n']] as [string, string][]) {
    const set = setup({ files: { [path]: text } });
    assert.deepEqual([(await checkOf(set)).errors, set.checker.checked.length], [[], 1], path);
    assert.equal(set.checker.checked[0]!.design.get(path), text);
  }
});

test('check: the type checker is given the .ts and .js of ui/ without the pictures, and the .js and .d.ts of toolkit/lib', async () => {
  const files = { [HELPER]: 'export {};\n', 'ui/lib/dom.d.ts': 'export {};\n', 'ui/screenshots/pages/home/x.js': '', 'ui/screenshots/pages/home/x.ts': '', 'ui/tsconfig.json': '{', 'tsconfig.json': '{', 'tools/x.js': '' };
  const set = setup({ files, library: LIBRARY });
  await checkOf(set);
  const [{ design, toolkit }] = set.checker.checked as [TypeCheckInput];
  assert.deepEqual([...design.keys()].sort(), ['ui/components/button/button.js', 'ui/components/index.js', HELPER, 'ui/lib/dom.d.ts'].sort());
  assert.equal(design.get('ui/components/index.js'), "import './button/button.js';\n");
  assert.deepEqual(Object.fromEntries(toolkit), { 'lib/component.js': '// component\n', 'lib/component.d.ts': '// types\n', 'lib/core/spaces.js': '// spaces\n', 'lib/core/spaces.d.ts': '' });
});

test('check: a .ts its .js hides is not given to the type checker, the .js is, and a declaration stays', async () => {
  const files = { [HELPER]: 'export {};\n', 'ui/lib/dom.ts': WRONG_TYPE, 'ui/lib/dom.js': 'export {};\n', 'ui/lib/dom.d.ts': 'export {};\n' };
  const set = setup({ files });
  assert.deepEqual((await checkOf(set)).errors, []);
  const given = [...set.checker.checked[0]!.design.keys()].filter((path) => path.startsWith('ui/lib/'));
  assert.deepEqual(given.sort(), ['ui/lib/dom.d.ts', 'ui/lib/dom.js']);
});

// a problem of the last of the other checks: the type errors come after it
const BAD_CHANGE = { 'ui/changes/DC-001-first.md': CHANGE({ ...DONE, status: 'lost' }) };

test('check: each type error is an error, after the other errors, the typed texts left to the text checks', async () => {
  const problems = [
    { path: HELPER, line: 2, code: 2322, message: 'Wrong.\nMore.' },
    { path: 'ui/i18n/fr.ts', line: 1, code: 2741, message: 'Missing.' },
    { path: 'design.json', line: 1, code: 5023, message: 'No file.' },
  ];
  const files = { ...BAD_CHANGE, [HELPER]: WRONG_TYPE, 'ui/spec/index.html': null };
  const { errors, exitCode, lines } = await checkOf(setup({ files, checker: new FakeTypeChecker({ problems }) }));
  // ui/i18n/fr.ts is no typed text here (the design's texts are JSON): its problem is reported
  assert.deepEqual(errors, [
    'spec/index.html: missing (the design specification page)',
    'changes/DC-001-first.md: status must be in-progress | done',
    'design.json:1: No file. (TS5023)',
    'ui/i18n/fr.ts:1: Missing. (TS2741)',
    'ui/pages/home/helper.ts:2: Wrong. (TS2322)',
  ]);
  const keys = "export const StringKeys = {\n  'home.title': 'home.title',\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n";
  const lang = (code: string) => `import type { StringsType } from './keys.js';\nconst ${code}: StringsType = {\n  'home.title': 'x',\n};\nexport default ${code};\n`;
  const typed = { 'ui/i18n/keys.ts': keys, 'ui/i18n/en.ts': lang('en'), 'ui/i18n/fr.ts': lang('fr'), 'ui/i18n/en.json': null, 'ui/i18n/fr.json': null };
  const withTexts = await checkOf(setup({ files: { ...files, ...typed }, checker: new FakeTypeChecker({ problems }) }));
  assert.deepEqual(withTexts.errors, [
    'spec/index.html: missing (the design specification page)',
    'changes/DC-001-first.md: status must be in-progress | done',
    'design.json:1: No file. (TS5023)',
    'ui/pages/home/helper.ts:2: Wrong. (TS2322)',
  ]);
  assert.deepEqual([exitCode, lines.at(-1)], [1, `\n${errors.length} error(s)`]);
});

test('check: a type error alone fails the check', async () => {
  const { errors, exitCode } = await checkOf(setup({ files: { [HELPER]: WRONG_TYPE } }));
  assert.deepEqual([errors, exitCode], [["ui/pages/home/helper.ts:2: Type 'string' is not assignable to type 'number'. (TS2322)"], 1]);
});

test('check: a type checker that is missing or silent is an error beside the others, never a silent pass', async () => {
  for (const [failure, message] of [
    [typeCheckerMissingError(), 'TypeScript is not installed: the types are not checked, run npm install'],
    [typeCheckerSilentError(), 'TypeScript did not answer: the types are not checked, run the check again'],
  ] as const) {
    const { errors, warnings, exitCode } = await checkOf(setup({ files: { ...BAD_CHANGE, [HELPER]: '' }, checker: new FakeTypeChecker({ failure }) }));
    assert.deepEqual({ errors, warnings, exitCode }, { errors: ['changes/DC-001-first.md: status must be in-progress | done', message], warnings: [JSON_TEXTS, 'no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design'], exitCode: 1 });
  }
});

test('check: a type checker that fails otherwise stops the check', async () => {
  const failure = new TypeError('a defect');
  await assert.rejects(checkOf(setup({ files: { [HELPER]: '' }, checker: new FakeTypeChecker({ failure }) })), (error) => error === failure);
});

test('check: the use case leaves the type checker open: it serves the next check', async () => {
  const set = setup({ files: { [HELPER]: '' } });
  await checkOf(set);
  assert.deepEqual((await checkOf(set)).errors, []);
  assert.deepEqual([set.checker.checked.length, set.checker.closes], [2, 0]);
});

test('check: a script the server refuses is given to the type checker, its own type problems left out', async () => {
  const other = 'ui/pages/home/other.ts';
  const problems = [{ path: HELPER, line: 1, code: 1127, message: 'Invalid character.' }, { path: other, line: 2, code: 2322, message: 'Wrong.' }];
  const set = setup({ files: { [HELPER]: latinScript, [other]: WRONG_TYPE }, checker: new FakeTypeChecker({ problems }) });
  assert.deepEqual((await checkOf(set)).errors, ['pages/home/helper.ts is not UTF-8 text: save it as UTF-8 first', 'ui/pages/home/other.ts:2: Wrong. (TS2322)']);
  assert.equal(set.checker.checked[0]!.design.has(HELPER), true);
  const alone = setup({ files: { [HELPER]: latinScript }, checker: new FakeTypeChecker({ problems: [problems[0]!] }) });
  assert.deepEqual((await checkOf(alone)).errors, ['pages/home/helper.ts is not UTF-8 text: save it as UTF-8 first']);
});

test('check: a script longer than the server compiles is an error, its type problems left out; one at the limit is sound', async () => {
  const problems = [{ path: HELPER, line: 1, code: 2322, message: 'Wrong.' }];
  const run = (length: number) => checkOf(setup({ files: { [HELPER]: ' '.repeat(length) }, checker: new FakeTypeChecker({ problems }) }));
  assert.deepEqual((await run(5_000_000)).errors, ['ui/pages/home/helper.ts:1: Wrong. (TS2322)']);
  assert.deepEqual((await run(5_000_001)).errors, ['pages/home/helper.ts: The source is longer than 5 000 000 characters: it is not compiled']);
});

test('check: a password and a user name alone written in "delivery" are each a warning, and the check does not fail (DT-112)', async () => {
  const cases = [
    ['https://ana:s3cr3t@git.example.test/app.git', 'design.json: "delivery.repository" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.'],
    ['https://s3cr3t@git.example.test/app.git', 'design.json: "delivery.repository" holds a user name that may be a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If it is a password or token and this file was ever committed or delivered with it, revoke it: git\'s history still holds it.'],
  ];
  for (const [repository, warning] of cases) {
    const result = await setup({ config: { ...CONFIG, delivery: { repository } } }).check.execute({ designDir: 'content' });
    assert.deepEqual([result.errors, result.warnings.filter((text) => text.startsWith('design.json: "delivery')), result.exitCode], [[], [warning], 0]);
    assert.equal(result.lines.join('\n').match(/s3cr3t|\bana\b/g), null);
  }
});

test('check: a password outside "delivery" and a key written twice are warnings, with no "delivery" either; a clean file has none (DT-112)', async () => {
  const address = 'https://ana:s3cr3t@git.example.test/app.git';
  const credentialsOf = async (design: SetupOptions) => {
    const result = await setup(design).check.execute({ designDir: 'content' });
    assert.deepEqual([result.errors, result.exitCode], [[], 0]);
    assert.equal(result.lines.join('\n').match(/s3cr3t|\bana\b/g), null);
    return result.warnings.filter((text) => text.startsWith('design.json: '));
  };
  assert.deepEqual(await credentialsOf({ config: { ...CONFIG, delivery_old: { repository: address } } }), ['design.json: "delivery_old.repository" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.']);
  const twice = JSON.stringify(CONFIG).replace('{', `{"homepage":"${address}","homepage":"https://git.example.test/",`);
  assert.deepEqual(await credentialsOf({ files: { 'design.json': twice } }), ['design.json: a key is written twice, and a value that is not read holds a password, a token or a user name that may be one: the deliver command refuses the ui part, which sends this file. Write each key once. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.']);
  assert.deepEqual(await credentialsOf({ config: { ...CONFIG, homepage: 'https://ana.example.test/' } }), []);
});
