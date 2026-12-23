// The rules of `npm run check` about the structure of design.json and the files it promises (core/check-design.mts): exact
// texts and order of 0.1.x, one pinned problem per branch; data built here, never the design folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ThemeInput } from '../../dist/toolkit/tools/core/check-design.mjs';
import type { DesignConfig, DesignEntry } from '../../dist/toolkit/lib/core/design-config.js';
import {
  checkedSpaces, deliveryProblems, developmentDocs, developmentWarnings, featureProblems, folderErrors, folderNameErrors, folderProbes,
  inSpaces, ownSpaces, registrationErrors, requiredFiles, spaceFolderProbes, spaceProblems, specErrors, specProbes, themeIdOf, themeProblems, tokensOf,
  unsafeNameErrors, shadowedScriptWarnings,
} from '../../dist/toolkit/tools/core/check-design.mjs';

// Each `!` below: the test builds or reads that element just above, so it is there.

const base = { pages: [] as DesignEntry[], components: [] as DesignEntry[], languages: ['en'], defaultLanguage: 'en' } as DesignConfig;

test('the spaces are the shared one, then each space of design.json that has a text id', () => {
  assert.deepEqual(checkedSpaces(base), [{ id: '' }]);
  // @ts-expect-error: a hole, a numeric id and a space with no id
  assert.deepEqual(checkedSpaces({ ...base, spaces: [{ id: 'a', title: 'A' }, null, { id: 3 }, { title: 'x' }] }), [{ id: '' }, { id: 'a', title: 'A' }]);
  assert.deepEqual(inSpaces([{ id: '' }, { id: 'a/b' }], ['pages', 'styles']), [
    { space: '', folders: ['pages', 'styles'] },
    { space: 'a/b', folders: ['a/b/pages', 'a/b/styles'] },
  ]);
});

test('a page folder needs three files, a component folder five', () => {
  assert.deepEqual(requiredFiles('pages', 'home'), ['index.html', 'page.md', 'screens.json']);
  assert.deepEqual(requiredFiles('components', 'btn'), ['btn.js', 'btn.css', 'btn.md', 'demo.html', 'screens.json']);
  assert.deepEqual(folderProbes('pages', [{ id: 'home' }, { id: 'in', space: 'a' }] as DesignEntry[]), ['pages/home/index.html', 'pages/home/page.md', 'pages/home/screens.json', 'a/pages/in/index.html', 'a/pages/in/page.md', 'a/pages/in/screens.json']);
});

const spaces = [{ id: '' }, { id: 'a' }];
const okPage = (id: string, extra: Partial<DesignEntry> = {}): DesignEntry => ({ id, status: 'draft', ...extra });
const files = (kind: Parameters<typeof folderProbes>[0], entries: DesignEntry[]) => new Set(folderProbes(kind, entries));

test('folders: a clean design has no error', () => {
  const entries = [okPage('home'), okPage('in', { space: 'a' })];
  assert.deepEqual(folderErrors({ kind: 'pages', entries, spaces, present: new Map([['', ['home']], ['a', ['in']]]), existing: files('pages', entries) }), []);
});

test('folders: a declared folder missing, a file missing, a folder not declared (in the shared space and in a space)', () => {
  const entries = [okPage('gone'), okPage('half'), okPage('lost', { space: 'a' })];
  const existing = files('pages', entries);
  existing.delete('pages/half/page.md');
  assert.deepEqual(folderErrors({ kind: 'pages', entries, spaces, present: new Map([['', ['half', 'extra']], ['a', ['stray']]]), existing }), [
    'pages/gone: declared in design.json, folder missing',
    'pages/half/page.md: missing',
    'pages/extra: folder not declared in design.json',
    'a/pages/lost: declared in design.json, folder missing',
    'a/pages/stray: folder not declared in design.json (with "space": "a")',
  ]);
});

test('folders: a space with no folder at all, and a component folder, are read the same way', () => {
  const entries = [okPage('btn')];
  const existing = files('components', entries);
  existing.delete('components/btn/demo.html');
  assert.deepEqual(folderErrors({ kind: 'components', entries, spaces, present: new Map([['', ['btn']]]), existing }), ['components/btn/demo.html: missing']);
});

