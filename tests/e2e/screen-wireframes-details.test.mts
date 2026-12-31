// The wireframes screen: what it draws during a gesture and the guards that screen-wireframes does not pin (DT-19b-4).
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { canvasDetailTests, leftAfterTyping, MARKUP, noneMade, TYPED, overlayOf, served, type DetailedCanvas } from './helpers/canvas-details.mts';
import { canvasTools } from './helpers/canvas.mts';
import { changeDesign, openScreen, prepareDesign, settled, useScreens, type ScreenWorld } from './helpers/screens.mts';

let world: ScreenWorld;
const canvas: DetailedCanvas = {
  screen: 'wireframes', css: 'tk-wireframes', api: '/__wireframes', param: 'id', key: 'wireframe',
  id: 'mobile/sign-in', item: 'e2', box: [16, 200, 200, 40], attr: 'data-id', group: '__element',
  free: [40, 400], pickBox: (page) => page.keyboard.press('b'), titleField: '[data-wf="title"]', textField: '[data-field="text"]',
};

describe('the details of the wireframes screen', () => {
  world = useScreens(prepareDesign);
  canvasDetailTests(world, canvas);
  const { open, board, at, select, unsaved, disabled, ids, selection, write } = canvasTools(world, canvas);
  const element = (id: string, type: string, x: number, y: number, more: object = {}) => ({ id, type, x, y, w: 160, h: 40, text: '', note: '', ...more });
  const sheet = (elements: object[]) => ({ id: 'mobile/sign-in', title: 'Sign in', page: null, width: 375, height: 812, note: '', elements, updated: '2026-12-12' });
  const inspector = '.tk-wireframes__inspector';

  test('today: the stroke of the pen is followed while it is drawn, inside the board, but stays hidden (DT-182)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('button[data-tool="pen"]').click();
    const read = () => overlayOf(page, '.tk-wireframes__ink', ['points']);
    assert.deepEqual((await read()).attributes, ['']);
    await page.mouse.move(...(await at(page, 40, 400)));
    await page.mouse.down();
    assert.deepEqual((await read()).attributes, ['']);
    await page.mouse.move(...(await at(page, 100, 420)));
    await page.mouse.move(...(await at(page, 160, 400)));
    const points = (await read()).attributes[0]!.split(' ');
    assert.equal(points.length, 3);
    for (const [index, [px, py]] of ([[40, 400], [100, 420], [160, 400]] as const).entries()) {
      assert.match(points[index]!, /^\d+\.\d,\d+\.\d$/);
      const [x, y] = points[index]!.split(',').map(Number) as [number, number];
      assert.ok(Math.abs(x - px) <= 2 && Math.abs(y - py) <= 2, `${index}: ${x},${y}`);
    }
    assert.deepEqual([(await read()).hidden, (await read()).displayed], [true, false]);
    // past the board, a point stays on its edge
    const main = (await page.locator('.tk-tool-shell__main').boundingBox())!;
    await page.mouse.move(main.x + 3, main.y + 3);
    assert.equal((await read()).attributes[0]!.split(' ').at(-1), '0.0,0.0');
    // above the board alone: only the height stays on the edge
    await page.mouse.move((await at(page, 100, 0))[0], main.y + 3);
    const [x, y] = (await read()).attributes[0]!.split(' ').at(-1)!.split(',').map(Number) as [number, number];
    assert.ok(Math.abs(x - 100) <= 2 && y === 0, `${x},${y}`);
    assert.deepEqual([await unsaved(page), await disabled(page, 'undo')], [false, true]);
    await page.mouse.up();
    assert.equal((await ids(page)).length, 3);
    assert.deepEqual(problems, []);
  });

  test('a double click reaching an element focuses its text; reaching the board beside, it does not', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    const focused = () => page.locator(`${inspector} [data-field="text"]`).evaluate((field) => field === document.activeElement);
    // the event alone: a real double click selects or unselects first
    await page.locator('.tk-wireframes__board [data-board]').dispatchEvent('dblclick');
    assert.equal(await focused(), false);
    await page.locator('.tk-wireframes__element[data-id="e2"] .tk-wireframes__hit').dispatchEvent('dblclick');
    assert.equal(await focused(), true);
    assert.deepEqual(problems, []);
  });

  test('the texts of the design are written as text, wherever they are shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const drawn = { ...sheet([element('e1', 'box', 40, 40, { text: TYPED, note: TYPED })]), id: MARKUP, title: MARKUP, page: MARKUP, note: TYPED };
    const row = { id: MARKUP, title: MARKUP, page: null, width: 375, height: 812, elements: 1, notes: 1, updated: '2026-12-12' };
    const { page, problems } = await openScreen(world, `/wireframes/?id=${encodeURIComponent(MARKUP)}`, async (before) => {
      await served(before, '/__wireframes', [row], drawn);
      await changeDesign(before, (design) => { design.pages = [{ id: MARKUP, title: MARKUP, status: 'draft', validatedOn: null }] as typeof design.pages; });
    });
    await board(page).waitFor();
    await settled(page);
    const item = page.locator('.tk-wireframes__side [data-open]');
    assert.deepEqual([await item.getAttribute('data-open'), await item.getAttribute('href'), await item.locator('.tk-wireframes__item-name').textContent()], [MARKUP, `?id=${MARKUP}`, MARKUP]);
    assert.equal(await board(page).getAttribute('aria-label'), MARKUP);
    assert.equal(await page.locator('.tk-panel__heading').textContent(), MARKUP);
    for (const field of ['[data-wf="title"]', '[data-wf="page"]', '[data-place]']) assert.equal(await page.locator(field).inputValue(), MARKUP, field);
    assert.equal(await page.locator('[data-wf="note"]').inputValue(), TYPED);
    assert.deepEqual(await page.locator('#tk-wf-pages option').evaluateAll((options) => options.map((option) => [option.getAttribute('value'), option.textContent])), [[MARKUP, MARKUP]]);
    assert.equal(await page.locator('.tk-wireframes__command').textContent(), `npm run wireframes -- ${MARKUP}`);
    assert.equal(await page.locator('.tk-wireframes__image').getAttribute('href'), `/wireframes/${MARKUP}.svg`);
    await noneMade(page, 'tk-wireframes');
    await page.locator('[data-delete]').click();
    assert.equal(await page.locator('.tk-dialog b').count(), 0);
    assert.equal((await page.locator('.tk-dialog p').textContent())!.includes(MARKUP), true);
    await page.locator('.tk-dialog__actions button', { hasText: 'Cancel' }).click();
    await select(page, 'e1');
    for (const field of ['text', 'note']) assert.equal(await page.locator(`${inspector} [data-field="${field}"]`).inputValue(), TYPED, field);
    await noneMade(page, 'tk-wireframes');
    assert.deepEqual(problems, []);
  });

  test('the inspector of a note, a list and a sketch', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    write('ui/wireframes/mobile/sign-in.json', sheet([element('e1', 'note', 40, 40, { text: 'Ask' }), element('e2', 'list', 40, 120, { text: 'One' }), element('e3', 'sketch', 40, 200, { points: [[0, 0], [1, 1]] })]));
    const { page, problems } = await open();
    const seen = () => page.locator(inspector).evaluate((panel) => ({
      labels: [...panel.querySelectorAll('.tk-field__label')].map((label) => label.textContent),
      rows: [...panel.querySelectorAll('textarea')].map((field) => [field.dataset.field, field.rows]),
      hints: [...panel.querySelectorAll('.tk-wireframes__hint')].map((hint) => hint.textContent),
      sketch: panel.querySelector('option[value="sketch"]') !== null,
    }));
    const of = async (id: string) => {
      await select(page, id);
      return seen();
    };
    assert.deepEqual(await of('e1'), { labels: ['Type', 'Note text', 'X', 'Y', 'Width', 'Height'], rows: [['text', 2]], hints: [], sketch: false });
    assert.deepEqual(await of('e2'), { labels: ['Type', 'Text it shows', 'Note for the agent', 'X', 'Y', 'Width', 'Height'], rows: [['text', 4], ['note', 3]], hints: ['One row per line.'], sketch: false });
    assert.deepEqual(await of('e3'), { labels: ['Type', 'Note for the agent', 'X', 'Y', 'Width', 'Height'], rows: [['note', 3]], hints: ['A freehand drawing: change its type to make it a structured element.'], sketch: true });
    assert.deepEqual(problems, []);
  });

  test('the number of a note is at the top right of its element, inside the board; a free note has it at its corner', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    write('ui/wireframes/mobile/sign-in.json', sheet([element('e1', 'note', 40, 0, { text: 'Free' }), element('e2', 'box', 40, 80, { note: 'n' }), element('e3', 'box', 215, 160, { note: 'n' }), element('e4', 'box', 40, 240, { note: 'n' }), element('e5', 'box', 40, 0, { note: 'n' })]));
    const { page, problems } = await open();
    const marks = await page.locator('.tk-wireframes__mark circle').evaluateAll((circles) => circles.map((circle) => [circle.nextElementSibling!.textContent, Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))]));
    assert.deepEqual(marks.sort((a, b) => Number(a[0]) - Number(b[0])), [['1', 40, 0], ['2', 200, 10], ['3', 200, 80], ['4', 365, 160], ['5', 200, 240]]);
    assert.deepEqual(problems, []);
  });

  test('each tool has its icon', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const wrong = await page.evaluate(async (icons) => {
      const url = '/lib/ui.js';
      const { icon } = (await import(url)) as { icon: (name: string) => string };
      return Object.entries(icons).filter(([tool, name]) => {
        const expected = document.createElement('div');
        expected.innerHTML = icon(name);
        return document.querySelector(`button[data-tool="${tool}"] svg`)!.outerHTML !== expected.firstElementChild!.outerHTML;
      });
    }, { select: 'cursor', pen: 'edit', box: 'frame', heading: 'page', text: 'spec', button: 'plus', input: 'search', image: 'eye', list: 'layers', icon: 'dot', line: 'minus', note: 'comment' });
    assert.deepEqual(wrong, []);
    assert.equal(await page.locator('button[data-tool]').count(), 12);
    assert.deepEqual(problems, []);
  });

  test('a page, a note, a text and a note of an element, typed then left, are cleaned', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    const folders = '/__folders?area=wireframes&space=';
    for (const field of ['[data-wf="page"]', '[data-wf="note"]']) await leftAfterTyping(page, `${inspector} ${field}`, folders, requests);
    await select(page);
    for (const field of ['[data-field="text"]', '[data-field="note"]']) await leftAfterTyping(page, `${inspector} ${field}`, folders, requests);
    assert.deepEqual(problems, []);
  });

  test('Ctrl D needs a selection', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+d');
    assert.equal((await ids(page)).length, 2);
    assert.equal(await selection(page), null);
    assert.deepEqual(problems, []);
  });
});
