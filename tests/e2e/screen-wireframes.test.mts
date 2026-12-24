// The wireframes screen as it behaves today (DT-19b, P0): what it shares with the architecture screen (helpers/canvas.mts),
// then its tools, its pen and its inspector. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { canvasTests, canvasTools, outline, readDrawing, type Canvas, type Box } from './helpers/canvas.mts';
import { changeDesign, openScreen, pauseClock, prepareDesign, seedStorage, sent, storageOf, useScreens, writes, type ScreenWorld } from './helpers/screens.mts';

const fileOf = (id: string) => `ui/wireframes/${id}.json`;
let world: ScreenWorld;
const canvas: Canvas = {
  screen: 'wireframes', css: 'tk-wireframes', api: '/__wireframes', param: 'id', key: 'wireframe',
  id: 'mobile/sign-in', title: 'Sign in', other: 'home', otherTitle: 'Home (example)',
  size: [375, 812], item: 'e2', box: [16, 200, 200, 40], attr: 'data-id', group: '__element', newIds: ['e3', 'e4'],
  toolKey: 'b', pickBox: (page) => page.keyboard.press('b'), free: [40, 400], textField: '[data-field="text"]', titleField: '[data-wf="title"]', deleteButton: '[data-delete-element]',
  fitLimit: '150%', duplicateOffset: 16, smallest: 8, usual: [240, 160],
  words: { saved: 'Saved in wireframes/mobile/sign-in.json, wireframes/mobile/sign-in.svg', deleted: 'Wireframe deleted', deleteHeading: 'Delete this wireframe?', leaveBody: 'The changes to this wireframe are not saved.', folder: 'mobile', none: 'No wireframe yet.' },
  firstReads: ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces', '/__wireframes', '/__folders?area=wireframes&space=', '/__wireframes?id=mobile%2Fsign-in', '/__folders?area=wireframes&space='],
  blank: (id, title) => ({ id, title, page: null, width: 1440, height: 900, note: '', elements: [] }),
  file: fileOf,
  tiny: (id) => ({ id, title: 'Small', page: null, width: 240, height: 240, note: '', elements: [], updated: '2026-12-12' }),
};