test('folders: an id declared twice (a page per space, a component in the whole design)', () => {
  const pages = [okPage('p'), okPage('p'), okPage('p', { space: 'a' })];
  assert.deepEqual(folderErrors({ kind: 'pages', entries: pages, spaces: [{ id: '' }], present: new Map([['', ['p']]]), existing: files('pages', pages) }), ['design.json: the page p is declared twice in the shared space']);
  const inSpace = [okPage('p', { space: 'a' }), okPage('p', { space: 'a' })];
  assert.deepEqual(folderErrors({ kind: 'pages', entries: inSpace, spaces: [{ id: 'a' }], present: new Map([['a', ['p']]]), existing: files('pages', inSpace) }), ['design.json: the page p is declared twice in a']);
  const components = [okPage('c'), okPage('c', { space: 'a' })];
  assert.deepEqual(folderErrors({ kind: 'components', entries: components, spaces: [], present: new Map(), existing: new Set() }), ['design.json: the component c is declared twice (an id is unique in the whole design)']);
});

test('folders: a status is draft, review or validated, a validated one has its date', () => {
  // @ts-expect-error: "done" is not a status
  const entries = [okPage('a', { status: 'review' }), okPage('b', { status: 'done' }), okPage('c', { status: 'validated' }), okPage('d', { status: 'validated', validatedOn: '2026-01-01' }), okPage('e', { status: undefined, space: 'a' })];
  assert.deepEqual(folderErrors({ kind: 'pages', entries, spaces: [], present: new Map(), existing: new Set() }), [
    'pages/b: status must be draft, review or validated',
    'pages/c: validated without validatedOn',
    'a/pages/e: status must be draft, review or validated',
  ]);
});

const directory = (name: string, parent: string) => ({ name, parent });

test('spaces: a good design has no problem', () => {
  // every platform the design accepts, and none (CR-19), and a folder of a space that is not itself a page or a component folder
  const config = { ...base, spaces: [{ id: 'a', title: 'A', platform: 'web' }, { id: 'a/b', title: 'B' }, { id: 'm', title: 'M', platform: 'mobile' }, { id: 'd', title: 'D', platform: 'desktop' }], pages: [{ id: 'p', space: 'a' }], components: [{ id: 'c' }] } as DesignConfig;
  assert.deepEqual(spaceFolderProbes(config), ['a', 'a/b', 'm', 'd']);
  assert.deepEqual(spaceProblems({ config, spaceFolders: new Set(['a', 'a/b', 'm', 'd']), directories: [directory('pages', 'a'), directory('components', ''), directory('other', 'x')] }), { errors: [], warnings: [] });
});

test('spaces: a design with no "spaces" has none to probe and nothing to say', () => {
  assert.deepEqual(spaceFolderProbes(base), []);
  assert.deepEqual(spaceProblems({ config: base, spaceFolders: new Set(), directories: [] }), { errors: [], warnings: [] });
  assert.deepEqual(spaceProblems({ config: { ...base, spaces: undefined }, spaceFolders: new Set(), directories: [] }), { errors: [], warnings: [] });
});

test('spaces: only the spaces of design.json, the shared one left out', () => {
  assert.deepEqual(ownSpaces([{ id: '' }, { id: 'a' }, { id: 'b' }]), [{ id: 'a' }, { id: 'b' }]);
  assert.deepEqual(ownSpaces([{ id: '' }]), []);
});

test('spaces: an invalid id, a space declared twice, a missing title, an unknown platform, a missing folder', () => {
  const config = { ...base, spaces: [{ id: 'Bad Id', title: 'x' }, null, { id: 'a', title: ' ', platform: 'tv' }, { id: 'a', title: 'A' }, { id: 'c', title: 'C', platform: 'mobile' }] } as DesignConfig; // a hole, a wrong id, title and platform
  assert.deepEqual(spaceFolderProbes(config), ['Bad Id', 'a', 'a', 'c']);
  assert.deepEqual(spaceProblems({ config, spaceFolders: new Set(['a']), directories: [] }), {
    errors: [
      'design.json: space Bad Id: A space is kebab-case names separated by / (client, client/web): Bad Id',
      'design.json: space undefined: A space is kebab-case names separated by / (client, client/web): undefined',
      'design.json: the space a needs a "title"',
      'design.json: the "platform" of the space a is web, mobile or desktop',
      'design.json: the space a is declared twice',
    ],
    warnings: ['c/: declared in design.json "spaces", folder missing'],
  });
});

