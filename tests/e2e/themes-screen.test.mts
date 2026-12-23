// The themes screen on the real server: a last token without ';' is read, and Undo after a refused change puts back the last
// value that was saved, never the refused one; writes go one at a time and a failed one is said (DT-73).
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page, Request } from 'playwright-core';
import { launchBrowser, skipWithoutBrowser } from './helpers/browser.mts';
import { makeDesignCopy, startToolkit, type Toolkit } from './helpers/design-fixture.mts';

describe('the themes screen', () => {
  // filled by before(); browser is null when the machine has none, and the tests are then skipped
  const state = {} as { browser: Browser | null; context: BrowserContext; design: ReturnType<typeof makeDesignCopy>; toolkit: Toolkit; tokens: string };

  before(async () => {
    state.browser = await launchBrowser();
    if (!state.browser) return;
    state.context = await state.browser.newContext({ locale: 'en-US' });
    state.design = makeDesignCopy();
    state.tokens = join(state.design.dir, 'ui', 'tokens', 'tokens.css');
    // the last token of each file loses its ';', as CSS allows
    writeFileSync(state.tokens, readFileSync(state.tokens, 'utf8').replace('--duration-fast: 120ms;', '--duration-fast: 120ms').replace(':root {', ':root {\n  --note: ;\n  --memo: ;'));
    mkdirSync(join(state.design.dir, 'ui', 'tokens', 'themes'), { recursive: true });
    writeFileSync(join(state.design.dir, 'ui', 'tokens', 'themes', 'night.css'), ":root[data-theme='night'] { --color-text: #ffffff; --color-surface: #000000 }\n");
    const config = join(state.design.dir, 'design.json');
    writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')) as object, spaces: [{ id: 'client', title: 'Client' }], themes: [{ id: 'night', title: 'Night' }] }));
    state.toolkit = await startToolkit(state.design.dir);
  });
  after(async () => {
    const closed = await Promise.allSettled([state.browser?.close(), state.toolkit?.stop()]);
    // the copy goes once its server is stopped
    state.design?.cleanup();
    const failed = closed.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  });

  async function openThemes(theme: string): Promise<{ page: Page; errors: string[] }> {
    const page = await state.context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${state.toolkit.port}/themes/?lang=en&theme=${theme}`);
    await page.waitForSelector('[data-token="--color-text"]', { timeout: 20000 });
    return { page, errors };
  }

  test('a last token without a semicolon is shown, in the base and in a theme', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const base = await openThemes('base');
    assert.equal(await base.page.inputValue('[data-token="--duration-fast"]', { timeout: 5000 }), '120ms');
    await base.page.close();
    const night = await openThemes('night');
    assert.equal(await night.page.inputValue('[data-token="--color-surface"]'), '#000000');
    assert.deepEqual([...base.errors, ...night.errors], []);
    await night.page.close();
  });

  const isWrite = (response: { url: () => string }) => response.url().endsWith('/__themes');
  const sent = (request: Request) => (request.postDataJSON() as { value: string }).value;
  const field = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
  const undo = (page: Page) => page.locator('.tk-toast--success .tk-toast__action');
  const fileHolds = (name: string) => new RegExp(`^ {2}${name}: (.*);$`, 'm').exec(readFileSync(state.tokens, 'utf8'))?.[1];
  const previewed = (page: Page, name: string) => page.evaluate((token) => document.querySelector<HTMLIFrameElement>('.tk-themes__screen iframe')!.contentDocument!.documentElement.style.getPropertyValue(token), name);
  const enter = async (page: Page, name: string, value: string) => {
    await field(page, name).fill(value);
    await field(page, name).press('Tab');
  };
  const change = async (page: Page, name: string, value: string) => {
    const answer = page.waitForResponse(isWrite);
    await enter(page, name, value);
    return (await answer).status();
  };

  // a toast leaves after some seconds: the page's clock is stopped, so that a slow machine still finds it
  async function openBase(query = '') {
    const opened = await openThemes(`base${query}`);
    await opened.page.clock.install();
    await opened.page.clock.pauseAt(Date.now() + 60_000);
    // the frame's first about:blank is complete too: only the preview's own page is waited for
    await opened.page.waitForFunction(() => {
      const shown = document.querySelector<HTMLIFrameElement>('.tk-themes__screen iframe')!.contentDocument;
      return shown?.readyState === 'complete' && shown.URL !== 'about:blank';
    });
    return opened;
  }

  /** Holds each of the first `count` writes until its function is called; the next ones pass. */
  async function holdWrites(page: Page, count: number) {
    const held = Array.from({ length: count }, () => Promise.withResolvers<void>());
    let writes = 0;
    await page.route('**/__themes', async (route) => {
      writes += 1;
      await held[writes - 1]?.promise;
      await route.continue();
    });
    return held.map((write) => write.resolve);
  }

  test('Undo after a refused change puts back the last saved value, and offers no Undo of itself', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    assert.equal(await change(page, '--space-md', '2rem'), 200);
    assert.equal(await change(page, '--space-md', '2rem; }'), 400);
    await page.locator('.tk-toast--danger').waitFor();
    assert.equal(await change(page, '--space-md', '3rem'), 200);
    const undone = page.waitForResponse(isWrite);
    await undo(page).click();
    const response = await undone;
    assert.deepEqual([response.status(), sent(response.request())], [200, '2rem']);
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(await undo(page).count(), 0);
    assert.equal(await field(page, '--space-md').inputValue(), '2rem');
    assert.equal(fileHolds('--space-md'), '2rem');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('a change made while the preview has no root is saved, then shown there', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    const [release] = await holdWrites(page, 1);
    // as between a navigation and the first byte of the page
    await page.evaluate(() => Object.defineProperty(document.querySelector('.tk-themes__screen iframe'), 'contentDocument', { configurable: true, get: () => ({ documentElement: null }) }));
    const answer = page.waitForResponse(isWrite);
    await enter(page, '--space-xs', '7px');
    await page.evaluate(() => delete (document.querySelector('.tk-themes__screen iframe') as { contentDocument?: unknown }).contentDocument);
    release!();
    assert.equal((await answer).status(), 200);
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(await previewed(page, '--space-xs'), '7px');
    assert.equal(fileHolds('--space-xs'), '7px');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('a write that does not reach the server is said, and is not a value Undo puts back', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    assert.equal(await change(page, '--space-sm', '2rem'), 200);
    await page.route('**/__themes', (route) => route.abort(), { times: 1 });
    await enter(page, '--space-sm', '5rem');
    await page.locator('.tk-toast--danger').waitFor();
    assert.equal(await change(page, '--space-sm', '3rem'), 200);
    const undone = page.waitForResponse(isWrite);
    await undo(page).click();
    assert.equal(sent((await undone).request()), '2rem');
    await page.route('**/__themes', (route) => route.abort());
    await page.goto(`${new URL(page.url()).origin}/themes/?lang=en&theme=night`);
    await page.locator('[data-official]').click();
    await page.locator('.tk-dialog').getByRole('button', { name: 'Make it the application' }).click();
    await page.locator('.tk-toast--danger').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('writes go one at a time, and Undo puts back the value saved before its change', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    const [releaseFirst, releaseSecond] = await holdWrites(page, 2);
    const writes: string[] = [];
    page.on('request', (request) => { if (request.url().endsWith('/__themes')) writes.push(sent(request)); });
    await enter(page, '--space-lg', '4rem');
    await enter(page, '--space-lg', '5rem');
    // a later request answered: the ones made before it are known
    await page.evaluate(() => fetch('/__spaces').then((response) => response.text()));
    assert.deepEqual(writes, ['4rem']);
    releaseFirst!();
    // the toast of the first change, which has an Undo of its own
    const first = await page.waitForSelector('.tk-toast--success');
    // its answer leaves the newer value in the preview
    assert.equal(await previewed(page, '--space-lg'), '5rem');
    releaseSecond!();
    await first.waitForElementState('hidden');
    assert.equal(fileHolds('--space-lg'), '5rem');
    const undone = page.waitForResponse(isWrite);
    await undo(page).click();
    await undone;
    assert.deepEqual(writes, ['4rem', '5rem', '4rem']);
    assert.equal(fileHolds('--space-lg'), '4rem');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('a refused Undo puts the saved value back in the field and the preview', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    assert.equal(await change(page, '--space-xl', '6rem'), 200);
    await page.route('**/__themes', (route) => route.fulfill({ status: 400, body: 'no' }));
    await undo(page).click();
    await page.locator('.tk-toast--danger').waitFor();
    assert.equal(await field(page, '--space-xl').inputValue(), '6rem');
    assert.equal(await previewed(page, '--space-xl'), '6rem');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('no Undo goes back to an empty value in the shared space', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    assert.equal(await field(page, '--note').inputValue(), '');
    assert.equal(await change(page, '--note', '1px'), 200);
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(await undo(page).count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('a refused change keeps the typed value', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    assert.equal(await change(page, '--radius-sm', '9px; }'), 400);
    await page.locator('.tk-toast--danger').waitFor();
    assert.equal(await field(page, '--radius-sm').inputValue(), '9px; }');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('a refused Undo leaves a value typed meanwhile', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase();
    assert.equal(await change(page, '--radius-md', '20px'), 200);
    const held = Promise.withResolvers<void>();
    let writes = 0;
    await page.route('**/__themes', async (route) => {
      writes += 1;
      if (writes > 1) return route.continue();
      await held.promise;
      await route.fulfill({ status: 400, body: 'no' });
    });
    await undo(page).click();
    const next = page.waitForResponse((response) => isWrite(response) && sent(response.request()) === '30px');
    await enter(page, '--radius-md', '30px');
    held.resolve();
    await next;
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(await field(page, '--radius-md').inputValue(), '30px');
    assert.equal(await previewed(page, '--radius-md'), '30px');
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('in a space, Undo puts back an empty value', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase('&space=client');
    assert.equal(await field(page, '--memo').inputValue(), '');
    assert.equal(await change(page, '--memo', '1px'), 200);
    const undone = page.waitForResponse(isWrite);
    await undo(page).click();
    const response = await undone;
    assert.deepEqual([response.status(), sent(response.request())], [200, '']);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test('a Reset or a new theme that does not reach the server is said, and the screen stays', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, errors } = await openBase('&space=client');
    assert.equal(await change(page, '--space-md', '9rem'), 200);
    // the Reset button of the token's row is there once the page is read again
    await page.reload();
    const address = page.url();
    await page.route('**/__themes', (route) => route.abort());
    await page.locator('[data-reset="--space-md"]').click();
    await page.locator('.tk-toast--danger').waitFor();
    await page.locator('.tk-toast--danger [data-toast-close]').click();
    await page.locator('[data-new]').first().click();
    await page.locator('.tk-dialog input').fill('Dawn');
    await page.locator('.tk-dialog').getByRole('button', { name: 'Create the theme' }).click();
    await page.locator('.tk-toast--danger').waitFor();
    assert.equal(page.url(), address);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
