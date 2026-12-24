// The themes screen on the real server: a last token without ';' is read, and Undo after a refused change puts back the last
// value that was saved, never the refused one; writes go one at a time and a failed one is said (DT-73). And the rest of the
// screen as it behaves today (DT-19b, P0); a test named `today: …` pins a known defect.
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page, Request } from 'playwright-core';
import { launchBrowser, skipWithoutBrowser } from './helpers/browser.mts';
import { makeDesignCopy, startToolkit, type Toolkit } from './helpers/design-fixture.mts';
import { get, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, sent, settled, storageOf, toastMessages, unreachable, useScreens, writes } from './helpers/screens.mts';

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
  const sentValue = (request: Request) => (request.postDataJSON() as { value: string }).value;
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
    assert.deepEqual([response.status(), sentValue(response.request())], [200, '2rem']);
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
    assert.equal(sentValue((await undone).request()), '2rem');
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
    page.on('request', (request) => { if (request.url().endsWith('/__themes')) writes.push(sentValue(request)); });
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
    const next = page.waitForResponse((response) => isWrite(response) && sentValue(response.request()) === '30px');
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
    assert.deepEqual([response.status(), sentValue(response.request())], [200, '']);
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

// A second browser and design (CR-95): the tests above share a design whose sheets are damaged on purpose (a token without
// its ';', empty tokens), which would change every expected value below; these start from the prepared design, reset after each.
describe('the themes screen: its reads, search, a new theme, the application\'s theme and a space\'s own values (DT-19b)', () => {
  const world = useScreens(prepareDesign);
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  const file = (path: string) => readDesignFile(world, path);
  const theme = () => (JSON.parse(file('design.json')) as { theme?: string }).theme;
  async function open(query = '', before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `/themes/?lang=en${query}`, before);
    await opened.page.locator('[data-shell-appearance]').waitFor();
    // the preview is loaded: its values are resolved
    await opened.page.waitForFunction(() => [...document.querySelectorAll('[data-swatch]')].some((swatch) => swatch.getAttribute('style')));
    return opened;
  }
  const shownRows = (page: Page) => page.locator('.tk-themes__row:not([hidden])').evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.name));
  const toast = (page: Page, text: string) => page.locator('.tk-toast', { hasText: text }).waitFor();
  const value = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
  const enter = async (page: Page, name: string, text: string) => {
    await value(page, name).fill(text);
    await value(page, name).press('Tab');
  };
  // the toast leaves at the click: the Undo is done once its write is answered and its own toast (with no Undo) is there
  const undoIt = async (page: Page) => {
    await page.locator('.tk-toast__action').waitFor();
    const answered = page.waitForResponse((response) => response.url().endsWith('/__themes'));
    await page.locator('.tk-toast__action').click();
    await answered;
    await page.locator('.tk-toast--success').waitFor();
  };
  const reads = ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces', '/tokens/tokens.css'].map(get);

  test('the data requests in order: the base, then a theme of a space level by level', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const base = await open();
    assert.deepEqual(base.requests, reads);
    assert.deepEqual(base.problems, []);
    const spaced = await open('&theme=night&space=client');
    assert.deepEqual(spaced.requests, [...reads, ...['/__spaces', '/client/tokens/tokens.css', '/tokens/themes/night.css', '/client/tokens/themes/night.css'].map(get)]);
    // the space has no value of its own for the theme yet
    assert.deepEqual(spaced.problems, ['status: 404 GET /client/tokens/themes/night.css']);
  });

  test('the search hides the tokens and the groups that do not match', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    const all = await shownRows(page);
    const search = page.locator('[data-search]');
    await search.fill('  RADIUS ');
    assert.deepEqual(await shownRows(page), ['--radius-sm', '--radius-md', '--radius-full']);
    assert.equal(await page.locator('.tk-themes__group:not([hidden])').count(), 1);
    assert.equal(await page.locator('[data-no-match]').isHidden(), true);
    await search.fill('nothing');
    assert.deepEqual(await shownRows(page), []);
    assert.equal(await page.locator('[data-no-match] h2').textContent(), 'No token matches');
    assert.equal(await page.locator('[data-no-match]').isHidden(), false);
    await search.fill('');
    assert.deepEqual(await shownRows(page), all);
    await settled(page);
    assert.deepEqual(requests, reads);
    assert.deepEqual(problems, []);
  });

  test('preview everywhere is kept in this browser, and taken back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&theme=night');
    const button = page.locator('[data-preview]');
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    await pauseClock(page);
    await button.click();
    await toast(page, 'Every page of the design now shows Night in this browser. The application is not affected.');
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await storageOf(page), { 'design.theme': 'night' });
    await button.click();
    await toast(page, 'The pages show the application’s theme again.');
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await storageOf(page), {});
    assert.deepEqual(problems, []);
  });

  const newTheme = async (page: Page, button: 'first' | 'last', name: string) => {
    const buttons = page.locator('[data-new]');
    await (button === 'first' ? buttons.first() : buttons.last()).click();
    await page.locator('.tk-dialog input').fill(name);
  };
  const create = (page: Page) => page.locator('.tk-dialog').getByRole('button', { name: 'Create the theme' }).click();

  test('Duplicate asks the name, says the file, writes the copy and shows it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('&theme=night');
    requests.length = 0;
    await newTheme(page, 'last', 'Dawn Étoile!');
    assert.equal(await page.locator('.tk-dialog__body p').textContent(), 'A copy of every value of Night; then change what differs.');
    assert.equal(await page.locator('[data-dialog-hint]').textContent(), 'File: tokens/themes/dawn-etoile.css');
    await create(page);
    await page.locator('h1', { hasText: 'Dawn Étoile!' }).waitFor();
    assert.equal(new URL(page.url()).search, '?theme=dawn-etoile');
    assert.deepEqual(writes(requests), [sent('POST', '/__themes', { id: 'dawn-etoile', title: 'Dawn Étoile!', from: 'night' })]);
    assert.match(file('ui/tokens/themes/dawn-etoile.css'), /--color-surface: #000000;/);
    assert.deepEqual(problems, []);
  });

  test('a new theme left or named with nothing writes nothing; a name taken is refused and said', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await newTheme(page, 'first', 'Dawn');
    await page.keyboard.press('Escape');
    await newTheme(page, 'first', '  ');
    await create(page);
    await settled(page);
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(requests, []);
    const address = page.url();
    await newTheme(page, 'first', 'Night');
    await create(page);
    await page.locator('.tk-toast--danger').waitFor();
    assert.deepEqual(await toastMessages(page), ['Not created: The theme night exists']);
    assert.equal(page.url(), address);
    assert.deepEqual(problems, ['status: 400 POST /__themes']);
  });

  const official = async (page: Page) => {
    await page.locator('[data-official]').click();
    await page.locator('.tk-dialog').getByRole('button', { name: 'Make it the application' }).click();
  };

  test('Make it the application\'s asks, writes design.json, drops the preview of this browser and reloads', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('&theme=night&space=client');
    await page.locator('[data-preview]').click();
    requests.length = 0;
    await page.locator('[data-official]').click();
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Make it the application’s theme?');
    await page.keyboard.press('Escape');
    await settled(page);
    assert.deepEqual(requests, []);
    await official(page);
    await page.locator('[data-official][disabled]').waitFor();
    assert.equal(new URL(page.url()).search, '?theme=night&space=client');
    assert.deepEqual(writes(requests), [sent('PUT', '/__themes', { id: 'night' })]);
    assert.equal(theme(), 'night');
    assert.deepEqual(await storageOf(page), {});
    // the space has no value of its own for the theme: read before the write, then after the reload
    assert.deepEqual(problems, ['status: 404 GET /client/tokens/themes/night.css', 'status: 404 GET /client/tokens/themes/night.css']);
  });

  test('a refused theme of the application is said, and nothing changes', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&theme=night', (p) => refuse(p, '/__themes', { body: 'no' }));
    await page.locator('[data-preview]').click();
    await official(page);
    await toast(page, 'Not changed: no');
    assert.deepEqual(await storageOf(page), { 'design.theme': 'night' });
    assert.equal(theme(), undefined);
    assert.deepEqual(problems, ['status: 400 PUT /__themes']);
  });

  test('a theme of the application that does not reach the server is said, and nothing changes', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('&theme=night', (p) => unreachable(p, '/__themes', { method: 'PUT' }));
    await page.locator('[data-preview]').click();
    requests.length = 0;
    await official(page);
    await toast(page, 'Not changed: Failed to fetch');
    assert.deepEqual(await toastMessages(page), ['Not changed: Failed to fetch']);
    assert.deepEqual(writes(requests), [sent('PUT', '/__themes', { id: 'night' })]);
    assert.deepEqual(await storageOf(page), { 'design.theme': 'night' });
    assert.equal(theme(), undefined);
    assert.deepEqual(problems, ['failed: PUT /__themes net::ERR_FAILED']);
  });

  // -- colors, the space's own values in a theme, the choices, the preview and the lists

  const swatch = (page: Page, name: string) => page.locator(`[data-color="${name}"]`);
  const written = (page: Page) => page.waitForResponse((response) => response.url().endsWith('/__themes'));
  const resets = (page: Page) => page.locator('[data-reset]').evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.reset));

  test('a color of three digits fills the picker; the picker writes the field, the field moves the picker', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const tokens = join(world.dir, 'ui/tokens/tokens.css');
    writeFileSync(tokens, readFileSync(tokens, 'utf8').replace('--color-surface: var(--white);', '--color-surface: #abc;'));
    const { page, requests, problems } = await open();
    assert.equal(await value(page, '--color-surface').inputValue(), '#abc');
    assert.equal(await swatch(page, '--color-surface').inputValue(), '#aabbcc');
    requests.length = 0;
    await pauseClock(page);
    const picked = written(page);
    await swatch(page, '--color-surface').evaluate((element) => {
      (element as HTMLInputElement).value = '#123456';
      element.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await picked;
    assert.equal(await value(page, '--color-surface').inputValue(), '#123456');
    const typed = written(page);
    await enter(page, '--color-surface', ' #fed ');
    await typed;
    assert.equal(await value(page, '--color-surface').inputValue(), '#fed');
    assert.equal(await swatch(page, '--color-surface').inputValue(), '#ffeedd');
    assert.deepEqual(writes(requests), [sent('PATCH', '/__themes', { theme: 'base', name: '--color-surface', value: '#123456', space: '' }), sent('PATCH', '/__themes', { theme: 'base', name: '--color-surface', value: '#fed', space: '' })]);
    assert.deepEqual(problems, []);
  });

  test('in a theme of a space, the space\'s own value wins over the shared theme\'s, and only it can be reset', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    mkdirSync(join(world.dir, 'ui/client/tokens/themes'), { recursive: true });
    writeFileSync(join(world.dir, 'ui/client/tokens/themes/night.css'), ":root[data-theme='night'] {\n  --color-surface: #111111;\n}\n");
    const { page, problems } = await open('&theme=night&space=client');
    assert.equal(await value(page, '--color-surface').inputValue(), '#111111');
    assert.equal(await value(page, '--color-text').inputValue(), '#ffffff');
    assert.equal(await value(page, '--color-accent').inputValue(), '#0a7d4f');
    assert.deepEqual(await resets(page), ['--color-surface']);
    assert.equal(await page.locator('.tk-themes__bar .tk-mono').textContent(), 'client/tokens/themes/night.css');
    assert.deepEqual(problems, []);
  });

  test('an unknown theme and an unknown space show the shared base', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&theme=nope&space=nope');
    assert.equal(await page.locator('h1').textContent(), 'Base');
    assert.equal(await page.locator('.tk-themes__bar .tk-mono').textContent(), 'tokens/tokens.css');
    assert.equal(await page.locator('[data-space]').inputValue(), '');
    assert.equal(await value(page, '--color-accent').inputValue(), 'var(--blue-500)');
    assert.deepEqual(problems, []);
  });

  test('choosing a space opens it, and the page chosen is shown in the preview', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&theme=night');
    const frame = page.locator('.tk-themes__screen iframe');
    const loaded = page.waitForEvent('load');
    await page.locator('[data-space]').selectOption('client');
    await loaded;
    await page.locator('[data-shell-appearance]').waitFor();
    assert.equal(new URL(page.url()).search, '?lang=en&theme=night&space=client');
    const options = await page.locator('.tk-themes__page option').evaluateAll((all) => all.map((option) => [(option as HTMLOptionElement).value, option.textContent]));
    assert.deepEqual(options, [['/client/web/pages/welcome/', 'Welcome · client/web'], ['/client/spec/', 'Design specification']]);
    assert.equal(await frame.getAttribute('src'), '/client/web/pages/welcome/?theme=night&lang=en&toolbar=none');
    await page.locator('.tk-themes__page').selectOption('/client/spec/');
    assert.equal(await frame.getAttribute('src'), '/client/spec/?theme=night&lang=en&toolbar=none');
    // the space has no value of its own for the theme yet
    assert.deepEqual(problems, ['status: 404 GET /client/tokens/themes/night.css']);
  });

  test('the resolved values of the preview are beside the fields, and the lists offer the primitives and the scales', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const resolved = (name: string) => page.locator(`[data-resolved="${name}"]`).textContent();
    assert.equal(await resolved('--color-accent'), '#2f6bff');
    assert.equal(await resolved('--color-bg-base'), '#f6f7f9');
    // the same as the field: nothing beside it
    assert.equal(await resolved('--space-md'), '');
    const options = (id: string) => page.locator(`#${id} option`).evaluateAll((all) => all.map((option) => [(option as HTMLOptionElement).value, option.textContent]));
    assert.deepEqual(await options('tk-themes-colors'), [['var(--gray-50)', '#f6f7f9'], ['var(--gray-200)', '#d9dde3'], ['var(--gray-500)', '#6b7280'], ['var(--gray-800)', '#1f2937'], ['var(--gray-950)', '#0b1020'], ['var(--blue-500)', '#2f6bff'], ['var(--blue-600)', '#1f56e0'], ['var(--red-600)', '#d93636'], ['var(--white)', '#ffffff']]);
    assert.deepEqual(await options('tk-themes-sizes'), [['var(--font-size-sm)', '0.875rem'], ['var(--font-size-md)', '1rem'], ['var(--font-size-lg)', '1.25rem'], ['var(--font-size-xl)', '1.75rem'], ['var(--space-xs)', '0.25rem'], ['var(--space-sm)', '0.5rem'], ['var(--space-md)', '1rem'], ['var(--space-lg)', '1.5rem'], ['var(--space-xl)', '2.5rem'], ['var(--radius-sm)', '8px'], ['var(--radius-md)', '12px'], ['var(--radius-full)', '999px']]);
    assert.equal(await value(page, '--color-accent').getAttribute('list'), 'tk-themes-colors');
    assert.equal(await value(page, '--space-md').getAttribute('list'), 'tk-themes-sizes');
    assert.deepEqual(problems, []);
  });

  test('Reset removes the value of the space and shows the inherited one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('&space=client');
    assert.equal(await value(page, '--color-accent').inputValue(), '#0a7d4f');
    assert.deepEqual(await page.locator('[data-reset]').evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.reset)), ['--color-accent', '--color-badge']);
    requests.length = 0;
    const loaded = page.waitForEvent('load');
    await page.locator('[data-reset="--color-accent"]').click();
    await loaded;
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(writes(requests), [sent('PATCH', '/__themes', { theme: 'base', name: '--color-accent', value: '', space: 'client' })]);
    assert.equal(await value(page, '--color-accent').inputValue(), 'var(--blue-500)');
    assert.equal(await page.locator('[data-reset="--color-accent"]').count(), 0);
    assert.doesNotMatch(file('ui/client/tokens/tokens.css'), /--color-accent/);
    assert.deepEqual(problems, []);
  });

  test('a refused Reset is said, and the screen stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('&space=client', (p) => refuse(p, '/__themes', { body: 'no' }));
    requests.length = 0;
    await page.locator('[data-reset="--color-accent"]').click();
    await toast(page, 'Not saved: no');
    assert.equal(await value(page, '--color-accent').inputValue(), '#0a7d4f');
    assert.equal(requests.length, 1);
    assert.deepEqual(problems, ['status: 400 PATCH /__themes']);
  });

  test('today: in a theme, Undo writes the inherited value as an own value of the theme (DT-71)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('&theme=night');
    const before = await value(page, '--space-md').inputValue();
    assert.equal(before, '1rem');
    assert.doesNotMatch(file('ui/tokens/themes/night.css'), /--space-md/);
    requests.length = 0;
    await pauseClock(page);
    await enter(page, '--space-md', '2rem');
    await undoIt(page);
    assert.deepEqual(writes(requests), [sent('PATCH', '/__themes', { theme: 'night', name: '--space-md', value: '2rem', space: '' }), sent('PATCH', '/__themes', { theme: 'night', name: '--space-md', value: '1rem', space: '' })]);
    assert.match(file('ui/tokens/themes/night.css'), /--space-md: 1rem;/);
    assert.deepEqual(problems, []);
  });

  test('today: a token declared twice gives two rows, and Undo writes the last one\'s value (DT-129)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const tokens = join(world.dir, 'ui/tokens/tokens.css');
    writeFileSync(tokens, readFileSync(tokens, 'utf8').replace('--duration-fast: 120ms;', '--duration-fast: 120ms;\n  --space-md: 3rem;'));
    const { page, requests, problems } = await open();
    const rows = page.locator('[data-token="--space-md"]');
    assert.deepEqual(await rows.evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value)), ['1rem', '3rem']);
    requests.length = 0;
    await pauseClock(page);
    await rows.first().fill('2rem');
    await rows.first().press('Tab');
    await undoIt(page);
    assert.deepEqual(writes(requests), [sent('PATCH', '/__themes', { theme: 'base', name: '--space-md', value: '2rem', space: '' }), sent('PATCH', '/__themes', { theme: 'base', name: '--space-md', value: '3rem', space: '' })]);
    assert.deepEqual(await rows.evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value)), ['3rem', '3rem']);
    assert.deepEqual(problems, []);
  });
});