test('spaces: a space needs the space above it; a page or a component names a declared space; a folder holding pages is a space', () => {
  const config = { ...base, spaces: [{ id: 'a/b', title: 'B' }], pages: [{ id: 'p', space: 'zz' }, { id: 'q', space: '' }], components: [{ id: 'c', space: 'a/b' }, { id: 'd', space: 'y' }] } as DesignConfig;
  const directories = [directory('pages', 'x'), directory('components', 'a/b'), directory('pages', 'q/z'), directory('pages', 'shared/z'), directory('pages', ''), directory('components', 'y')];
  assert.deepEqual(spaceProblems({ config, spaceFolders: new Set(['a/b']), directories }), {
    errors: [
      'design.json: the space a/b needs the space a above it in "spaces"',
      'design.json: p is in the space zz, not declared in "spaces"',
      'design.json: d is in the space y, not declared in "spaces"',
      'x/pages: in a folder that is not a space of design.json "spaces"',
      'q/z/pages: in a folder that is not a space of design.json "spaces"',
      'y/components: in a folder that is not a space of design.json "spaces"',
    ],
    warnings: [],
  });
});

test('spaces: a reserved folder name anywhere in the path of a folder holding pages makes it skipped, first part or later', () => {
  const directories = [directory('pages', 'shared'), directory('pages', 'a/pages'), directory('components', 'x/spec/y'), directory('pages', 'a/q')];
  assert.deepEqual(spaceProblems({ config: base, spaceFolders: new Set(), directories }), { errors: ['a/q/pages: in a folder that is not a space of design.json "spaces"'], warnings: [] });
});

test('registrations: each component is imported by the index and the stylesheet of its space', () => {
  const config = { components: [{ id: 'a' }, { id: 'b' }, { id: 'c', space: 'x' }, { id: 'd', space: 'y' }] } as DesignConfig;
  const registries = new Map([
    ['', { scripts: "import './a/a.js';", styles: "@import '/components/a/a.css';" }],
    ['x', { scripts: '', styles: '' }],
  ]);
  assert.deepEqual(registrationErrors({ config, spaces: [{ id: '' }, { id: 'x' }, { id: 'y' }, { id: 'z' }], registries }), [
    'components/index.js: b not imported',
    'components/components.css: b not imported',
    'x/components/index.js: c not imported',
    'x/components/components.css: c not imported',
    'y/components/index.js: d not imported',
    'y/components/components.css: d not imported',
  ]);
});

test('the spec page: the shared one is required, a space may have its own, with its screens.json', () => {
  const all = [{ id: '' }, { id: 'a' }, { id: 'b' }];
  assert.deepEqual(specProbes(all), ['spec/index.html', 'spec/screens.json', 'a/spec', 'a/spec/screens.json', 'b/spec', 'b/spec/screens.json']);
  assert.deepEqual(specErrors(all, new Set(specProbes(all))), []);
  assert.deepEqual(specErrors(all, new Set(['a/spec', 'b/spec', 'b/spec/screens.json'])), [
    'spec/index.html: missing (the design specification page)',
    'spec/screens.json: missing (the design specification page)',
    'a/spec/screens.json: missing',
  ]);
});

