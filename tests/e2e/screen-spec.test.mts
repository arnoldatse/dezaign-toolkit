// The spec page as it behaves today (DT-19b, P0): what it asks and in which order, the tokens of each group, the
// component demos, their height, and ready said after them. It writes nothing. The tests need Chrome or Edge (or
// DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { atPath, changeDesign, get, holdAnswer, markupOf, openScreen, prepareDesign, refuse, sorted, unreachable, useScreens, waitForPageError } from './helpers/screens.mts';

describe('the spec page', () => {
  const world = useScreens(prepareDesign);

  async function open(path = '/spec/?lang=en', before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, path, before);
    await opened.page.locator('html[data-ready="true"]').waitFor();
    return opened;
  }
  const names = (page: Page, group: string) => page.locator(`[data-token-group="${group}"] code`).allTextContents();
  const value = (page: Page, name: string) => page.locator('.spec__token', { has: page.locator(`code:text-is("${name}")`) }).locator('.spec__value').textContent();
  const COLORS = ['bg-base', 'surface', 'border', 'text', 'text-secondary', 'accent', 'accent-hover', 'on-accent', 'danger', 'focus-ring'].map((name) => `--color-${name}`);
  const SHARED_READS = ['/design.json', '/design.json', '/tokens/tokens.css', '/__spaces', '/i18n/en.json', '/lib/i18n/en.json', '/__comments'];

  test('the data requests of the shared spec', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { requests, problems } = await open();
    assert.deepEqual(sorted(requests), sorted(SHARED_READS.map(get)));
    assert.deepEqual(problems, []);
  });

  test('the data requests of the spec of a space: its tokens too', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { requests, problems } = await open('/client/spec/?lang=en');
    assert.deepEqual(sorted(requests), sorted([...SHARED_READS, '/__spaces', '/client/tokens/tokens.css'].map(get)));
    assert.deepEqual(problems, []);
  });

  test('the page reads design.json only after its tokens', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const gate = Promise.withResolvers<void>();
    const asked = Promise.withResolvers<void>();
    const { page, requests, problems } = await openScreen(world, '/spec/?lang=en', async (p) => { await p.route(atPath('/tokens/tokens.css'), async (route) => {
      // the <link> of the page passes: only the read by script is held
      if (route.request().resourceType() !== 'fetch') return route.fallback();
      asked.resolve();
      await gate.promise;
      await route.fallback();
    }); });
    await asked.promise;
    await page.waitForTimeout(300);
    assert.equal(requests.filter((request) => request.path === '/design.json').length, 1);
    gate.resolve();
    await page.locator('html[data-ready="true"]').waitFor();
    assert.equal(requests.filter((request) => request.path === '/design.json').length, 2);
    assert.deepEqual(problems, []);
  });

  test('the runtime asks /__spaces only after design.json', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    let held!: Awaited<ReturnType<typeof holdAnswer>>;
    const { page, requests, problems } = await openScreen(world, '/spec/?lang=en', async (p) => {
      held = await holdAnswer(p, '/design.json', { times: 1 });
    });
    await held.asked;
    await page.waitForTimeout(300);
    assert.equal(requests.some((request) => request.path === '/__spaces'), false);
    held.release();
    await page.locator('html[data-ready="true"]').waitFor();
    assert.equal(requests.some((request) => request.path === '/__spaces'), true);
    assert.deepEqual(problems, []);
  });

  test('the tokens of each group, a length with what it is in pixels, and a preview for each', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await names(page, 'Colors'), COLORS);
    assert.deepEqual(await names(page, 'Spacing'), ['xs', 'sm', 'md', 'lg', 'xl'].map((name) => `--space-${name}`));
    assert.equal((await names(page, 'Typography')).length, 8);
    assert.equal((await names(page, 'Radii, shadows, sizes')).length, 7);
    assert.equal(await value(page, '--color-accent'), 'var(--blue-500)');
    assert.equal(await value(page, '--space-md'), '1rem = 16px');
    assert.equal(await value(page, '--radius-sm'), '8px');
    assert.equal(await page.locator('[data-token-group="Colors"] .spec__swatch').first().getAttribute('style'), 'background: var(--color-bg-base)');
    assert.equal(await page.locator('[data-token-group="Spacing"] .spec__bar').first().getAttribute('style'), 'width: var(--space-xs)');
    assert.equal(await page.locator('[data-token-group="Typography"] .spec__sample').count(), 7);
    assert.equal(await page.locator('[data-token-group="Radii, shadows, sizes"] .spec__shape').count(), 4);
    assert.deepEqual(problems, []);
  });

  test('the spec of a space shows its values, its own tokens and its own components', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/client/spec/?lang=en');
    assert.deepEqual(await names(page, 'Colors'), [...COLORS, '--color-badge']);
    assert.equal(await value(page, '--color-accent'), '#0a7d4f');
    assert.deepEqual(await page.locator('.spec__component h3').allTextContents(), ['badge draft']);
    assert.deepEqual(await page.locator('.spec__component a').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href'))), ['/client/components/badge/demo.html?lang=en', '/client/components/badge/badge.md?lang=en']);
    assert.equal(await page.locator('.spec__demo').getAttribute('src'), '/client/components/badge/demo.html?shot=1&lang=en');
    assert.deepEqual(problems, []);
  });

  test('ready is said once every demo has loaded and has its height', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    let held!: Awaited<ReturnType<typeof holdAnswer>>;
    const { page, problems } = await openScreen(world, '/spec/?lang=en', async (p) => {
      held = await holdAnswer(p, '/components/button/demo.html');
    });
    await held.asked;
    await page.waitForTimeout(500);
    assert.equal(await page.locator('html').getAttribute('data-ready'), null);
    held.release();
    await page.locator('html[data-ready="true"]').waitFor();
    assert.deepEqual(await page.locator('.spec__component h3').allTextContents(), ['app-shell draft', 'button draft']);
    // the height the demo's document had when it said it was ready
    assert.deepEqual(await page.locator('.spec__demo').evaluateAll((frames) => frames.map((frame) => (frame as HTMLElement).style.height)), ['198px', '198px']);
    assert.deepEqual(problems, []);
  });

  test('a group the tokens do not have is said in its place', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/spec/?lang=en', async (p) => { await p.route(atPath('/tokens/tokens.css'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace('/* Spacing */', '/* Gaps */') });
    }); });
    assert.equal(await page.locator('[data-token-group="Spacing"]').textContent(), 'No group "Spacing" in tokens/tokens.css');
    assert.deepEqual(await names(page, 'Colors'), COLORS);
    assert.deepEqual(problems, []);
  });

  for (const [how, fail, problem] of [['refused', refuse, 'status: 400 GET /tokens/tokens.css'], ['unreachable', unreachable, 'failed: GET /tokens/tokens.css net::ERR_FAILED']] as const) {
    test(`the tokens read by script ${how}: every group is said missing`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('/spec/?lang=en', async (p) => {
        await fail(p, '/tokens/tokens.css');
        // registered last, asked first: the <link> passes
        await p.route(atPath('/tokens/tokens.css'), (route) => (route.request().resourceType() === 'fetch' ? route.fallback() : route.continue()));
      });
      assert.equal(await page.locator('[data-token-group="Colors"]').textContent(), 'No group "Colors" in tokens/tokens.css');
      assert.equal(await page.locator('.spec__token').count(), 0);
      assert.deepEqual(problems, [problem]);
    });
  }

  test('the design.json of the page that cannot be read: no demo and never ready', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // the first read is the runtime's, the second the page's
    let asked = 0;
    const { page, problems } = await openScreen(world, '/spec/?lang=en', async (p) => { await p.route(atPath('/design.json'), (route) => ((asked += 1) === 2 ? route.fulfill({ contentType: 'application/json', body: 'not json' }) : route.fallback())); });
    await waitForPageError(page, problems);
    assert.equal(await page.locator('.spec__demo').count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-ready'), null);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  test('a design.json answered 400 with a design in its body is read all the same, by the runtime and by the page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/spec/?lang=en', async (p) => { await p.route(atPath('/design.json'), async (route) => {
      // the demos are pages of their own: they pass
      if (route.request().frame() !== p.mainFrame()) return route.fallback();
      await route.fulfill({ status: 400, contentType: 'application/json', body: await (await route.fetch()).text() });
    }); });
    assert.deepEqual(await page.locator('.spec__component h3').allTextContents(), ['app-shell draft', 'button draft']);
    assert.deepEqual(problems, ['status: 400 GET /design.json', 'status: 400 GET /design.json']);
  });

  test('the markup of a token of each group and of a component', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const seen: string[] = [];
    for (const group of ['Colors', 'Spacing', 'Typography', 'Radii, shadows, sizes']) seen.push(await markupOf(page, `[data-token-group="${group}"] .spec__token`));
    seen.push(await markupOf(page, '.spec__component'));
    assert.equal(seen.join('\n'), SPEC_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('today: a component id with a quote breaks the address of its demo (DT-119)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/spec/?lang=en', async (p) => { await changeDesign(p, (design) => design.components.splice(0, 2, { id: 'a"b', status: 'draft', validatedOn: null })); });
    await page.locator('.spec__demo').waitFor({ state: 'attached' });
    assert.equal(await page.locator('.spec__demo').getAttribute('src'), '/components/a');
    await page.waitForTimeout(1000);
    assert.deepEqual(problems, ['status: 404 GET /components/a']);
    // the frame of the address cut at the quote never says it is ready
    assert.equal(await page.locator('html').getAttribute('data-ready'), null);
  });
});

const SPEC_MARKUP = `figure.spec__token
  span.spec__swatch
  figcaption
    code
      "--color-bg-base"
    span.spec__value
      "var(--gray-50)"
figure.spec__token
  span.spec__bar
  figcaption
    code
      "--space-xs"
    span.spec__value
      "0.25rem = 4px"
figure.spec__token
  span.spec__sample
    "Aa Sample text 0123"
  figcaption
    code
      "--font-family-ui"
    span.spec__value
      "system-ui, -apple-system, 'Segoe UI', sans-serif"
figure.spec__token
  span.spec__shape
  figcaption
    code
      "--radius-sm"
    span.spec__value
      "8px"
article.spec__component
  h3
    "app-shell"
    span.spec__status
      "draft"
  p
    a[href=/components/app-shell/demo.html?lang=en]
      "demo"
    "·"
    a[href=/components/app-shell/app-shell.md?lang=en]
      "contract (app-shell.md)"
  iframe.spec__demo[src=/components/app-shell/demo.html?shot=1&lang=en][title=app-shell demo]`;
