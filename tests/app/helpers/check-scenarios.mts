// The designs of tests/app/check.test.mts, each with the lines `npm run check` prints for it and its exit code, as 0.1.x prints them
// (they were checked against the command on the same files). `files` changes the valid design (null removes a file), `times` gives
// the modification time of the files that have one (the screenshots against the files they show, the canvases against their
// images), `shapes` the shapes of the toolkit. A path of the label of a stylesheet is written with `/` (0.1.x used the separator of
// the system there).
import { CONFIG, SECTIONS, validDesign } from './check-design.mts';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const SHOT = { 'ui/screenshots/pages/home/default.png': 'png', 'ui/screenshots/components/button/default.png': 'png' };
export const CHANGE = (fields: Record<string, string>) => `---\n${Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n')}\n---\n# Change\n`;
export const DONE = { id: 'DC-001', title: 'First', status: 'done', design: 'validated', backlog: 'not-synced', ticket: 'none', syncedOn: 'none' };
/** The same time (ms) for every path given. */
const at = (time: number, paths: readonly string[]) => Object.fromEntries(paths.map((path) => [path, time]));
/** The base shapes of the toolkit (toolkit/shapes/), by name: the message of an unknown shape lists them. */
const BASE_SHAPES = ['browser', 'circle', 'cloud', 'database', 'diamond', 'document', 'mobile', 'note', 'queue', 'rect', 'rounded', 'server', 'text', 'user', 'zone'];
const shapesNamed = (names: readonly string[]) => Object.fromEntries(names.map((name) => [`shapes/${name}.svg`, '<svg viewBox="0 0 160 80"><rect/></svg>']));
/** The designs keep their texts in JSON: the line every one of them gets. */
const JSON_TEXTS = 'warning: i18n/: texts in JSON, still read; the migrate command converts them to typed texts';
const WIREFRAME = (id: string) => json({ id, title: 'Home', screens: [] });

export type Scenario = {
  name: string;
  config?: object;
  files?: Record<string, string | null>;
  times?: Record<string, number>;
  shapes?: Record<string, string>;
  expected: string[];
  exitCode: 0 | 1;
};