test('delivery: absent is fine; a repository is required, base and folder are texts, unknown parts warn', () => {
  assert.deepEqual(deliveryProblems({}), { errors: [], warnings: [] });
  assert.deepEqual(deliveryProblems({ delivery: { repository: 'git@x:y.git', base: 'main', folder: 'd', paths: { ui: 'a', architecture: 'b', documents: 'c' } } }), { errors: [], warnings: [] });
  // @ts-expect-error: a base and a folder that are numbers
  assert.deepEqual(deliveryProblems({ delivery: { repository: ' ', base: 1, folder: 2, paths: { ui: 'a', other: 'b' } } }), {
    errors: ['design.json: "delivery.repository" is the developers\' repository (a git URL or a local path)', 'design.json: "delivery.base" is a text', 'design.json: "delivery.folder" is a text'],
    warnings: ['design.json: "delivery.paths" has an unknown part other'],
  });
  // @ts-expect-error: a null delivery
  assert.deepEqual(deliveryProblems({ delivery: null }).errors, ['design.json: "delivery.repository" is the developers\' repository (a git URL or a local path)']);
});

test('delivery: a credential in an address is a warning that names its key and never the address (DT-112)', () => {
  const delivery = { repository: 'https://s3cr3t@h.test/x.git', paths: { other: 'b' }, parts: { documents: { repository: 'https://ana:s3cr3t@h.test/x.git' } } };
  assert.deepEqual(deliveryProblems({ delivery }), {
    errors: [],
    warnings: [
      'design.json: "delivery.paths" has an unknown part other',
      'design.json: "delivery.parts.documents.repository" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.',
      'design.json: "delivery.repository" holds a user name that may be a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If it is a password or token and this file was ever committed or delivered with it, revoke it: git\'s history still holds it.',
    ],
  });
});

test('delivery: a warning shows no key that holds a credential, nor a control character of a key (DT-112)', () => {
  const address = 'https://ana:s3cr3t@h.test/x';
  const delivery = { repository: '../dev', parts: { [address]: { repository: address }, 'a\u001bb': { repository: 'https://s3cr3t@h.test/x' } } };
  assert.deepEqual(deliveryProblems({ delivery }).warnings, [
    'design.json: "delivery.parts.<key with a credential>" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.',
    'design.json: "delivery.parts.<key with a credential>.repository" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.',
    'design.json: "delivery.parts.a\\u001bb.repository" holds a user name that may be a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If it is a password or token and this file was ever committed or delivered with it, revoke it: git\'s history still holds it.',
  ]);
});

test('delivery: an unknown part of "paths" that holds a credential is not shown (DT-112)', () => {
  const delivery = { repository: '../dev', paths: { 'https://ana:s3cr3t@h.test/x': 'design', 'https://ana:s3/cr3t@h.test/x': 'design' } };
  const { warnings } = deliveryProblems({ delivery });
  assert.deepEqual(warnings.slice(0, 2), ['design.json: "delivery.paths" has an unknown part <key with a credential>', 'design.json: "delivery.paths" has an unknown part <key with a credential>']);
  assert.doesNotMatch(warnings.join('\n'), /s3|cr3t/);
});

test('folder names: "folder" of an entry and "folders" of the design and of its spaces', () => {
  assert.deepEqual(folderNameErrors({ ...base, pages: [{ id: 'p', folder: 'mobile/onboarding' }, { id: 'q' }], components: [{ id: 'c', folder: 'Bad' }, { id: 'd', folder: 3 }] } as unknown as DesignConfig /* a folder that is a number, entries with no status */), [
    'design.json: "folder" of c is kebab-case folders (mobile/onboarding)',
    'design.json: "folder" of d is kebab-case folders (mobile/onboarding)',
  ]);
  const config = {
    ...base,
    folders: { pages: ['ok', 'a/b'], components: [], tokens: [] },
    spaces: [{ id: 'a', folders: [] }, { id: 'b', folders: { pages: 'x', components: ['Up'] } }, { id: 'c', folders: { pages: ['fine'] } }, { id: 'd' }],
  } as unknown as DesignConfig; // wrong "folders" of the design and of its spaces
  assert.deepEqual(folderNameErrors(config), [
    'design.json: "folders": tokens is not a part with folders (pages, components)',
    'design.json: "folders" of the space a is { "pages": [...], "components": [...] }',
    'design.json: "folders" of the space b: pages is a list of kebab-case folders (mobile/onboarding)',
    'design.json: "folders" of the space b: components is a list of kebab-case folders (mobile/onboarding)',
  ]);
  // @ts-expect-error: "folders" that is a list
  assert.deepEqual(folderNameErrors({ ...base, folders: ['x'] }), ['design.json: "folders" is { "pages": [...], "components": [...] }']);
  // @ts-expect-error: a folder that is a number
  assert.deepEqual(folderNameErrors({ ...base, folders: { pages: [3] } }), ['design.json: "folders": pages is a list of kebab-case folders (mobile/onboarding)']);
});

