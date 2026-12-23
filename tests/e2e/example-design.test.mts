// The example design as the toolkit ships it (content/), typed, on throw-away copies: the check, the rendered pages compared
// with the same design in JavaScript, its live behavior, a text saved in Edit mode and its tsconfig.json in the layouts an
// editor meets. The browser tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Browser, BrowserContext } from 'playwright-core';
import { launchBrowser, skipWithoutBrowser } from './helpers/browser.mts';
import { DIST, TYPED_EXAMPLE, childEnvironment, listFiles, makeDesignCopy, makeTempFolder, runCli, startToolkit, type Toolkit } from './helpers/design-fixture.mts';

const PAGES = [['/pages/home/', 'default'], ['/pages/home/', 'empty'], ['/pages/settings/', 'default'], ['/components/app-shell/demo.html', 'default'], ['/components/button/demo.html', 'default']];

test('check: the shipped example design is OK, with no type error and no warning about its texts', () => {
  const copy = makeDesignCopy(TYPED_EXAMPLE);
  try {
    // its scripts are all typed, but for the index of the components, which holds imports only
    assert.deepEqual(listFiles(join(copy.dir, 'ui')).filter((path) => path.endsWith('.js')), ['components/index.js']);
    const { status, stdout, stderr } = runCli(['check'], { content: copy.dir });
    assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
    assert.deepEqual(stdout.split('\n').filter((line) => /^error|JSON|i18n|Design check/.test(line)), ['Design check: OK']);
  } finally {
    copy.cleanup();
  }
});

describe('the typed example in a browser', () => {
  // the rest is filled by before(); browser is null when the machine has none, and each test is then skipped
  const state = { errors: [] as string[] } as { errors: string[]; browser: Browser | null; context: BrowserContext; javaScript: ReturnType<typeof makeDesignCopy>; typed: ReturnType<typeof makeDesignCopy>; before: Toolkit; now: Toolkit };

  before(async () => {
    state.browser = await launchBrowser();
    if (!state.browser) return;
    // one context for all the pages: a new one costs about a second
    state.context = await state.browser.newContext();
    state.javaScript = makeDesignCopy();
    state.typed = makeDesignCopy(TYPED_EXAMPLE);
    state.before = await startToolkit(state.javaScript.dir);
    state.now = await startToolkit(state.typed.dir);
  });
  beforeEach(() => {
    state.errors.length = 0;
  });
  after(async () => {
    const closed = await Promise.allSettled([state.browser?.close(), state.before?.stop(), state.now?.stop()]);
    // the copies go once their servers are stopped
    state.javaScript?.cleanup();
    state.typed?.cleanup();
    const failed = closed.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  });

  // a page of one of the two toolkits, once it says it is rendered; what its scripts throw is kept
  const open = async (toolkit: Toolkit, address: string) => {
    const page = await state.context.newPage();
    page.on('pageerror', (error) => state.errors.push(`${address}: ${error.message}`));
    await page.goto(`http://127.0.0.1:${toolkit.port}${address}`);
    await page.waitForSelector('html[data-ready]', { timeout: 20000 });
    return page;
  };
  const bodyOf = async (toolkit: Toolkit, address: string) => {
    const page = await open(toolkit, address);
    const body = await page.evaluate(() => document.body.innerHTML);
    await page.close();
    return body;
  };

  test('renders each page, state, demo and language as the design in JavaScript did', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    for (const lang of ['en', 'fr']) {
      for (const [path, shown] of PAGES) {
        const address = `${path}?shot=1&lang=${lang}&state=${shown}`;
        const body = await bodyOf(state.now, address);
        assert.match(body, /class="(app-shell|demo)/, address);
        assert.equal(body, await bodyOf(state.before, address), address);
      }
    }
    assert.deepEqual(state.errors, []);
  });

  test('each "Add" gives the next row and the count follows', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const page = await open(state.now, '/pages/home/?lang=en');
    await page.click('.home__header ds-button');
    await page.click('.home__header ds-button');
    assert.deepEqual(await page.locator('.home__item').allTextContents(), ['Alpha', 'Beta', 'Gamma', 'Item 4', 'Item 5']);
    assert.equal(await page.locator('[data-i18n="home.list.count"]').textContent(), '5 items');
    await page.close();
    assert.deepEqual(state.errors, []);
  });

  test('a text saved in Edit mode writes fr.ts, and the message says i18n/fr', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const texts = join(state.typed.dir, 'ui', 'i18n');
    const english = readFileSync(join(texts, 'en.ts'), 'utf8');
    const french = readFileSync(join(texts, 'fr.ts'), 'utf8');
    const page = await open(state.now, '/pages/home/?lang=fr');
    await page.click('[data-mode="edit"]');
    // the editor loads its tokens before it listens: its layers panel says it does
    await page.waitForSelector('.tk-edit-mode__layers-head');
    await page.click('main h1');
    await page.fill('[data-text="fr|home.title"]', 'Bienvenue');
    await page.click('[data-toolbar-save]');
    const message = await page.locator('.tk-toast__message').textContent();
    // an element always has a text content
    assert.match(message!, /i18n\/fr(?![.\w])/);
    assert.equal(readFileSync(join(texts, 'fr.ts'), 'utf8'), french.replace("'home.title': 'Accueil'", "'home.title': 'Bienvenue'"));
    assert.equal(readFileSync(join(texts, 'en.ts'), 'utf8'), english);
    assert.equal(existsSync(join(texts, 'fr.json')), false);
    await page.close();
    assert.deepEqual(state.errors, []);
  });
});