export const SCENARIOS: Scenario[] = [
  {
    name: 'a valid design with no screenshots yet',
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      '\nDesign check: OK',
    ],
    exitCode: 0,
  },
  {
    name: 'screenshots as old as the files they show',
    files: SHOT,
    times: { ...at(900, ['ui/pages/home/screens.json', 'ui/components/button/button.js', 'ui/components/button/button.css', 'ui/components/button/demo.html', 'ui/components/button/screens.json']), 'ui/screenshots/pages/home/default.png': 1000, 'ui/screenshots/components/button/default.png': 1000, 'ui/pages/home/index.html': 1000, 'ui/pages/home/page.md': 5000 },
    expected: [
      JSON_TEXTS,
      '\nDesign check: OK',
    ],
    exitCode: 0,
  },
  {
    // read once from the check of 0.1.x (HEAD) on the same files, with the same times (CR-11)
    name: 'screenshots of the components only: the pages have none yet, the component one is older than its stylesheet',
    files: { 'ui/screenshots/components/button/default.png': 'png' },
    times: { ...at(500, ['ui/components/button/button.js', 'ui/components/button/demo.html', 'ui/components/button/screens.json']), 'ui/components/button/button.css': 2000, 'ui/screenshots/components/button/default.png': 1000 },
    expected: [
      JSON_TEXTS,
      'warning: pages/home: no screenshot yet (npm run shoot)',
      'warning: components/button: screenshots older than the design (npm run shoot)',
      '\nDesign check: OK',
    ],
    exitCode: 0,
  },
  {
    name: 'canvases: a folder named like a diagram file is read as nothing',
    files: { 'architecture/diagrams/odd.json/inner.txt': 'x' },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: architecture/diagrams/odd.json: No such file: architecture/diagrams/odd.json',
      '\n1 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'screenshots older than the files they show, and none for one entry',
    files: { 'ui/screenshots/pages/home/default.png': 'png', 'ui/screenshots/pages/home/other.png': 'png', 'ui/screenshots/components/other/x.png': 'png' },
    times: { 'ui/screenshots/pages/home/default.png': 999, 'ui/screenshots/pages/home/other.png': 2000, 'ui/pages/home/index.html': 1000, 'ui/pages/home/screens.json': 500 },
    expected: [
      JSON_TEXTS,
      'warning: pages/home: screenshots older than the design (npm run shoot)',
      'warning: components/button: no screenshot yet (npm run shoot)',
      '\nDesign check: OK',
    ],
    exitCode: 0,
  },
  {
    name: 'files and registration missing',
    files: { 'ui/pages/home/page.md': null, 'ui/pages/home/screens.json': null, 'ui/components/button/demo.html': null, 'ui/components/index.js': '', 'ui/components/components.css': null, 'ui/spec/index.html': null, 'ui/spec/screens.json': null },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: pages/home/page.md: missing',
      'error: pages/home/screens.json: missing',
      'error: components/button/demo.html: missing',
      'error: components/index.js: button not imported',
      'error: components/components.css: button not imported',
      'error: spec/index.html: missing (the design specification page)',
      'error: spec/screens.json: missing (the design specification page)',
      '\n7 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'texts: a language missing a key, a key used and not defined, a key never used',
    files: {
      'ui/i18n/fr.json': json({ 'home.extra': 'Plus' }),
      'ui/i18n/en.json': json({ 'home.title': 'Home', 'home.unused': 'Unused' }),
      'ui/pages/home/index.html': '<h1 data-i18n="home.title">Home</h1><p data-i18n="home.nope">x</p>\n',
    },
    expected: [
      JSON_TEXTS,
      'warning: i18n: home.unused is not used',
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: i18n/fr.json: missing home.title',
      'error: i18n/fr.json: missing home.unused',
      'error: i18n/fr.json: home.extra not in en.json',
      'error: ui/pages/home/index.html: text key home.nope not in the en.json of i18n/',
      '\n4 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'styles: a raw value, an inline style, hand-written markup of a component',
    files: {
      'ui/styles/base.css': 'body { color: #fff; margin: 13px; }\n',
      'ui/components/button/button.css': '.button { background: rgb(1, 2, 3); }\n',
      'ui/pages/home/index.html': '<h1 data-i18n="home.title" style="x: 1">Home</h1><button class="button">Go</button>\n',
      'ui/components/button/button.md': `${SECTIONS}\n\`\`\`html\n<button class="button">Go</button>\n\`\`\`\n`,
    },
    expected: [
      JSON_TEXTS,
      'warning: ui/pages/home/index.html: component markup written by hand (button), use the ds- element',
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: ui/components/button/button.css:1: raw color, use a token',
      'error: ui/styles/base.css:1: raw color, use a token',
      'error: ui/styles/base.css:1: raw size, use a token',
      'error: ui/pages/home/index.html: inline style, use a class',
      '\n4 error(s)',
    ],
    exitCode: 1,
  },
  {
    // the files are found in the order of the recursive readdir of Node (the last folder met first): home before about, though about comes first by name
    // (the lines were produced by running toolkit/tools/check.mjs of 0.1.x on the same files)
    name: 'styles: two page folders with a raw value each, found in the order of the recursive readdir of Node',
    config: { ...CONFIG, pages: [{ id: 'home', title: 'Home', status: 'draft' }, { id: 'about', title: 'About', status: 'draft' }] },
    files: {
      'ui/pages/about/index.html': '<h1 data-i18n="home.title">About</h1>\n',
      'ui/pages/about/page.md': SECTIONS,
      'ui/pages/about/screens.json': '[]\n',
      'ui/pages/about/about.css': 'a { color: #fff; }\n',
      'ui/pages/home/home.css': 'a { color: #eee; }\n',
    },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: ui/pages/home/home.css:1: raw color, use a token',
      'error: ui/pages/about/about.css:1: raw color, use a token',
      '\n2 error(s)',
    ],
    exitCode: 1,
  },
  {
    // 0.1.x said `EISDIR: illegal operation on a directory, read` here (the file system's own text); the settled file-missing text stands for it
    name: 'canvases: a folder named like a wireframe file is read as nothing',
    files: { 'ui/wireframes/x.json/y.txt': '' },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: wireframes/x.json: No such file: ui/wireframes/x.json',
      '\n1 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'design.json: delivery, features, folders, status, no target',
    config: { ...CONFIG, target: undefined, delivery: { paths: { ui: true, mystery: true } }, features: { ui: 'yes', odd: true }, folders: { pages: ['a//b'], components: 'x', stray: [] }, pages: [{ id: 'home', title: 'Home', status: 'validated', folder: 'Bad Folder' }], components: [{ id: 'button', title: 'Button', status: 'odd' }] },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      "warning: design.json: no \"target\" (how the application's front end is built; see references/structure.md)",
      'warning: design.json: "features" has an unknown part odd (ui, wireframes, architecture, documents)',
      'warning: design.json: "delivery.paths" has an unknown part mystery',
      'error: pages/home: validated without validatedOn',
      'error: components/button: status must be draft, review or validated',
      'error: design.json: "features.ui" must be true or false',
      'error: design.json: "folder" of home is kebab-case folders (mobile/onboarding)',
      'error: design.json: "folders": pages is a list of kebab-case folders (mobile/onboarding)',
      'error: design.json: "folders": components is a list of kebab-case folders (mobile/onboarding)',
      'error: design.json: "folders": stray is not a part with folders (pages, components)',
      "error: design.json: \"delivery.repository\" is the developers' repository (a git URL or a local path)",
      '\n8 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'development documents without their sections, and a finished change without its sections',
    files: { 'ui/pages/home/page.md': '# Home\n', 'ui/components/button/button.md': '# Button\n\n## Implementing it\n', 'ui/changes/DC-001-first.md': CHANGE(DONE) },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'warning: changes/DC-001-first.md: sections missing (What changed, Why)',
      'warning: pages/home/page.md: sections missing (How the design builds it, Implementing it)',
      'warning: components/button/button.md: sections missing (How the design builds it)',
      'warning: changes/DC-001-first.md: done but not in the backlog yet (npm run status)',
      '\nDesign check: OK',
    ],
    exitCode: 0,
  },
  {
    name: 'the journal: errors and what is left to carry',
    files: {
      'ui/changes/DC-001-first.md': `${CHANGE(DONE)}\n## What changed\n\n## Why\n`,
      'ui/changes/DC-002-second.md': CHANGE({ id: 'DC-003', title: 'Second', status: 'odd', design: 'draft', backlog: 'synced', ticket: 'none', syncedOn: 'none' }),
      'ui/changes/DC-004-third.md': 'no front matter\r\n',
      'ui/changes/DC-005-fourth.md': CHANGE({ ...DONE, id: 'DC-001', title: 'Fourth', status: 'in-progress' }).replace(/\n/g, '\r\n'),
      'ui/changes/notes.txt': 'not a change',
      'ui/DECISIONS.md': '## D-001 · One\n- Decision: x\n- Why: y\n- Memory: not synced\n\n## D-001 · Same id\n- Decision: x\n\n## bad · Odd\n- Decision: a\n- Why: b\n- Memory: synced 2026-01-01\n',
    },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'warning: changes/DC-001-first.md: done but not in the backlog yet (npm run status)',
      'warning: DECISIONS.md: 2 decision(s) not in the shared memory yet (npm run status)',
      'error: changes/DC-002-second.md: id DC-003 does not match the file name',
      'error: changes/DC-002-second.md: status must be in-progress | done',
      'error: changes/DC-002-second.md: synced needs a ticket and a syncedOn date',
      'error: changes/DC-004-third.md: no front matter',
      'error: changes/DC-005-fourth.md: id DC-001 does not match the file name',
      'error: changes: DC-001 used twice',
      'error: DECISIONS.md: D-001 used twice',
      'error: DECISIONS.md: D-001 needs Decision, Why and Memory lines',
      'error: DECISIONS.md: "bad" is not an id like D-001',
      '\n9 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'spaces: declared, missing, undeclared, with their own folders',
    config: {
      ...CONFIG,
      spaces: [{ id: 'client', title: 'Client' }, { id: 'client/web', title: 'Web', platform: 'tv' }, { id: 'Bad Id', title: 'x' }, { id: 'client' }, { id: 'ghost/deep', title: 'Ghost' }, { id: 'kiosk', title: 'Kiosk' }],
      pages: [{ id: 'home', title: 'Home', status: 'draft' }, { id: 'shop', title: 'Shop', status: 'draft', space: 'nope' }, { id: 'cart', title: 'Cart', status: 'draft', space: 'client/web' }],
    },
    files: {
      'ui/stray/pages/x/index.html': '<p></p>',
      'ui/client/web/pages/cart/index.html': '<p data-i18n="cart.title" style="x: 1"></p><my-card></my-card>',
      'ui/client/web/spec/index.html': '<p></p>',
      'ui/kiosk/spec/screens.json': '[]',
      'ui/client/tokens/tokens.css': ':root { --color-a: #111111; }\n',
      'ui/styles/extra.css': 'a { color: #fff; }\n',
    },
    expected: [
      'warning: ghost/deep/: declared in design.json "spaces", folder missing',
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: design.json: the "platform" of the space client/web is web, mobile or desktop',
      'error: design.json: space Bad Id: A space is kebab-case names separated by / (client, client/web): Bad Id',
      'error: design.json: the space client is declared twice',
      'error: design.json: the space client needs a "title"',
      'error: design.json: the space ghost/deep needs the space ghost above it in "spaces"',
      'error: design.json: shop is in the space nope, not declared in "spaces"',
      'error: stray/pages: in a folder that is not a space of design.json "spaces"',
      'error: client/web/pages/cart/page.md: missing',
      'error: client/web/pages/cart/screens.json: missing',
      'error: client/web/spec/screens.json: missing',
      'error: ui/client/web/pages/cart/index.html: text key cart.title not in the en.json of its chain (i18n, client/i18n, client/web/i18n)',
      'error: ui/styles/extra.css:1: raw color, use a token',
      'error: ui/client/web/pages/cart/index.html: inline style, use a class',
      '\n13 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'themes: listed, declared, with unknown tokens',
    config: { ...CONFIG, themes: [{ id: 'dark', title: 'Dark' }, { id: 'ghost', title: 'Ghost' }] },
    files: { 'ui/tokens/themes/dark.css': ':root { --color-zz: #000000; }\n', 'ui/tokens/themes/other.css': ':root { --color-ink: #000000; }\n' },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: tokens/themes/other.css: theme not listed in design.json "themes"',
      'error: design.json: theme ghost has no tokens/themes/ghost.css',
      '\n2 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'canvases: wireframes and diagrams, their images and the shapes',
    files: {
      'architecture/diagrams/bad.json': '[]',
      'architecture/diagrams/links.json': json({ id: 'links', title: 'L', nodes: [{ id: 'a', shape: 'rect', x: 0, y: 0, w: 10, h: 10, label: 'A' }], links: [{ from: 'a', to: 'zz' }] }),
      'architecture/diagrams/links.svg': '<svg/>',
      'architecture/diagrams/mobile/app.json': json({ id: 'mobile/app', title: 'App', nodes: [], links: [] }),
      'architecture/diagrams/mobile/app.svg': '<svg/>',
      'architecture/diagrams/stale.json': json({ id: 'stale', title: 'S', nodes: [], links: [] }),
      'architecture/diagrams/stale.svg': '<svg/>',
      'architecture/diagrams/ghost.json': json({ id: 'ghost', title: 'G', nodes: [{ id: 'a', shape: 'ghost', x: 0, y: 0, w: 10, h: 10 }] }),
      'architecture/shapes/Bad Name.svg': '<svg/>',
      'architecture/shapes/weird.svg': 'not svg',
      'ui/wireframes/broken.json': '{nope',
      'ui/wireframes/other.json': WIREFRAME('mismatch'),
      'ui/wireframes/lonely.svg': '<svg/>',
      'ui/wireframes/mobile/in.json': WIREFRAME('mobile/in'),
      'ui/wireframes/fresh.json': WIREFRAME('fresh'),
      'ui/wireframes/fresh.svg': '<svg/>',
      'ui/wireframes/tight.json': WIREFRAME('tight'),
      'ui/wireframes/tight.svg': '<svg/>',
      'ui/wireframes/stale.json': WIREFRAME('stale'),
      'ui/wireframes/stale.svg': '<svg/>',
    },
    // an image 1000 ms older than its JSON is as new (fresh), 999 too (tight); 1001 older is not (stale)
    times: {
      ...at(1000, ['architecture/diagrams/bad.json', 'architecture/diagrams/links.json', 'architecture/diagrams/links.svg', 'architecture/diagrams/mobile/app.json', 'architecture/diagrams/mobile/app.svg', 'architecture/diagrams/ghost.json', 'ui/wireframes/broken.json', 'ui/wireframes/other.json', 'ui/wireframes/lonely.svg', 'ui/wireframes/mobile/in.json']),
      'architecture/diagrams/stale.json': 5000,
      'architecture/diagrams/stale.svg': 3999,
      'ui/wireframes/fresh.json': 5000,
      'ui/wireframes/fresh.svg': 4000,
      'ui/wireframes/tight.json': 5000,
      'ui/wireframes/tight.svg': 4001,
      'ui/wireframes/stale.json': 5000,
      'ui/wireframes/stale.svg': 3999,
    },
    shapes: shapesNamed(BASE_SHAPES),
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'warning: wireframes/other.svg: missing (npm run wireframes -- svg makes it)',
      'warning: wireframes/stale.svg: older than its JSON (npm run wireframes -- svg makes it again)',
      'warning: wireframes/mobile/in.svg: missing (npm run wireframes -- svg makes it)',
      'warning: wireframes/lonely.svg: no lonely.json (the JSON is the source)',
      'warning: architecture/diagrams/links.json: 1 link(s) to an element that does not exist (dropped at the next save)',
      'warning: architecture/diagrams/stale.svg: older than its JSON (npm run diagrams -- svg makes it again)',
      "error: wireframes/broken.json: Expected property name or '}' in JSON at position 1 (line 1 column 2)",
      'error: wireframes/other.json: its id is mismatch, the file must be named mismatch.json',
      'error: architecture/shapes/Bad Name.svg: the name must be kebab-case',
      'error: architecture/shapes/weird.svg: no <svg> element',
      'error: architecture/diagrams/bad.json: The id must be kebab-case (letters, digits, dashes), with folders if wanted (backend/payments): ',
      'error: architecture/diagrams/ghost.json: Unknown shape: ghost (one of browser, circle, cloud, database, diamond, document, mobile, note, queue, rect, rounded, server, text, user, zone)',
      '\n6 error(s)',
    ],
    exitCode: 1,
  },
  {
    name: 'documents: the canvases they show',
    files: {
      'ui/wireframes/home.json': WIREFRAME('home'),
      'ui/wireframes/home.svg': '<svg/>',
      'documents/embed.md': '# E\n\n![Wireframe: Home](x "dezaign:wireframe/home")\n\n![Wireframe: Gone](y "dezaign:wireframe/none")\n\n![Diagram: Gone](z "dezaign:diagram/gone")\n',
      'documents/notes/two.md': '![Page](p "dezaign:page/missing")\n![Page](p "dezaign:page/home")\n',
      'architecture/docs/arch.md': '![Diagram](d "dezaign:diagram/lost")\n',
      'documents/readme.txt': 'not a document',
    },
    times: { 'ui/wireframes/home.json': 1000, 'ui/wireframes/home.svg': 1000 },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'warning: documents/embed.md: shows wireframe none, which does not exist (renamed, moved or deleted?)',
      'warning: documents/embed.md: shows diagram gone, which does not exist (renamed, moved or deleted?)',
      'warning: documents/notes/two.md: shows page missing, which does not exist (renamed, moved or deleted?)',
      'warning: architecture/docs/arch.md: shows diagram lost, which does not exist (renamed, moved or deleted?)',
      '\nDesign check: OK',
    ],
    exitCode: 0,
  },
  {
    name: 'a page and a component named after a path that the port refuses',
    config: { ...CONFIG, pages: [{ id: '../home', title: 'Home', status: 'draft' }], components: [{ id: 'a//b', title: 'B', status: 'draft' }], languages: ['en', '../fr'] },
    expected: [
      JSON_TEXTS,
      'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
      'error: pages/../home: declared in design.json, folder missing',
      'error: pages/home: folder not declared in design.json',
      'error: components/a//b: declared in design.json, folder missing',
      'error: components/button: folder not declared in design.json',
      'error: components/index.js: a//b not imported',
      'error: components/components.css: a//b not imported',
      'error: i18n/../fr.json: missing',
      'error: i18n/../fr.json: missing home.title',
      'error: design.json: "../home" is not a name that can be used in a path (page id)',
      'error: design.json: "../fr" is not a name that can be used in a path (language)',
      '\n10 error(s)',
    ],
    exitCode: 1,
  },
];