test('features: absent is fine, an object of booleans, an unknown part warns', () => {
  assert.deepEqual(featureProblems({}), { errors: [], warnings: [] });
  assert.deepEqual(featureProblems({ features: { ui: true, architecture: false } }), { errors: [], warnings: [] });
  assert.deepEqual(featureProblems({ features: { ui: false, wireframes: false, architecture: true, documents: true } }), { errors: [], warnings: [] }, 'every part the design accepts');
  // @ts-expect-error: features that are a list
  assert.deepEqual(featureProblems({ features: [] }), { errors: ['design.json: "features" is an object such as { "architecture": false }'], warnings: [] });
  // @ts-expect-error: features that are a text
  assert.deepEqual(featureProblems({ features: 'yes' }).errors, ['design.json: "features" is an object such as { "architecture": false }']);
  // @ts-expect-error: values that are not booleans
  assert.deepEqual(featureProblems({ features: { wireframes: 'no', other: true, documents: 1 } }), {
    errors: ['design.json: "features.wireframes" must be true or false', 'design.json: "features.documents" must be true or false'],
    warnings: ['design.json: "features" has an unknown part other (ui, wireframes, architecture, documents)'],
  });
});

test('development sections: the target, then the headings of each page.md and component .md that exists', () => {
  const config = { pages: [{ id: 'home' }, { id: 'in', space: 'a' }, { id: 'none' }], components: [{ id: 'btn' }], target: {} } as DesignConfig;
  assert.deepEqual(developmentDocs(config), ['pages/home/page.md', 'a/pages/in/page.md', 'pages/none/page.md', 'components/btn/btn.md']);
  const texts = new Map([
    ['pages/home/page.md', '## How the design builds it\n## Implementing it\n'],
    ['a/pages/in/page.md', '# in\n## Implementing it'],
    ['components/btn/btn.md', 'nothing'],
  ]);
  assert.deepEqual(developmentWarnings(config, texts), [
    'design.json: no "target" (how the application\'s front end is built; see references/structure.md)',
    'a/pages/in/page.md: sections missing (How the design builds it)',
    'components/btn/btn.md: sections missing (How the design builds it, Implementing it)',
  ]);
  assert.deepEqual(developmentWarnings({ ...config, target: { frontend: 'react' } }, new Map()), []);
});

test('tokens and theme ids are read from the text and the path', () => {
  assert.deepEqual(tokensOf(':root {\n  --a: 1;\n  --b-c:2;\n  color: red;\n}\n  --d : 3'), ['--a', '--b-c', '--d']);
  assert.equal(themeIdOf('/x/tokens/themes/dark.css'), 'dark');
  assert.equal(themeIdOf('dark.css'), 'dark');
  assert.equal(themeIdOf('themes/dark.css.css'), 'dark.css');
});

type ThemeOver = Partial<Omit<ThemeInput, 'config'>> & { config?: { themes?: { id: string }[]; theme?: string } };
const themeInput = (over: ThemeOver = {}) => ({
  config: { themes: [{ id: 'dark' }] },
  spaces: [{ id: '' }],
  baseTokens: ':root {\n  --a: 1;\n}',
  themeFiles: [{ id: 'dark', text: ':root { --a: 2; }' }],
  themeExists: new Set(['dark']),
  levelTokens: new Map(),
  spaceThemeFiles: new Map(),
  ...over,
}) as ThemeInput;

test('themes: a clean design has no problem', () => {
  assert.deepEqual(themeProblems(themeInput()), { errors: [], warnings: [] });
});