// The markup as it is drawn (outline(), helpers/canvas.mts), read once: a tag, a class, a label or a text that goes
// with the refactor shows here.
const MARKUP = {
  side: `aside.tk-tool-shell__sidebar.tk-wireframes__side data-tt-attr="aria-label:wireframes.list" aria-label="Wireframes"
  div.tk-folders__head
    p.tk-eyebrow "Wireframes"
    span.tk-folders__head-tools
      button.tk-folder__tool type="button" title="New folder" aria-label="New folder" data-folder-create="" data-folder-area="wireframes"
        svg.tk-icon.tk-icon--sm aria-hidden="true"
      button.tk-folder__tool type="button" title="New wireframe" aria-label="New wireframe" data-folder-new-item=""
        svg.tk-icon.tk-icon--sm aria-hidden="true"
  div.tk-folders data-drop="" data-folder-area="wireframes"
    details.tk-folder data-folder="mobile" open=""
      summary.tk-folder__head data-drop="mobile" draggable="true" data-folder-drag="mobile"
        svg.tk-icon.tk-icon--sm aria-hidden="true"
        svg.tk-icon.tk-icon--sm aria-hidden="true"
        span.tk-folder__name "mobile"
        span.tk-folder__count "1"
        span.tk-folder__tools
          button.tk-folder__tool type="button" title="New wireframe" aria-label="New wireframe" data-folder-new-item="mobile"
            svg.tk-icon.tk-icon--sm aria-hidden="true"
          button.tk-folder__tool type="button" title="New folder inside" aria-label="New folder inside" data-folder-create="mobile"
            svg.tk-icon.tk-icon--sm aria-hidden="true"
          button.tk-folder__tool type="button" title="Rename or move the folder" aria-label="Rename or move the folder" data-folder-rename="mobile"
            svg.tk-icon.tk-icon--sm aria-hidden="true"
          button.tk-folder__tool type="button" title="Delete the folder" aria-label="Delete the folder" data-folder-delete="mobile"
            svg.tk-icon.tk-icon--sm aria-hidden="true"
      div.tk-folder__body
        ul.tk-wireframes__list.tk-folder__list
          li draggable="true" data-folder-item="mobile/sign-in"
            a.tk-wireframes__item href="?id=mobile/sign-in" data-open="mobile/sign-in" aria-current="true"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
              span.tk-wireframes__item-name "Sign in"
    ul.tk-wireframes__list
      li draggable="true" data-folder-item="home"
        a.tk-wireframes__item href="?id=home" data-open="home"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          span.tk-wireframes__item-name "Home (example)"
          span.tk-wireframes__count title="4 notes" "4"
  button.tk-button.tk-button--ghost.tk-button--sm type="button" data-new=""
    svg.tk-icon.tk-icon--md aria-hidden="true"
    span.tk-button__label "New wireframe"`,
  bar: `div.tk-wireframes__bar
  div.tk-wireframes__tools role="toolbar" aria-label="Tools"
    button.tk-wireframes__tool type="button" data-tool="select" aria-pressed="true" title="Select (V)" aria-label="Select"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Select"
    button.tk-wireframes__tool type="button" data-tool="pen" aria-pressed="false" title="Pen (P)" aria-label="Pen"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Pen"
    label.tk-wireframes__recognise title="A rectangle becomes a box, a straight stroke a line, a round one an icon; anything else stays a freehand drawing."
      input type="checkbox" data-recognise="" checked="" value="on"
      span "Recognise shapes"
    button.tk-wireframes__tool type="button" data-tool="box" aria-pressed="false" title="Box (B)" aria-label="Box"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Box"
    button.tk-wireframes__tool type="button" data-tool="heading" aria-pressed="false" title="Heading (H)" aria-label="Heading"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Heading"
    button.tk-wireframes__tool type="button" data-tool="text" aria-pressed="false" title="Text (T)" aria-label="Text"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Text"
    button.tk-wireframes__tool type="button" data-tool="button" aria-pressed="false" title="Button (U)" aria-label="Button"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Button"
    button.tk-wireframes__tool type="button" data-tool="input" aria-pressed="false" title="Field (I)" aria-label="Field"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Field"
    button.tk-wireframes__tool type="button" data-tool="image" aria-pressed="false" title="Image (G)" aria-label="Image"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Image"
    button.tk-wireframes__tool type="button" data-tool="list" aria-pressed="false" title="List (L)" aria-label="List"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "List"
    button.tk-wireframes__tool type="button" data-tool="icon" aria-pressed="false" title="Icon (O)" aria-label="Icon"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Icon"
    button.tk-wireframes__tool type="button" data-tool="line" aria-pressed="false" title="Line (R)" aria-label="Line"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Line"
    button.tk-wireframes__tool type="button" data-tool="note" aria-pressed="false" title="Note (N)" aria-label="Note"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-wireframes__tool-label "Note"
  div.tk-wireframes__actions
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Undo (Ctrl Z)" title="Undo (Ctrl Z)" data-undo="" disabled=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Redo (Ctrl Y)" title="Redo (Ctrl Y)" data-redo="" disabled=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Zoom out" title="Zoom out" data-zoom="-1"
      svg.tk-icon.tk-icon--md aria-hidden="true"
    output.tk-mono.tk-text-secondary.tk-wireframes__zoom "N%"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Zoom in" title="Zoom in" data-zoom="1"
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-button.tk-button--quiet.tk-button--sm type="button" data-zoom="0"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "Fit"
    button.tk-button.tk-button--primary.tk-button--sm type="button" data-save="" disabled=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "Save"
      kbd.tk-button__shortcut "Ctrl S"`,
  canvas: `div.tk-wireframes__canvas
  div.tk-wireframes__stage
    svg.tk-wireframes__board data-tool="select" role="img" aria-label="Sign in"
      defs
      rect
      rect data-board=""
      g.tk-wireframes__element data-id="e1"
      g.tk-wireframes__element data-id="e2"
      rect.tk-wireframes__draft hidden=""
      polyline.tk-wireframes__ink hidden=""`,
  inspector: `div.tk-tool-shell__inspector.tk-wireframes__inspector
  section.tk-panel aria-label="Wireframe"
    header.tk-panel__header
      div.tk-panel__titles
        p.tk-eyebrow "Wireframe"
        h2.tk-panel__heading "Sign in"
    div.tk-panel__body.tk-wireframes__form
      label.tk-field
        span.tk-field__label "Title"
        input.tk-input.tk-input--sm data-wf="title" value="Sign in"
      label.tk-field
        span.tk-field__label "Design page"
        input.tk-input.tk-input--sm.tk-mono data-wf="page" list="tk-wf-pages" placeholder="A page id (existing or to create)" value=""
        datalist id="tk-wf-pages"
          option "Home"
          option "Settings"
          option "Orders"
          option "Welcome"
        span.tk-text-muted.tk-wireframes__hint "The page of the design this wireframe is for."
      label.tk-field
        span.tk-field__label "Size"
        select.tk-input.tk-input--sm data-wf="preset" value="phone"
          option "Phone · 375 × 812"
          option "Tablet · 768 × 1024"
          option "Desktop · 1440 × 900"
          option "Custom"
      div.tk-wireframes__grid
        label.tk-field.tk-wireframes__number
          span.tk-field__label "Width"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-wf="width" value="375"
        label.tk-field.tk-wireframes__number
          span.tk-field__label "Height"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-wf="height" value="812"
      label.tk-field
        span.tk-field__label "Note about the whole screen"
        textarea.tk-input.tk-wireframes__textarea rows="4" data-wf="note" placeholder="What the screen is for, what matters, what to keep from today…" value=""
      div.tk-wireframes__use
        p.tk-eyebrow "Give it to an agent"
        p.tk-text-secondary "Ask your agent to design the page from this wireframe; it reads it with:"
        code.tk-mono.tk-wireframes__command "npm run wireframes -- mobile/sign-in"
        a.tk-wireframes__image href="/wireframes/mobile/sign-in.svg" target="_blank" rel="noopener"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          span "Open the image"
      label.tk-field
        span.tk-field__label "Folder and name"
        input.tk-input.tk-input--sm.tk-mono data-place="" value="mobile/sign-in"
        span.tk-text-muted.tk-wireframes__hint "Change it to move or rename the file (folders are created)."
      div.tk-wireframes__row
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-move=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Move or rename"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-delete=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Delete this wireframe"`,
  selectedCanvas: `div.tk-wireframes__canvas
  div.tk-wireframes__stage
    svg.tk-wireframes__board data-tool="select" role="img" aria-label="Sign in"
      defs
      rect
      rect data-board=""
      g.tk-wireframes__element data-id="e1"
      g.tk-wireframes__element data-id="e2"
      rect.tk-wireframes__selection
      rect.tk-wireframes__handle data-handle="nw"
      rect.tk-wireframes__handle data-handle="ne"
      rect.tk-wireframes__handle data-handle="sw"
      rect.tk-wireframes__handle data-handle="se"
      rect.tk-wireframes__draft hidden=""
      polyline.tk-wireframes__ink hidden=""`,
  selectedInspector: `div.tk-tool-shell__inspector.tk-wireframes__inspector
  section.tk-panel aria-label="Element"
    header.tk-panel__header
      div.tk-panel__titles
        p.tk-eyebrow "Element"
        h2.tk-panel__heading "Button"
          span.tk-mono.tk-text-muted "e2"
    div.tk-panel__body.tk-wireframes__form
      label.tk-field
        span.tk-field__label "Type"
        select.tk-input.tk-input--sm data-field="type" value="button"
          option "Box"
          option "Heading"
          option "Text"
          option "Button"
          option "Field"
          option "Image"
          option "List"
          option "Icon"
          option "Line"
          option "Note"
      label.tk-field
        span.tk-field__label "Text it shows"
        textarea.tk-input.tk-wireframes__textarea rows="2" data-field="text" value="Continue"
      label.tk-field
        span.tk-field__label "Note for the agent"
        textarea.tk-input.tk-wireframes__textarea rows="3" data-field="note" placeholder="What it is, what it does, where it goes…" value=""
      div.tk-wireframes__grid
        label.tk-field.tk-wireframes__number
          span.tk-field__label "X"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="x" value="16"
        label.tk-field.tk-wireframes__number
          span.tk-field__label "Y"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="y" value="200"
        label.tk-field.tk-wireframes__number
          span.tk-field__label "Width"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="w" value="200"
        label.tk-field.tk-wireframes__number
          span.tk-field__label "Height"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="h" value="40"
      div.tk-wireframes__row
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-order="front"
          span.tk-button__label "Bring to front"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-order="back"
          span.tk-button__label "Send to back"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-duplicate=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Duplicate"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-delete-element=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Delete"`,
  empty: `div.tk-wireframes__canvas
  div.tk-empty-state.tk-wireframes__empty
    span.tk-empty-state__icon
      svg.tk-icon.tk-icon--lg aria-hidden="true"
    h2 "Sketch the screen you want"
    p.tk-text-secondary "Draw it with simple blocks, say what each part is in a note, and ask an agent to design it from your wireframe."
    button.tk-button.tk-button--primary.tk-button--md type="button" data-new=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "New wireframe"`,
};

