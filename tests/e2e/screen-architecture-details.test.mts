// The architecture screen: what it draws during a gesture and the guards that screen-architecture does not pin (DT-19b-4).
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { canvasDetailTests, leftAfterTyping, MARKUP, noneMade, TYPED, overlayOf, prevented, served, type DetailedCanvas } from './helpers/canvas-details.mts';
import { canvasTools } from './helpers/canvas.mts';
import { atPath, openScreen, prepareDesign, settled, useScreens, type ScreenWorld } from './helpers/screens.mts';

let world: ScreenWorld;
const canvas: DetailedCanvas = {
  screen: 'architecture', css: 'tk-arch', api: '/__diagrams', param: 'diagram', key: 'diagram',
  id: 'backend/services', item: 'n2', box: [80, 120, 160, 80], attr: 'data-node', group: '__node',
  free: [560, 400], pickBox: (page) => page.locator('button[data-tool="shape:rect"]').click(), titleField: '[data-dg="title"]', textField: '[data-field="label"]',
};
const DOC = 'architecture/docs/decisions/api.md';

describe('the details of the architecture screen', () => {
  world = useScreens(prepareDesign);
  canvasDetailTests(world, canvas);
  const { open, board, at, select, unsaved, disabled, ids, selection, write } = canvasTools(world, canvas);
  const node = (id: string, shape: string, x: number, y: number, more: object = {}) => ({ id, shape, x, y, w: 160, h: 80, label: '', note: '', color: 'default', ...more });
  const link = (id: string, from: string, to: string, more: object = {}) => ({ id, from, to, label: '', note: '', style: 'solid', arrow: 'end', ...more });
  const chart = (nodes: object[], links: object[] = []) => ({ id: 'backend/services', title: 'Services', note: '', width: 800, height: 600, nodes, links, updated: '2026-12-12' });
  const inspector = '.tk-arch__inspector';
  const heading = `${inspector} .tk-panel__heading`;

  test('today: the line of a link goes from the middle of the element to the pointer, but stays hidden (DT-182)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.keyboard.press('k');
    const read = () => overlayOf(page, '.tk-arch__ink', ['x1', 'y1', 'x2', 'y2']);
    assert.deepEqual((await read()).attributes, [null, null, null, null]);
    await page.mouse.move(...(await at(page, 120, 140)));
    await page.mouse.down();
    assert.deepEqual((await read()).attributes, [null, null, null, null]);
    await page.mouse.move(...(await at(page, 600, 500)));
    const [x1, y1, x2, y2] = (await read()).attributes.map(Number) as [number, number, number, number];
    assert.deepEqual([(await read()).hidden, (await read()).displayed], [true, false]);
    assert.deepEqual([x1, y1], [160, 160]);
    assert.ok(Math.abs(x2 - 600) <= 2 && Math.abs(y2 - 500) <= 2, `${x2} ${y2}`);
    await page.mouse.move(...(await at(page, 650, 450)));
    const second = (await read()).attributes.map(Number) as [number, number, number, number];
    assert.ok(second[0] === 160 && second[1] === 160 && Math.abs(second[2] - 650) <= 2 && Math.abs(second[3] - 450) <= 2, `${second}`);
    await page.mouse.up();
    assert.deepEqual((await read()).attributes, [null, null, null, null]);
    assert.deepEqual([await unsaved(page), await disabled(page, 'undo')], [false, true]);
    assert.deepEqual(problems, []);
  });

  test('with the Link tool, a press beside every element starts nothing, and keeps the selection', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await page.keyboard.press('k');
    await page.mouse.click(...(await at(page, 700, 500)));
    assert.deepEqual(await selection(page), [80, 120, 160, 80]);
    assert.equal((await ids(page)).length, 3);
    assert.deepEqual(problems, []);
  });

  test('with a link selected, an arrow is left to the browser and Delete is not', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.mouse.click(...(await at(page, 300, 175)));
    await page.locator('.tk-arch__link--selected').waitFor();
    assert.equal(await prevented(page, 'ArrowRight'), false);
    assert.equal(await prevented(page, 'Delete'), true);
    assert.equal(await page.locator('.tk-arch__link').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a link released outside the window joins nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.keyboard.press('k');
    await page.mouse.move(...(await at(page, 120, 140)));
    await page.mouse.down();
    await page.mouse.move(-40, -40);
    await page.mouse.up();
    await settled(page);
    assert.equal(await page.locator('.tk-arch__link').count(), 1);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('without a clipboard, the embed line is still said copied', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('backend/services', async (before) => {
      await before.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    });
    await page.locator('[data-copy-embed]').click();
    assert.equal(await page.locator('.tk-toast__message').textContent(), 'Copied');
    assert.deepEqual(problems, []);
  });

  test('a document opened then left keeps the other parameters of the address', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/architecture/?lang=en&diagram=backend%2Fservices&keep=1');
    await board(page).waitFor();
    await settled(page);
    const query = () => [...new URL(page.url()).searchParams];
    await page.locator(`[data-doc="${DOC}"]`).click();
    await page.locator('.tk-docs__bar').waitFor();
    await settled(page);
    assert.deepEqual(query(), [['lang', 'en'], ['keep', '1'], ['doc', DOC]]);
    await page.locator('[data-open="backend/services"]').click();
    await board(page).waitFor();
    await settled(page);
    assert.deepEqual(query(), [['lang', 'en'], ['keep', '1'], ['diagram', 'backend/services']]);
    assert.deepEqual(problems, []);
  });

  test('the texts of the design and of its shapes are written as text, wherever they are shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const drawn = { ...chart([node('n1', 'odd', 80, 120, { label: MARKUP, note: TYPED }), node('n2', MARKUP, 400, 120, { label: MARKUP })], [link('l1', 'n1', 'n2', { label: TYPED, note: TYPED })]), id: MARKUP, title: MARKUP, note: TYPED };
    const row = { id: MARKUP, title: MARKUP, width: 800, height: 600, nodes: 2, notes: 1, updated: '2026-12-12' };
    const shape = { id: 'odd', label: MARKUP, title: MARKUP, viewBox: '0 0 10 10', text: 'inside', fit: 'stretch', zone: false, note: false, inner: '', source: 'project' };
    const { page, problems } = await openScreen(world, `/architecture/?diagram=${encodeURIComponent(MARKUP)}`, async (before) => {
      await served(before, '/__diagrams', [row], drawn);
      await before.route(atPath('/__shapes'), (route) => route.fulfill({ json: [shape] }));
    });
    await board(page).waitFor();
    await settled(page);
    const item = page.locator('.tk-arch__diagrams [data-open]');
    assert.deepEqual([await item.getAttribute('data-open'), await item.getAttribute('href'), await item.locator('.tk-arch__item-name').textContent()], [MARKUP, `?diagram=${MARKUP}`, MARKUP]);
    const tool = page.locator('button[data-tool="shape:odd"]');
    assert.deepEqual([await tool.getAttribute('title'), await tool.getAttribute('aria-label')], [MARKUP, MARKUP]);
    assert.equal(await board(page).getAttribute('aria-label'), MARKUP);
    assert.equal(await page.locator(heading).textContent(), MARKUP);
    for (const field of ['[data-dg="title"]', '[data-place]']) assert.equal(await page.locator(field).inputValue(), MARKUP, field);
    assert.equal(await page.locator('[data-dg="note"]').inputValue(), TYPED);
    assert.deepEqual(await page.locator('.tk-arch__command').allTextContents(), [`npm run diagrams -- ${MARKUP}`, `![Diagram: ${MARKUP}](architecture/diagrams/${MARKUP}.svg "dezaign:diagram/${MARKUP}")`]);
    assert.equal(await page.locator('.tk-arch__image').getAttribute('href'), `/architecture/diagrams/${MARKUP}.svg`);
    await noneMade(page, 'tk-arch');
    await select(page, 'n1');
    assert.equal(await page.locator(heading).textContent(), `${MARKUP} n1`);
    assert.equal(await page.locator(`${inspector} [data-field="label"]`).inputValue(), MARKUP);
    assert.equal(await page.locator(`${inspector} [data-field="note"]`).inputValue(), TYPED);
    assert.equal((await page.locator(`${inspector} option[value="odd"]`).textContent())!.startsWith(MARKUP), true);
    await noneMade(page, 'tk-arch');
    await select(page, 'n2');
    // a shape that is not in the catalog is named as it is written
    assert.equal(await page.locator(heading).textContent(), `${MARKUP} n2`);
    await noneMade(page, 'tk-arch');
    await page.mouse.click(...(await at(page, 320, 160)));
    assert.equal(await page.locator(heading).textContent(), `${MARKUP} → ${MARKUP}`);
    for (const field of ['label', 'note']) assert.equal(await page.locator(`${inspector} [data-field="${field}"]`).inputValue(), TYPED, field);
    await noneMade(page, 'tk-arch');
    assert.deepEqual(problems, []);
  });

  test('the inspector of a shape of the project, of a shape unknown and of a note', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    write('architecture/diagrams/backend/services.json', chart([node('n1', 'gadget', 40, 40), node('n2', 'gone', 280, 40), node('n3', 'note', 520, 40)]));
    // a shape of the project is served beside those of the toolkit
    const { page, problems } = await open('backend/services', async (before) => {
      await before.route(atPath('/__shapes'), async (route) => {
        const shapes = (await (await route.fetch()).json()) as { id: string }[];
        await route.fulfill({ json: [...shapes, { ...shapes.find((shape) => shape.id === 'rect'), id: 'gadget', label: 'Gadget', title: 'Gadget', source: 'project' }] });
      });
    });
    const labels = () => page.locator(`${inspector} .tk-field__label`).allTextContents();
    await select(page, 'n1');
    assert.equal(await page.locator(heading).textContent(), 'Gadget n1');
    assert.equal(await page.locator(`${inspector} option[value="gadget"]`).textContent(), 'Gadget · project shape');
    assert.equal(await page.locator(`${inspector} option[value="rect"]`).textContent(), 'Box');
    assert.deepEqual(await labels(), ['Shape', 'Label', 'Note for the reader', 'Color', 'X', 'Y', 'Width', 'Height']);
    await select(page, 'n2');
    assert.equal(await page.locator(heading).textContent(), 'gone n2');
    await select(page, 'n3');
    assert.deepEqual(await labels(), ['Shape', 'Note text', 'Color', 'X', 'Y', 'Width', 'Height']);
    assert.deepEqual(problems, []);
  });

  test('the heading of a link names each end by its label, else its shape, else its id', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    write('architecture/diagrams/backend/services.json', chart([node('n1', 'rect', 40, 40), node('n2', 'database', 360, 40), node('n3', 'gone', 40, 280), node('n4', 'rect', 360, 280, { label: 'API' })], [link('l1', 'n1', 'n2'), link('l2', 'n3', 'n4')]));
    const { page, problems } = await open();
    await page.mouse.click(...(await at(page, 280, 80)));
    assert.equal(await page.locator(heading).textContent(), 'Box → Database');
    await page.mouse.click(...(await at(page, 280, 320)));
    assert.equal(await page.locator(heading).textContent(), 'n3 → API');
    assert.deepEqual(problems, []);
  });

  test('the number of a note is at the top right of its element or above the middle of its link, inside the diagram', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    write('architecture/diagrams/backend/services.json', chart([node('n1', 'rect', 40, 0, { note: 'n' }), node('n2', 'rect', 640, 120, { note: 'n' }), node('n3', 'rect', 40, 280, { note: 'n' }), node('n4', 'rect', 360, 280)], [link('l1', 'n3', 'n4', { note: 'n' })]));
    const { page, problems } = await open();
    const marks = await page.locator('.tk-arch__mark circle').evaluateAll((circles) => circles.map((circle) => [Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))]));
    assert.deepEqual(marks.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!), [[200, 10], [200, 280], [294, 306], [790, 120]]);
    assert.deepEqual(problems, []);
  });

  test('each color has its ink and its fill', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    const swatches = await page.locator('.tk-arch__color').evaluateAll((buttons) => buttons.map((button) => `${button.getAttribute('data-color')} ${button.getAttribute('style')}`));
    assert.deepEqual(swatches, ([['default', '#2b2f36', '#ffffff'], ['blue', '#1d4ed8', '#eff4ff'], ['green', '#15803d', '#ecfdf3'], ['orange', '#c2410c', '#fff4ec'], ['red', '#b91c1c', '#fef1f1'], ['purple', '#6d28d9', '#f5f0ff'], ['gray', '#6b7280', '#f6f7f9']] as const)
      .map(([name, ink, fill]) => `${name} --tk-arch-ink:${ink};--tk-arch-fill:${fill}`));
    assert.deepEqual(problems, []);
  });

  test('a note of the diagram, a label and a note of an element, typed then left, are cleaned', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    const folders = '/__folders?area=diagrams&space=';
    await leftAfterTyping(page, `${inspector} [data-dg="note"]`, folders, requests);
    await select(page);
    for (const field of ['label', 'note']) await leftAfterTyping(page, `${inspector} [data-field="${field}"]`, folders, requests);
    assert.deepEqual(problems, []);
  });

  test('the area that takes the pointer along a link, and the line of a link being drawn, are the same on screen at two zooms', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const strokes = () => board(page).evaluate((svg: SVGSVGElement) => {
      const zoom = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      return { zoom, widths: ['.tk-arch__link-hit', '.tk-arch__ink'].map((selector) => Number(svg.querySelector(selector)!.getAttribute('stroke-width')) * zoom) };
    });
    for (const clicks of [['-1'], ['1', '1', '1']]) {
      for (const click of clicks) await page.locator(`[data-zoom="${click}"]`).click();
      const { zoom, widths: [hit, ink] } = await strokes();
      assert.ok(Math.abs(zoom - 1) > 0.05, `${zoom}`);
      assert.ok(Math.abs(hit! - 14) <= 0.14 && Math.abs(ink! - 2) <= 0.02, `${hit} ${ink} at ${zoom}`);
    }
    assert.deepEqual(problems, []);
  });

  test('while a document is open, no key is kept and a resize leaves the document', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator(`[data-doc="${DOC}"]`).click();
    await page.locator('.tk-docs__bar').waitFor();
    await settled(page);
    for (const key of ['Control+z', 'Control+d', 'Delete']) assert.equal(await prevented(page, key), false, key);
    const inspector = await page.locator('.tk-arch__inspector').innerHTML();
    await page.setViewportSize({ width: 1100, height: 600 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await board(page).count(), 0);
    assert.equal(await page.locator('.tk-arch__empty').count(), 0);
    assert.equal(await page.locator('.tk-docs__bar').count(), 1);
    assert.equal(await page.locator('.tk-arch__inspector').innerHTML(), inspector);
    assert.deepEqual(problems, []);
  });
});
