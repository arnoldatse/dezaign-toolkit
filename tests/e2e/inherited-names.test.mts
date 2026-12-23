// A name every object has (constructor) in the browser scripts: it is not a text key, not a value of a placeholder, not a
// language of the toolkit, not a device of the frame, not a mode of the toolbar, not a slot of a component and not a tone of
// a badge; the known values are still taken.
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { launchBrowser, skipWithoutBrowser } from './helpers/browser.mts';
import { makeDesignCopy, startToolkit, type Toolkit } from './helpers/design-fixture.mts';

describe('a name every object has, in the browser', () => {
  // the rest is filled by before(); browser is null when the machine has none, and each test is then skipped
  const state = { errors: [] as string[] } as { errors: string[]; browser: Browser | null; context: BrowserContext; design: ReturnType<typeof makeDesignCopy>; toolkit: Toolkit };

  before(async () => {
    state.browser = await launchBrowser();
    if (!state.browser) return;
    state.context = await state.browser.newContext({ locale: 'en-US' });
    state.design = makeDesignCopy();
    const home = join(state.design.dir, 'ui', 'pages', 'home', 'index.html');
    // before the title, which is translated after them
    writeFileSync(home, readFileSync(home, 'utf8').replace('<h1 ', `<p id="unknown" data-i18n="constructor"></p><p id="braces" data-i18n="test.braces" data-i18n-args='{"name":"A"}'></p><h1 `));
    const english = join(state.design.dir, 'ui', 'i18n', 'en.json');
    writeFileSync(english, JSON.stringify({ ...JSON.parse(readFileSync(english, 'utf8')), 'test.braces': 'Hi {name} {constructor}' }));
    state.toolkit = await startToolkit(state.design.dir);
  });
  beforeEach(() => {
    state.errors.length = 0;
  });
  after(async () => {
    const closed = await Promise.allSettled([state.browser?.close(), state.toolkit?.stop()]);
    // the copy goes once its server is stopped
    state.design?.cleanup();
    const failed = closed.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  });

  // a page of the toolkit, once the selector is there; what its scripts throw is kept
  const open = async (address: string, selector: string, prepare?: (page: Page) => Promise<unknown>) => {
    const page = await state.context.newPage();
    page.on('pageerror', (error) => state.errors.push(`${address}: ${error.message}`));
    await prepare?.(page);
    await page.goto(`http://127.0.0.1:${state.toolkit.port}${address}`);
    await page.waitForSelector(selector, { state: 'attached', timeout: 20000 });
    return page;
  };

  test('a text key "constructor" is a missing key, and {constructor} in a text stays as written', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    // in French: the title comes from the page's language, test.braces (in en.json only) from the default one; a page whose
    // script stops never says it is ready
    const page = await open('/pages/home/?lang=fr', 'html[data-ready]');
    assert.equal(await page.locator('#unknown').textContent(), '⟦constructor⟧');
    assert.equal(await page.locator('#braces').textContent(), 'Hi A {constructor}');
    assert.equal(await page.locator('main h1').textContent(), 'Accueil');
    // the toolkit's own texts, the same: a key it does not have is its own text
    const own = await page.evaluate(async () => {
      const { tt } = await import('/lib/toolkit-i18n.js');
      return [tt('Hi {name} {constructor}', { name: 'A' }), tt('constructor')];
    });
    assert.deepEqual(own, ['Hi A {constructor}', 'constructor']);
    await page.close();
    assert.deepEqual(state.errors, []);
  });

  test('the toolkit takes a saved or a browser language it has, never "constructor"', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    // [saved in this browser, the browser's language, the language of the toolkit]
    for (const [saved, browser, expected] of [['constructor', 'fr-FR', 'fr'], ['de', 'fr-FR', 'de'], ['constructor', 'xx', 'en']] satisfies [string, string, string][]) {
      const page = await open('/preferences/', 'html[data-toolkit-lang]', (opened) => opened.addInitScript(([language, navigatorLanguage]: [string, string]) => {
        localStorage.setItem('design.toolkit-lang', language);
        Object.defineProperty(navigator, 'language', { value: navigatorLanguage });
      }, [saved, browser] satisfies [string, string]));
      assert.equal(await page.evaluate(() => document.documentElement.dataset.toolkitLang), expected, `${saved}, ${browser}`);
      // the context is shared: the next pages start without it
      await page.evaluate(() => localStorage.removeItem('design.toolkit-lang'));
      await page.close();
    }
    assert.deepEqual(state.errors, []);
  });

  test('the frame shows the device asked, and the browser for "constructor"', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    for (const [asked, shown, size] of [['constructor', 'browser', ['1440px', '900px']], ['phone', 'phone', ['390px', '844px']]] satisfies [string, string, string[]][]) {
      const page = await open(`/frame/?device=${asked}`, '.tk-frame__caption:not(:empty)');
      // set by the same rendering as the caption: read at once
      assert.deepEqual(await page.locator('[data-devices] [aria-pressed="true"]').evaluateAll((options) => options.map((option) => option.dataset.value)), [shown], asked);
      assert.deepEqual(await page.locator('.tk-frame__screen').evaluate((screen) => [screen.style.width, screen.style.height]), size, asked);
      await page.close();
    }
    assert.deepEqual(state.errors, []);
  });

  test('a mode "constructor" kept for the tab leaves the page in Preview', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const page = await open('/pages/home/?lang=en', 'html[data-ready]', (opened) => opened.addInitScript(() => sessionStorage.setItem('design.mode', 'constructor')));
    assert.deepEqual(await page.locator('[data-mode][aria-pressed="true"]').evaluateAll((modes) => modes.map((mode) => mode.dataset.mode)), ['preview']);
    await page.evaluate(() => sessionStorage.removeItem('design.mode'));
    await page.close();
    assert.deepEqual(state.errors, []);
  });

  test('a slot "constructor" holds only its child, and a status "constructor" gives a neutral badge', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const page = await open('/pages/home/?lang=en', 'html[data-ready]');
    const slot = await page.evaluate(async () => {
      const { defineComponent } = await import('/lib/component.js');
      // as: slots has no prototype, so "constructor" is a slot here; the types give the property every object has
      defineComponent('x-slots', ({ slots }) => slots.constructor as unknown as string);
      const element = document.createElement('x-slots');
      element.innerHTML = '<b slot="constructor">A</b>';
      document.body.append(element);
      return element.innerHTML;
    });
    assert.equal(slot, '<b>A</b>');
    const badge = await page.evaluate(async () => {
      const ui = await import('/lib/ui.js');
      return ui.badge('x', ui.TONE.constructor);
    });
    assert.equal(badge, '<span class="tk-badge tk-badge--neutral"><span>x</span></span>');
    await page.close();
    assert.deepEqual(state.errors, []);
  });
});