describe('the wireframes screen', () => {
  world = useScreens(prepareDesign);
  canvasTests(world, canvas);
  const { open, board, ids, placeOf, selection, at, drag, select, press, unsaved, settled, create } = canvasTools(world, canvas);

  async function save(page: Page) {
    await pauseClock(page);
    await press(page, 'Control+s');
    await page.locator('.tk-toast', { hasText: 'Saved' }).waitFor();
  }
  const typeOf = (page: Page) => page.locator('[data-field="type"]').inputValue();
  const pressedTool = (page: Page) => page.locator('[data-tool][aria-pressed="true"]').getAttribute('data-tool');
  async function stroke(page: Page, points: [number, number][]) {
    await page.mouse.move(...(await at(page, ...points[0]!)));
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(...(await at(page, ...point)));
    await page.mouse.up();
  }
  const between = (from: [number, number], to: [number, number], steps = 8): [number, number][] => Array.from({ length: steps + 1 }, (_, n) => [from[0] + ((to[0] - from[0]) * n) / steps, from[1] + ((to[1] - from[1]) * n) / steps]);
  const rectangle = [...between([60, 400], [220, 400]), ...between([220, 400], [220, 500]), ...between([220, 500], [60, 500]), ...between([60, 500], [60, 402])];
  const straight = between([60, 400], [260, 402]);
  const round: [number, number][] = Array.from({ length: 33 }, (_, n) => [160 + 60 * Math.cos((n * Math.PI) / 16), 460 + 60 * Math.sin((n * Math.PI) / 16)]);

  test('the markup of the four parts, nothing selected then an element selected', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await outline(page, '.tk-wireframes__side'), MARKUP.side);
    assert.equal(await outline(page, '.tk-wireframes__bar'), MARKUP.bar);
    assert.equal(await outline(page, '.tk-wireframes__canvas'), MARKUP.canvas);
    assert.equal(await outline(page, '.tk-wireframes__inspector'), MARKUP.inspector);
    await select(page);
    assert.equal(await outline(page, '.tk-wireframes__canvas'), MARKUP.selectedCanvas);
    assert.equal(await outline(page, '.tk-wireframes__inspector'), MARKUP.selectedInspector);
    assert.deepEqual(problems, []);
  });

  test('the markup of an empty board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, `/${canvas.screen}/?${canvas.param}=nothing`);
    await page.locator('.tk-wireframes__empty').waitFor();
    assert.equal(await outline(page, '.tk-wireframes__canvas'), MARKUP.empty);
    assert.equal(await outline(page, '.tk-wireframes__bar'), 'div.tk-wireframes__bar');
    assert.deepEqual(problems, ['status: 404 GET /__wireframes?id=nothing']);
  });

  test('each tool has its key and draws its type at its usual size', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const usual: [string, string, number, number][] = [['b', 'box', 240, 160], ['h', 'heading', 240, 40], ['t', 'text', 280, 64], ['u', 'button', 120, 40], ['i', 'input', 240, 40], ['g', 'image', 240, 160], ['l', 'list', 280, 160], ['o', 'icon', 32, 32], ['r', 'line', 240, 8], ['n', 'note', 200, 96]];
    for (const [key, type, w, h] of usual) {
      // after a drawing the focus is in a field: the board is clicked out of it first
      await page.locator('h2').first().click();
      await press(page, key);
      assert.equal(await pressedTool(page), type);
      assert.equal(await board(page).getAttribute('data-tool'), type);
      await page.mouse.click(...(await at(page, 40, 400)));
      assert.equal(await typeOf(page), type);
      assert.deepEqual((await placeOf(page, 'e3')).slice(2), [w, h]);
      await page.locator('[data-undo]').click();
    }
    for (const [key, tool] of [['p', 'pen'], ['v', 'select']] as const) {
      await press(page, key);
      assert.equal(await pressedTool(page), tool);
    }
    await press(page, 'b');
    await press(page, 'Escape');
    assert.equal(await pressedTool(page), 'select');
    assert.deepEqual(problems, []);
  });

  test('the pen recognises a rectangle, a straight stroke and a round one, and stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await page.locator('[data-recognise]').isChecked(), true);
    for (const [points, type] of [[rectangle, 'box'], [straight, 'line'], [round, 'icon']] as const) {
      await page.locator('button[data-tool="pen"]').click();
      await stroke(page, points);
      assert.equal(await typeOf(page), type);
      assert.equal(await pressedTool(page), 'pen');
      await page.locator('[data-undo]').click();
    }
    // a dot draws nothing
    await stroke(page, [[60, 400], [62, 401]]);
    assert.deepEqual(await ids(page), ['e1', 'e2']);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('without recognition the stroke stays a sketch, and the choice is kept', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-recognise]').uncheck();
    assert.deepEqual(await storageOf(page), { 'design.folders-closed.wireframes': '[]', 'design.wireframe-recognise': 'off' });
    await page.locator('button[data-tool="pen"]').click();
    await stroke(page, rectangle);
    assert.equal(await typeOf(page), 'sketch');
    assert.equal(await page.locator('[data-field="text"]').count(), 0);
    // the box of the points as the browser gives the pointer: a rounded pixel at the zoom of the window, hence the margins
    const [x, y, w, h] = await placeOf(page, 'e3');
    assert.ok(Math.abs(x - 57) <= 1 && Math.abs(y - 397) <= 1 && Math.abs(w - 164) <= 2 && Math.abs(h - 104) <= 2, `${x} ${y} ${w} ${h}`);
    await page.locator('[data-field="type"]').selectOption('button');
    assert.equal(await typeOf(page), 'button');
    await page.locator('[data-recognise]').check();
    assert.deepEqual(await storageOf(page), { 'design.folders-closed.wireframes': '[]', 'design.wireframe-recognise': 'on' });
    assert.deepEqual(problems, []);
  });

  test('a kept refusal of recognition is read', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.wireframe-recognise': 'off' });
    const { page, problems } = await open();
    assert.equal(await page.locator('[data-recognise]').isChecked(), false);
    assert.deepEqual(problems, []);
  });

  test('without ?id the first of the list opens; an unknown id gives an empty board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const first = await openScreen(world, '/wireframes/');
    await board(first.page).waitFor();
    assert.equal(new URL(first.page.url()).search, '?id=home');
    assert.deepEqual(first.problems, []);
    const unknown = await openScreen(world, '/wireframes/?id=nothing');
    await unknown.page.locator('.tk-wireframes__empty').waitFor();
    assert.equal(new URL(unknown.page.url()).search, '');
    assert.equal(await unknown.page.title(), 'Wireframes');
    assert.deepEqual(unknown.problems, ['status: 404 GET /__wireframes?id=nothing']);
  });

  test('the inspector: the type, the place in numbers, the text shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    const number = async (name: string, value: string) => {
      await page.locator(`[data-field="${name}"]`).fill(value);
      await page.locator(`[data-field="${name}"]`).press('Tab');
    };
    for (const [name, value] of [['x', '41'], ['y', '9999'], ['w', '2'], ['h', '100']] as const) await number(name, value);
    // not snapped to the grid, and kept inside the board (y stops at the height the element had when it was set)
    assert.deepEqual(await placeOf(page), [41, 712, 4, 100] satisfies Box);
    await page.locator('[data-field="text"]').fill('Go');
    assert.equal(await page.locator('[data-id="e2"] text').textContent(), 'Go');
    await page.locator('[data-field="text"]').blur();
    await page.locator('[data-field="note"]').fill('To the home page');
    await page.locator('[data-field="note"]').blur();
    assert.equal(await page.locator('.tk-wireframes__mark').textContent(), '1');
    await page.locator('[data-field="type"]').selectOption('input');
    assert.equal(await typeOf(page), 'input');
    assert.equal(await page.locator('.tk-panel__heading').textContent(), 'Field e2');
    await save(page);
    assert.deepEqual((readDrawing(world, canvas).elements as { id: string }[]).find((element) => element.id === 'e2'), { id: 'e2', type: 'input', x: 41, y: 712, w: 4, h: 100, text: 'Go', note: 'To the home page' });
    assert.deepEqual(problems, []);
  });

  test('today: a double click on an element does not put the focus in its text field (DT-144)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    // the first press draws the board again, so the browser gives no double click
    await page.mouse.dblclick(...(await at(page, 100, 220)));
    assert.deepEqual(await selection(page), canvas.box);
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
    assert.deepEqual(problems, []);
  });

  test('the settings: the size presets, the page, the note, the command for an agent', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    assert.equal(await page.locator('[data-wf="preset"]').inputValue(), 'phone');
    await page.locator('[data-wf="preset"]').selectOption('tablet');
    assert.equal(await board(page).getAttribute('viewBox'), '0 0 768 1024');
    await page.locator('[data-wf="width"]').fill('100');
    await page.locator('[data-wf="width"]').press('Tab');
    assert.equal(await board(page).getAttribute('viewBox'), '0 0 240 1024');
    assert.equal(await page.locator('[data-wf="preset"]').inputValue(), 'custom');
    await page.locator('[data-wf="page"]').fill('Not An Id');
    await page.locator('[data-wf="page"]').blur();
    // a text typed is not drawn again in its field, though the page is dropped
    assert.equal(await page.locator('[data-wf="page"]').inputValue(), 'Not An Id');
    assert.equal(await page.locator('.tk-wireframes__command').textContent(), 'npm run wireframes -- mobile/sign-in');
    assert.equal(await page.locator('.tk-wireframes__image').getAttribute('href'), '/wireframes/mobile/sign-in.svg');
    // the first undo takes back the typing of the page, the second the width
    await press(page, 'Control+z');
    assert.equal(await page.locator('[data-wf="page"]').inputValue(), '');
    assert.equal(await board(page).getAttribute('viewBox'), '0 0 240 1024');
    await press(page, 'Control+z');
    assert.equal(await board(page).getAttribute('viewBox'), '0 0 768 1024');
    await page.locator('[data-wf="page"]').fill('home');
    await page.locator('[data-wf="page"]').blur();
    await page.locator('[data-wf="note"]').fill('One column');
    await page.locator('[data-wf="note"]').blur();
    await settled(page, requests);
    requests.length = 0;
    await save(page);
    const [write] = writes(await settled(page, requests));
    const { wireframe } = write!.body as { wireframe: { page: string; note: string; width: number; height: number } };
    assert.deepEqual([wireframe.page, wireframe.note, wireframe.width, wireframe.height], ['home', 'One column', 768, 1024]);
    assert.deepEqual(problems, []);
  });

  test('today: a tool key during a drawing changes what the release draws, and breaks it (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    // a click: Select has no usual size; a drag: it is no type of element
    const known = 'box, heading, text, button, input, image, list, icon, line, note, sketch';
    for (const [to, expected] of [[[40, 400], 'pageerror: (intermediate value)(intermediate value)(intermediate value) is not iterable'], [[200, 480], `pageerror: Unknown element type: select (one of ${known})`]] as const) {
      await press(page, 'b');
      await page.mouse.move(...(await at(page, 40, 400)));
      await page.mouse.down();
      await page.mouse.move(...(await at(page, ...(to as unknown as [number, number]))));
      await press(page, 'v');
      const failed = page.waitForEvent('pageerror');
      await page.mouse.up();
      await failed;
      assert.equal(problems.at(-1), expected);
    }
    assert.equal(problems.length, 2);
    assert.deepEqual(await ids(page), ['e1', 'e2']);
  });

  test('a new wireframe named after a page is for that page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await create(page, 'Settings', '');
    await page.locator('[data-open="settings"][aria-current="true"]').waitFor();
    assert.deepEqual(((await settled(page, requests))[0]!.body as { wireframe: { page: string } }).wireframe.page, 'settings');
    assert.equal(await selection(page), null);
    requests.length = 0;
    // Select draws nothing on an empty board
    await drag(page, [40, 40], [80, 80]);
    assert.deepEqual(await ids(page), []);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(await settled(page, requests), []);
    assert.deepEqual(problems, []);
  });

  test('on a mobile design a new wireframe has the size of a phone', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open(canvas.id, (p) => changeDesign(p, (design) => (design.platform = 'mobile')));
    await create(page, 'Fresh', '');
    await page.locator('[data-open="fresh"][aria-current="true"]').waitFor();
    assert.deepEqual(writes(await settled(page, requests)), [sent('PUT', canvas.api, { wireframe: { id: 'fresh', title: 'Fresh', page: null, width: 375, height: 812, note: '', elements: [] } })]);
    assert.deepEqual(problems, []);
  });
});
