// The visual editor of a document takes what is dragged in from elsewhere as plain text, like a paste (no forged canvas,
// DT-57); what is dragged inside the editor is moved by the browser, its formatting kept.
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext, Locator } from 'playwright-core';
import { launchBrowser, skipWithoutBrowser } from './helpers/browser.mts';
import { makeDesignCopy, startToolkit, type Toolkit } from './helpers/design-fixture.mts';

// a canvas as the rendered Markdown writes it, its page naming another host
const FORGED = '<span class="tk-md-embed" data-embed="page//first.invalid//second.invalid/x" data-alt="A" data-src="x">forged</span>';
// inside a paragraph: a span dropped alone is taken off by the browser
const WRAPPED = `<p>a <span style="color:red">${FORGED}</span><b>m</b> b</p>`;

describe('a drop in the visual editor of a document', () => {
  // filled by before(); browser is null when the machine has none, and each test is then skipped
  const state = {} as { browser: Browser | null; context: BrowserContext; design: ReturnType<typeof makeDesignCopy>; toolkit: Toolkit };

  before(async () => {
    state.browser = await launchBrowser();
    if (!state.browser) return;
    state.context = await state.browser.newContext({ locale: 'en-US' });
    state.design = makeDesignCopy();
    mkdirSync(join(state.design.dir, 'documents'), { recursive: true });
    writeFileSync(join(state.design.dir, 'documents', 'drop.md'), '# Drop\n\nfirst **bold** words\n\nsecond line\n');
    state.toolkit = await startToolkit(state.design.dir);
  });
  after(async () => {
    const closed = await Promise.allSettled([state.browser?.close(), state.toolkit?.stop()]);
    // the copy goes once its server is stopped
    state.design?.cleanup();
    const failed = closed.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  });

  const open = async () => {
    const page = await state.context.newPage();
    const seen = { errors: [] as string[], hosts: new Set<string>() };
    page.on('pageerror', (error) => seen.errors.push(error.message));
    page.on('request', (request) => seen.hosts.add(new URL(request.url()).hostname));
    await page.goto(`http://127.0.0.1:${state.toolkit.port}/documents/?lang=en&doc=documents/drop.md`);
    await page.click('[data-doc-mode="visual"]', { timeout: 20000 });
    return { page, seen };
  };

  // the end of the text of an element, in the page's coordinates
  const endOf = (locator: Locator) => locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const box = range.getBoundingClientRect();
    return { x: box.right - 1, y: box.top + box.height / 2 };
  });

  test('HTML dragged from elsewhere arrives as its plain text, at the point of the drop', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, seen } = await open();
    const paragraphs = page.locator('.tk-docs__preview p');
    const { x, y } = await endOf(paragraphs.nth(1));
    // the browser's own drag from another window: its data, then the drop
    const session = await state.context.newCDPSession(page);
    const drop = async (items: { mimeType: string; data: string }[]) => {
      for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await session.send('Input.dispatchDragEvent', { type, x, y, data: { items, dragOperationsMask: 1 } });
    };
    // HTML with no plain text brings nothing
    const before = await page.locator('.tk-docs__preview').innerHTML();
    await drop([{ mimeType: 'text/html', data: WRAPPED }]);
    assert.equal(await page.locator('.tk-docs__preview').innerHTML(), before);
    await drop([{ mimeType: 'text/html', data: WRAPPED }, { mimeType: 'text/plain', data: ' dropped' }]);
    assert.deepEqual(await paragraphs.allTextContents(), ['first bold words', 'second line dropped']);
    // a block added reads the canvases of the document
    await page.click('[data-format="rule"]');
    await page.waitForSelector('.tk-docs__preview hr', { state: 'attached' });
    assert.equal(await page.locator('.tk-docs__preview :is(.tk-md-embed, .tk-embed)').count(), 0);
    assert.deepEqual([...seen.hosts], ['127.0.0.1']);
    assert.deepEqual(seen.errors, []);
    await page.close();
  });

  test('a text dragged inside the editor is moved, once, and stays bold', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, seen } = await open();
    const bold = page.locator('.tk-docs__preview strong');
    // a page shown in a window has a selection
    await bold.evaluate((element) => getSelection()!.selectAllChildren(element));
    // the bold words are shown: they have a box
    const from = (await bold.boundingBox())!;
    const to = await endOf(page.locator('.tk-docs__preview p').nth(1));
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
    // an element always has a text content
    await page.waitForFunction(() => document.querySelectorAll('.tk-docs__preview p')[1]?.textContent!.includes('bold'));
    assert.deepEqual(await page.locator('.tk-docs__preview :is(strong, b)').allTextContents(), ['bold']);
    assert.equal(await page.locator('.tk-docs__preview p').nth(1).locator(':is(strong, b)').count(), 1);
    // an element always has a text content
    assert.equal((await page.locator('.tk-docs__preview').textContent())!.split('bold').length - 1, 1);
    // the move over, a drop from elsewhere is filtered again
    const { x, y } = await endOf(page.locator('.tk-docs__preview p').nth(0));
    const session = await state.context.newCDPSession(page);
    const data = { items: [{ mimeType: 'text/html', data: WRAPPED }, { mimeType: 'text/plain', data: ' dropped' }], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await session.send('Input.dispatchDragEvent', { type, x, y, data });
    assert.match((await page.locator('.tk-docs__preview p').nth(0).textContent())!, / dropped$/);
    await page.click('[data-format="rule"]');
    await page.waitForSelector('.tk-docs__preview hr', { state: 'attached' });
    assert.equal(await page.locator('.tk-docs__preview :is(.tk-md-embed, .tk-embed, [style*="red"])').count(), 0);
    assert.deepEqual(await page.locator('.tk-docs__preview :is(strong, b)').allTextContents(), ['bold']);
    assert.deepEqual([...seen.hosts], ['127.0.0.1']);
    assert.deepEqual(seen.errors, []);
    await page.close();
  });

  test('a drag from the editor given up outside it does not let the next drop from elsewhere through', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const { page, seen } = await open();
    const bold = page.locator('.tk-docs__preview strong');
    // a page shown in a window has a selection
    await bold.evaluate((element) => getSelection()!.selectAllChildren(element));
    // the bold words are shown: they have a box
    const from = (await bold.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(3, 3, { steps: 10 });
    await page.mouse.up();
    const paragraphs = page.locator('.tk-docs__preview p');
    const { x, y } = await endOf(paragraphs.nth(1));
    const session = await state.context.newCDPSession(page);
    const data = { items: [{ mimeType: 'text/html', data: WRAPPED }, { mimeType: 'text/plain', data: ' dropped' }], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await session.send('Input.dispatchDragEvent', { type, x, y, data });
    assert.deepEqual(await paragraphs.allTextContents(), ['first bold words', 'second line dropped']);
    assert.deepEqual(await page.locator('.tk-docs__preview :is(strong, b)').allTextContents(), ['bold']);
    await page.click('[data-format="rule"]');
    await page.waitForSelector('.tk-docs__preview hr', { state: 'attached' });
    assert.equal(await page.locator('.tk-docs__preview :is(.tk-md-embed, .tk-embed, [style*="red"])').count(), 0);
    assert.deepEqual([...seen.hosts], ['127.0.0.1']);
    assert.deepEqual(seen.errors, []);
    await page.close();
  });
});