describe('the tsconfig.json of the example, for the editor', () => {
  const TSC = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc');
  // [where the design is, where the toolkit's lib is] from a new folder
  const LAYOUTS = {
    'the toolkit installed by the project, above the design': ['design', 'node_modules/dezaign-toolkit/toolkit/lib'],
    'the toolkit installed in the design folder': ['design', 'design/node_modules/dezaign-toolkit/toolkit/lib'],
    'the cloned layout': ['content', 'toolkit/lib'],
  } satisfies Record<string, [string, string]>;

  // a new folder holding the design and the toolkit's lib as the layout puts them
  const install = ([design, lib]: [string, string]) => {
    const temp = makeTempFolder();
    cpSync(TYPED_EXAMPLE, join(temp.dir, design), { recursive: true, filter: (path) => !/[\\/]screenshots([\\/]|$)/.test(path) });
    cpSync(join(DIST, 'toolkit', 'lib'), join(temp.dir, lib), { recursive: true });
    return temp;
  };
  const tsc = (folder: string, design: string) => spawnSync(process.execPath, [TSC, '-p', join(design, 'tsconfig.json'), '--listFiles'], { cwd: folder, env: childEnvironment(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });

  for (const [name, layout] of Object.entries(LAYOUTS)) {
    test(`passes tsc with ${name}`, () => {
      const [design, lib] = layout;
      const temp = install(layout);
      try {
        const result = tsc(temp.dir, design);
        assert.deepEqual([result.status, result.stderr], [0, ''], result.stdout);
        // the helpers were read from this layout's toolkit
        assert.equal(result.stdout.split(/\r?\n/).some((file) => file.endsWith(`${lib}/dom.d.ts`)), true, result.stdout);
      } finally {
        temp.cleanup();
      }
    });
  }

  test('refuses a text key that does not exist and a parameter with no type', () => {
    const layout = LAYOUTS['the toolkit installed by the project, above the design'];
    const temp = install(layout);
    try {
      const shell = join(temp.dir, 'design', 'ui', 'components', 'app-shell', 'app-shell.ts');
      const lines = readFileSync(shell, 'utf8').split('\n');
      const line = lines.findIndex((text) => text.includes("label: 'nav.home'"));
      assert.notEqual(line, -1);
      // found: asserted just above
      lines[line] = lines[line]!.replace("'nav.home'", "'nav.hom'");
      writeFileSync(shell, lines.join('\n'));
      writeFileSync(join(temp.dir, 'design', 'ui', 'pages', 'home', 'loose.ts'), 'export const loose = (value) => value;\n');
      const result = tsc(temp.dir, layout[0]);
      assert.notEqual(result.status, 0, result.stdout);
      const errors = [...result.stdout.matchAll(/^(.+?)\((\d+),\d+\): error (TS\d+)/gm)].map(([, file, at, code]) => [file, Number(at), code]);
      assert.deepEqual(errors.sort(), [['design/ui/components/app-shell/app-shell.ts', line + 1, 'TS2820'], ['design/ui/pages/home/loose.ts', 1, 'TS7006']]);
    } finally {
      temp.cleanup();
    }
  });
});