test('themes: an unlisted theme file, unknown tokens, a listed theme without its file, an unlisted current theme', () => {
  assert.deepEqual(themeProblems(themeInput({ themeFiles: [{ id: 'other', text: ':root {\n  --a: 1;\n  --zz: 2;\n  --y: 3;\n}' }], themeExists: new Set(), config: { themes: [{ id: 'dark' }], theme: 'nope' } })), {
    errors: ['tokens/themes/other.css: theme not listed in design.json "themes"', 'design.json: theme dark has no tokens/themes/dark.css', 'design.json: "theme" nope is not a listed theme'],
    warnings: ['tokens/themes/other.css: tokens not in tokens.css (--zz, --y)'],
  });
  assert.deepEqual(themeProblems(themeInput({ config: { themes: [{ id: 'dark' }], theme: 'base' } })).errors, []);
  assert.deepEqual(themeProblems(themeInput({ config: { themes: [{ id: 'dark' }], theme: 'dark' } })).errors, []);
  assert.deepEqual(themeProblems(themeInput({ config: { theme: 'x' }, themeFiles: [], themeExists: new Set() })).errors, ['design.json: "theme" x is not a listed theme']);
});

test('themes: a space gives its own values to the tokens of its chain; an unlisted theme or an unknown token is reported', () => {
  const input = themeInput({
    spaces: [{ id: '' }, { id: 'a/b' }, { id: 'c' }],
    levelTokens: new Map([['', ':root {\n  --a: 1;\n}'], ['a', ':root {\n  --mid: 1;\n}'], ['a/b', ':root {\n  --own: 1;\n}']]),
    spaceThemeFiles: new Map([['a/b', [{ id: 'dark', text: ':root {\n  --a: 2;\n  --mid: 3;\n  --own: 4;\n  --nope: 5;\n}' }, { id: 'extra', text: '' }]]]),
  });
  assert.deepEqual(themeProblems(input), {
    errors: ['a/b/tokens/themes/extra.css: theme not listed in design.json "themes"'],
    warnings: ['a/b/tokens/themes/dark.css: tokens not in the tokens of its chain (--nope)'],
  });
});

test('themes: without tokens.css the tokens are not compared, the errors stay (an empty tokens.css is compared)', () => {
  const input: ThemeOver = {
    config: { themes: [{ id: 'dark' }], theme: 'nope' },
    spaces: [{ id: '' }, { id: 'a' }],
    themeFiles: [{ id: 'other', text: ':root {\n  --zz: 1;\n}' }],
    themeExists: new Set(),
    spaceThemeFiles: new Map([['a', [{ id: 'extra', text: ':root {\n  --yy: 1;\n}' }]]]),
  };
  const errors = [
    'tokens/themes/other.css: theme not listed in design.json "themes"',
    'design.json: theme dark has no tokens/themes/dark.css',
    'a/tokens/themes/extra.css: theme not listed in design.json "themes"',
    'design.json: "theme" nope is not a listed theme',
  ];
  assert.deepEqual(themeProblems(themeInput({ ...input, baseTokens: null })), { errors, warnings: [] });
  assert.deepEqual(themeProblems(themeInput({ ...input, baseTokens: '' })), {
    errors,
    warnings: ['tokens/themes/other.css: tokens not in tokens.css (--zz)', 'a/tokens/themes/extra.css: tokens not in the tokens of its chain (--yy)'],
  });
});

test('development sections: an id written ./zz names its document as written (0.1.x joined the path: pages/zz/page.md), accepted and pinned', () => {
  const config = { pages: [{ id: './zz' }], components: [] as DesignEntry[], target: { frontend: 'x' } } as DesignConfig;
  assert.deepEqual(developmentDocs(config), ['pages/./zz/page.md']);
  assert.deepEqual(developmentWarnings(config, new Map([['pages/./zz/page.md', '# zz\n']])), ['pages/./zz/page.md: sections missing (How the design builds it, Implementing it)']);
});

