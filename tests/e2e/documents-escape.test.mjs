// The links and the image of a canvas shown in a document: a value carrying quotes stays inside its attribute (DT-57).
// The core's Markdown takes no such value in an embed (DT-39), so the browser is given a /lib/markdown.js that returns one:
// a test at the boundary of the panel's own rendering, on the real screen.
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mjs.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser, skipWithoutBrowser } from './helpers/browser.mjs';
import { makeDesignCopy, startToolkit } from './helpers/design-fixture.mts';

const QUERY = `?a="'data-x="1`;
const DIAGRAM = `b"'data-y="1`;

// what the panel is given in the place of lib/markdown.js: a page and a diagram, in the list of embeds and in the HTML
const MARKDOWN = `
export * from '/lib/core/markdown.js';
const attribute = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const embeds = [
  { kind: 'page', id: 'home', query: ${JSON.stringify(QUERY)}, alt: 'Page' },
  { kind: 'diagram', id: ${JSON.stringify(DIAGRAM)}, query: '', alt: 'Diagram' },
];
export const renderMarkdown = () => ({
  html: embeds.map((embed) => '<span class="tk-md-embed" data-embed="' + attribute(embed.kind + '/' + embed.id + embed.query) + '" data-alt="' + embed.alt + '" data-src="x"></span>').join(''),
  headings: [],
  embeds,
});
`;

describe('a canvas of a document whose value carries quotes', () => {
  const state = {};

  before(async () => {
    state.browser = await launchBrowser();
    if (!state.browser) return;
    state.context = await state.browser.newContext({ locale: 'en-US' });
    state.design = makeDesignCopy();
    mkdirSync(join(state.design.dir, 'documents'), { recursive: true });
    writeFileSync(join(state.design.dir, 'documents', 'quotes.md'), '# Quotes\n');
    state.toolkit = await startToolkit(state.design.dir);
  });
  after(async () => {
    const closed = await Promise.allSettled([state.browser?.close(), state.toolkit?.stop()]);
    // the copy goes once its server is stopped
    state.design?.cleanup();
    const failed = closed.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  });

  test('its links and its image keep the whole value and get no other attribute', async (t) => {
    if (!state.browser) return skipWithoutBrowser(t);
    const page = await state.context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/lib/markdown.js', (route) => route.fulfill({ contentType: 'text/javascript', body: MARKDOWN }));
    // an image that loads: one that fails is replaced by a message
    await page.route('**/architecture/diagrams/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));
    await page.goto(`http://127.0.0.1:${state.toolkit.port}/documents/?lang=en&doc=documents/quotes.md`);
    // the style is set once the image has loaded
    await page.waitForSelector('.tk-embed__view img[style]', { state: 'attached', timeout: 20000 });
    const attributes = (selector) => page.locator(selector).evaluateAll((elements) => elements.map((element) => Object.fromEntries([...element.attributes].map(({ name, value }) => [name, value]))));
    const pageHref = `/pages/home/${QUERY}`;
    const diagramHref = '/architecture/?diagram=b%22\'data-y%3D%221';
    assert.deepEqual(await attributes('.tk-docs__embed-link'), [
      { class: 'tk-docs__embed-link', href: pageHref },
      { class: 'tk-docs__embed-link', href: diagramHref },
    ]);
    assert.deepEqual(await attributes('.tk-embed__open'), [
      { class: 'tk-embed__open', href: pageHref },
      { class: 'tk-embed__open', href: diagramHref },
    ]);
    const [image] = await attributes('.tk-embed__view img');
    assert.deepEqual(Object.keys(image), ['src', 'alt', 'draggable', 'style']);
    assert.equal(image.src.replace(/\?v=\d+$/, ''), `/architecture/diagrams/${DIAGRAM}.svg`);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
