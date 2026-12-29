// Conditions of the runtime and of the interactions of a design page that the other files do not name (CR-136), pinned
// before they moved to lib/details/. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, prepareDesign, settled, unreachable, useScreens } from './helpers/screens.mts';

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page: details</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <style>
      .dropdown-panel, [data-panel] { width: 200px; height: 100px; }
      #third { display: block; width: 40px; height: 20px; margin: 0; padding: 0; border: 0; }
      #filtered { position: fixed; top: 100px; left: 300px; width: 400px; height: 300px; backdrop-filter: blur(1px); }
      #in-filter { position: fixed; }
    </style>
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body data-states="default other">
    <div><button type="button" data-toggle-panel aria-expanded="false" id="first">First</button><div class="dropdown-panel" hidden id="first-panel">One</div></div>
    <div id="filtered"><button type="button" data-toggle-panel aria-expanded="false" id="third">T</button><div class="dropdown-panel" hidden id="in-filter">Filtered</div></div>
    <div><button type="button" data-toggle-panel aria-expanded="false" id="linked">L</button><div class="dropdown-panel" hidden id="linked-panel"><a href="/pages/settings/" data-overlay="/pages/orders/?state=confirm" id="inner">Over</a></div></div>
    <p id="outside">Outside</p>
    <button type="button" data-goto="">Nowhere</button>
    <button type="button" data-close>Close</button>
    <a href="/pages/settings/" data-overlay="/pages/orders/?state=confirm" id="link">Over</a>
    <select id="other"><option value="en">en</option><option value="fr">fr</option></select>
    <p id="attrs" data-i18n-attr="title:home.title; ; aria-label; :home.add;">x</p>
    <div class="dialog-backdrop" id="bare">bare dialog</div>
  </body>
</html>
`;

function prepare(dir: string) {
  prepareDesign(dir);
  mkdirSync(join(dir, 'ui/pages/details'), { recursive: true });
  writeFileSync(join(dir, 'ui/pages/details/index.html'), PAGE);
}

describe('the conditions of the runtime and of the interactions', () => {
  const world = useScreens(prepare);

  async function open(path = '/pages/details/?lang=en&toolbar=none') {
    const opened = await openScreen(world, path);
    await opened.page.locator('html[data-ready]').waitFor();
    return opened;
  }
  const search = (page: Page) => new URL(page.url()).search;

  test('a page without /styles/base.css gets the styles of its space after its tokens', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    mkdirSync(join(world.dir, 'ui/client/pages/bare'), { recursive: true });
    writeFileSync(join(world.dir, 'ui/client/pages/bare/index.html'), '<!doctype html><html><head><link rel="stylesheet" href="/tokens/tokens.css"><script type="module" src="/lib/runtime.js"></script></head><body></body></html>');
    const { page, problems } = await open('/client/pages/bare/?toolbar=none');
    const hrefs = await page.locator('head link[rel="stylesheet"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    assert.deepEqual(hrefs, ['/tokens/tokens.css', '/client/tokens/tokens.css', '/client/components/components.css', '/tokens/themes/night.css']);
    assert.deepEqual(problems, []);
  });

  test('a pair of data-i18n-attr without attribute or without key is left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const found = await page.locator('#attrs').evaluate((element) => [...element.attributes].map(({ name, value }) => `${name}=${value}`));
    assert.deepEqual(found, ['id=attrs', 'data-i18n-attr=title:home.title; ; aria-label; :home.add;', 'title=Home']);
    assert.deepEqual(problems, []);
  });

  test('what is added and removed at once is still translated', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const text = await page.evaluate(async () => {
      const box = document.createElement('div');
      box.innerHTML = '<p data-i18n="home.title"></p>';
      document.body.append(box);
      box.remove();
      await new Promise((done) => setTimeout(done, 0));
      return box.textContent;
    });
    assert.equal(text, 'Home');
    assert.deepEqual(problems, []);
  });

  test('in an overlay a dialog that no state shows stays by itself', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/details/?lang=en&embed=1&toolbar=none');
    assert.deepEqual(await page.locator('body > *').evaluateAll((found) => found.map((element) => element.id)), ['bare']);
    assert.deepEqual(problems, []);
  });

  test('outside an overlay a close button, a data-goto without state, another list and another key do nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.evaluate(() => {
      const seen = window as unknown as { messages: unknown[] };
      seen.messages = [];
      addEventListener('message', (event) => seen.messages.push(event.data));
    });
    await page.locator('[data-close]').click();
    await page.locator('[data-goto]').click();
    await page.locator('#other').selectOption('fr');
    await page.locator('#first').click();
    await page.keyboard.press('a');
    await page.evaluate(() => postMessage(null, location.origin));
    await settled(page);
    assert.equal(await page.locator('#first-panel').isVisible(), true);
    assert.equal(await page.locator('#first').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('body').getAttribute('data-state'), 'default');
    assert.equal(search(page), '?lang=en&toolbar=none');
    assert.deepEqual(await page.evaluate(() => (window as unknown as { messages: unknown[] }).messages), [null]);
    assert.deepEqual(problems, []);
  });

  test('a link with data-overlay opens the dialog and is not followed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('#link').click();
    await page.frameLocator('iframe.design-overlay').locator('html[data-ready]').waitFor();
    assert.equal(new URL(page.url()).pathname, '/pages/details/');
    assert.deepEqual(problems, []);
  });

  test('a panel that is not fixed is not placed, a fixed one under a backdrop filter is shifted to its button', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('#first').click();
    assert.equal(await page.locator('#first-panel').getAttribute('style'), null);
    await page.locator('#third').click();
    const panel = (await page.locator('#in-filter').boundingBox())!;
    // under the button at (300, 100), 40 x 20: its right edge on the button's, 4 px below
    assert.deepEqual([Math.round(panel.x), Math.round(panel.y)], [140, 124]);
    assert.deepEqual(problems, []);
  });

  test('a link of a panel that opens a dialog closes the panel', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('#linked').click();
    await page.locator('#inner').click();
    assert.equal(await page.locator('#linked-panel').isVisible(), false);
    assert.equal(await page.locator('#linked').getAttribute('aria-expanded'), 'false');
    assert.deepEqual(problems, []);
  });

  test('a stylesheet of a space that fails still lets the page be ready', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/client/web/pages/welcome/?lang=en&toolbar=none', (p) => unreachable(p, '/client/components/components.css'));
    await page.locator('html[data-ready]').waitFor({ timeout: 10_000 });
    assert.deepEqual(problems, ['failed: GET /client/components/components.css net::ERR_FAILED']);
  });

  test('/lib/interact.js loaded again by a page listens once', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.evaluate(() => import('/lib/interact.js' as string));
    await page.locator('#first').click();
    assert.equal(await page.locator('#first-panel').isVisible(), true);
    assert.deepEqual(problems, []);
  });
});