test('a name that cannot be part of a path, or holds a control character, is an error (DT-39)', () => {
  const config = {
    pages: [{ id: '../home' }, { id: 'a\\b' }, { id: './zz' }, { id: 'a//b' }, { id: 3 }, {}, null],
    components: [{ id: 'x/..' }, { id: 'ok' }],
    languages: ['en', '../fr', 'f\u0000r'],
    themes: [{ id: 'dark' }, { id: '..' }],
    viewports: { desktop: {}, '../up': {} },
  } as unknown as DesignConfig; // ids that are no names, a number, a hole, empty viewports
  const error = (value: string, what: string) => `design.json: "${value}" is not a name that can be used in a path (${what})`;
  assert.deepEqual(unsafeNameErrors(config), [
    error('../home', 'page id'), error('a\\b', 'page id'), error('x/..', 'component id'), error('../fr', 'language'), error('f\\u0000r', 'language'), error('..', 'theme id'), error('../up', 'viewport name'),
  ]);
  assert.deepEqual(unsafeNameErrors({}), []);
  // @ts-expect-error: every part of the wrong type
  assert.deepEqual(unsafeNameErrors({ pages: 'x', components: {}, languages: 'en', themes: null }), []);
});

test('the bounds of the control characters, and entries that are not there (DT-39)', () => {
  const error = (value: string) => `design.json: "${value}" is not a name that can be used in a path (language)`;
  const at = (code: number) => `a${String.fromCharCode(code)}`;
  assert.deepEqual(unsafeNameErrors({ languages: [at(0x1f), at(0x20), at(0x7e), at(0x7f), at(0x9f), at(0xa0)] }), [error('a\\u001f'), error('a\\u007f'), error('a\\u009f')]);
  // @ts-expect-error: entries that are holes
  assert.deepEqual(unsafeNameErrors({ components: [null], themes: [null] }), []);
});

test("folders: a component's script is <id>.js or <id>.ts; a page's files have no such twin", () => {
  const entries = [okPage('btn'), okPage('in', { space: 'a' })];
  assert.deepEqual(folderProbes('pages', [entries[0]!]) /* two entries above */, ['pages/btn/index.html', 'pages/btn/page.md', 'pages/btn/screens.json']);
  assert.deepEqual(folderProbes('components', [entries[1]!]), ['a/components/in/in.js', 'a/components/in/in.ts', 'a/components/in/in.css', 'a/components/in/in.md', 'a/components/in/demo.html', 'a/components/in/screens.json']);
  const present = new Map([['', ['btn']], ['a', ['in']]]);
  const existing = files('components', entries);
  existing.delete('components/btn/btn.js');
  existing.delete('a/components/in/in.ts');
  assert.deepEqual(folderErrors({ kind: 'components', entries, spaces, present, existing }), []);
  existing.delete('components/btn/btn.ts');
  assert.deepEqual(folderErrors({ kind: 'components', entries, spaces, present, existing }), ['components/btn/btn.js: missing']);
});

test('registration: a space whose scripts are index.ts is named by it, the imports still by .js', () => {
  const config = { components: [{ id: 'btn' }, { id: 'in', space: 'a' }] } as DesignConfig;
  const registries = new Map([
    ['', { scripts: "import './btn/btn.ts';\n", styles: "@import url('/components/btn/btn.css');\n", typedScripts: true }],
    ['a', { scripts: "import './in/in.js';\n", styles: "@import url('/a/components/in/in.css');\n", typedScripts: true }],
  ]);
  assert.deepEqual(registrationErrors({ config, spaces, registries }), ['components/index.ts: btn not imported']);
});

test('a .js beside a .ts is served in its place: a warning each, none for a declaration or for one of the two alone', () => {
  assert.deepEqual(shadowedScriptWarnings(['components/btn/btn.ts', 'components/btn/btn.js', 'a/pages/p/data.js', 'a/pages/p/data.ts', 'x.ts', 'y.js', 'z.d.ts', 'z.d.js', 'w.D.ts', 'w.D.js']), [
    'components/btn/btn.js: served instead of components/btn/btn.ts (delete one of the two)',
    'a/pages/p/data.js: served instead of a/pages/p/data.ts (delete one of the two)',
  ]);
});
