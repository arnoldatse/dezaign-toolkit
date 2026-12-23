// The pictures of the README (docs/images/), made from the toolkit itself on its example design.
//   node scripts/readme-images.mts                 every picture, in every language of the toolkit (docs/images/<name>.<lang>.png)
//   node scripts/readme-images.mts board fr        one or a few, by name and/or language
// The toolkit is built first and the pictures are made from dist/.
// The example design is copied to a temporary folder first (with two review comments, so the comment screens are not
// empty): the repository's content/ is never changed. Needs Chrome or Edge (or DESIGN_BROWSER), like npm run shoot.
// Not part of the npm package (package.json "files"): only the repository's README uses these pictures.
import { cp, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import { runBuild } from './dev/lib/run-build.mts';

/** A picture: its name, its address, what to do before it is taken. */
type Picture = readonly [name: string, path: string, prepare: (page: Page) => Promise<void>];

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = join(ROOT, 'docs', 'images');
const PORT = 4398;
const base = `http://127.0.0.1:${PORT}`;
if (!runBuild()) process.exit(1);

// the example design, in a copy the pictures may change
const work = await mkdtemp(join(tmpdir(), 'dezaign-readme-'));
let server: Awaited<ReturnType<typeof import('../dist/toolkit/tools/serve.mjs').startServer>> | undefined;
let browser: Browser | undefined;
try {
  await cp(join(ROOT, 'content'), join(work, 'design'), { recursive: true, filter: (path) => !/[\\/]screenshots[\\/]/.test(path) });
  process.env.DEZAIGN_CONTENT = join(work, 'design');
  const { startServer } = await import('../dist/toolkit/tools/serve.mjs');
  const { composeDesign } = await import('../dist/toolkit/tools/details/composition.mjs');
  const { addComment } = await composeDesign({ content: join(work, 'design'), toolkit: join(ROOT, 'dist', 'toolkit') });
  await addComment.execute({ page: '/pages/home/', state: 'default', body: 'The Add button should say what it adds: "Add an item".', anchor: { selector: '[data-i18n="home.add"]', tag: 'button', text: 'Add' } });
  await addComment.execute({ page: '/pages/home/', state: 'default', body: 'More space between the title and the list on mobile.', anchor: { selector: 'h1', tag: 'h1', text: 'Home' } });

  const { chromium } = await import('playwright-core');
  async function launch() {
    if (process.env.DESIGN_BROWSER) return chromium.launch({ executablePath: process.env.DESIGN_BROWSER });
    for (const channel of ['chrome', 'msedge']) {
      const browser = await chromium.launch({ channel }).catch(() => null);
      if (browser) return browser;
    }
    throw new Error('No Chrome or Edge found: set DESIGN_BROWSER');
  }

  // a page that keeps a request open (a live canvas) never reaches network idle: 5 s at most, then the pause
  const settle = (page: Page, ms = 900) => page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}).then(() => page.waitForTimeout(ms));
  // name, address, what to do before the picture
  const PICTURES: readonly Picture[] = [
    ['board', '/', async (page) => settle(page, 2500)],
    ['page', '/pages/home/?mode=preview', async (page) => settle(page)],
    ['edit-mode', '/pages/home/?mode=edit', async (page) => {
      await settle(page);
      await page.locator('h1').first().click();
      await settle(page, 500);
    }],
    ['measure-mode', '/pages/home/?mode=measure', async (page) => {
      await settle(page);
      await page.locator('main .card').first().click({ position: { x: 24, y: 24 } });
      await settle(page, 500);
    }],
    ['comment-mode', '/pages/home/?mode=comment', async (page) => settle(page)],
    ['frame', '/frame/?page=%2Fpages%2Fhome%2F&device=phone', async (page) => settle(page, 1500)],
    ['themes', '/themes/', async (page) => settle(page)],
    ['comments', '/comments/', async (page) => settle(page)],
    ['wireframes', '/wireframes/?id=home', async (page) => settle(page)],
    ['architecture', '/architecture/?diagram=overview', async (page) => settle(page)],
    ['documents', '/documents/?doc=documents%2Ffeatures%2Fhome.md', async (page) => {
      await settle(page);
      await page.locator('[data-doc-mode="visual"]').first().click();
      await settle(page, 600);
    }],
  ];

  // the toolkit's languages, one README each; the example application speaks en and fr (the others show it in en)
  const LANGUAGES = ['en', 'fr', 'es', 'pt', 'de', 'zh', 'ja', 'ko'];
  const asked = process.argv.slice(2);
  const askedNames = asked.filter((word) => !LANGUAGES.includes(word));
  const askedLanguages = asked.filter((word) => LANGUAGES.includes(word));
  server = await startServer(PORT);
  browser = await launch();
  await mkdir(OUT, { recursive: true });
  for (const lang of askedLanguages.length ? askedLanguages : LANGUAGES) for (const [name, path, prepare] of PICTURES.filter(([name]) => !askedNames.length || askedNames.includes(name))) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', locale: lang });
    // the toolkit's language, the design's (en or fr), and no first-visit hint over the toolbar
    await context.addInitScript((language: string) => {
      localStorage.setItem('design.lang', language === 'fr' ? 'fr' : 'en');
      localStorage.setItem('design.toolkit-lang', language);
      localStorage.setItem('design.toolbar-intro', 'seen');
    }, lang);
    const page = await context.newPage();
    await page.goto(`${base}${path}`);
    await prepare(page);
    await page.screenshot({ path: join(OUT, `${name}.${lang}.png`) });
    console.log(`docs/images/${name}.${lang}.png`);
    await context.close();
  }
} finally {
  await browser?.close();
  server?.close();
  await rm(work, { recursive: true, force: true });
}
