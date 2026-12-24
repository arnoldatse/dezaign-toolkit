// The architecture screen as it behaves today (DT-19b, P0): what it shares with the wireframes screen (helpers/canvas.mts),
// then its shapes, its links, its zones and the switch between a diagram and a document (the documents panel itself has its
// own file). The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { canvasTests, canvasTools, outline, readDrawing, type Canvas } from './helpers/canvas.mts';
import { get, openScreen, pauseClock, prepareDesign, refuse, toastMessages, unreadable, useScreens, writes, type ScreenWorld } from './helpers/screens.mts';

const fileOf = (id: string) => `architecture/diagrams/${id}.json`;
let world: ScreenWorld;
const canvas: Canvas = {
  screen: 'architecture', css: 'tk-arch', api: '/__diagrams', param: 'diagram', key: 'diagram',
  id: 'backend/services', title: 'Services', other: 'overview', otherTitle: 'System overview (example)',
  size: [800, 600], item: 'n2', box: [80, 120, 160, 80], attr: 'data-node', group: '__node', newIds: ['n4', 'n5'],
  toolKey: 'k', pickBox: (page) => page.locator('button[data-tool="shape:rect"]').click(), free: [560, 400], textField: '[data-field="label"]', titleField: '[data-dg="title"]', deleteButton: '[data-delete-selected]',
  fitLimit: '125%', duplicateOffset: 24, smallest: 16, usual: [160, 80],
  words: { saved: 'Saved in architecture/diagrams/backend/services.json, .svg', deleted: 'Diagram deleted', deleteHeading: 'Delete this diagram?', leaveBody: 'The changes to this diagram are not saved.', folder: 'backend', none: 'No diagram yet.' },
  firstReads: ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces', '/__shapes', '/__diagrams', '/__folders?area=diagrams&space=', '/__documents?root=architecture%2Fdocs', '/__folders?area=architecture-docs&space=', '/__diagrams?id=backend%2Fservices', '/__folders?area=diagrams&space='],
  blank: (id, title) => ({ id, title, width: 1280, height: 800, note: '', nodes: [], links: [] }),
  file: fileOf,
  tiny: (id) => ({ id, title: 'Small', width: 320, height: 240, note: '', nodes: [], links: [], updated: '2026-12-12' }),
};

const DOC = 'architecture/docs/decisions/api.md';
type Saved = { nodes: { id: string; color: string }[]; links: { id: string; from: string; to: string; style: string; arrow: string; label: string }[] };

// The markup as it is drawn (outline(), helpers/canvas.mts), read once: a tag, a class, a label or a text that goes
// with the refactor shows here.
const MARKUP = {
  side: `aside.tk-tool-shell__sidebar.tk-arch__side data-tt-attr="aria-label:arch.list" aria-label="Diagrams and architecture documents"
  div.tk-arch__diagrams
    div.tk-folders__head
      p.tk-eyebrow "Diagrams"
      span.tk-folders__head-tools
        button.tk-folder__tool type="button" title="New folder" aria-label="New folder" data-folder-create="" data-folder-area="diagrams"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
        button.tk-folder__tool type="button" title="New diagram" aria-label="New diagram" data-folder-new-item=""
          svg.tk-icon.tk-icon--sm aria-hidden="true"
    div.tk-folders data-drop="" data-folder-area="diagrams"
      details.tk-folder data-folder="backend" open=""
        summary.tk-folder__head data-drop="backend" draggable="true" data-folder-drag="backend"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          span.tk-folder__name "backend"
          span.tk-folder__count "1"
          span.tk-folder__tools
            button.tk-folder__tool type="button" title="New diagram" aria-label="New diagram" data-folder-new-item="backend"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
            button.tk-folder__tool type="button" title="New folder inside" aria-label="New folder inside" data-folder-create="backend"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
            button.tk-folder__tool type="button" title="Rename or move the folder" aria-label="Rename or move the folder" data-folder-rename="backend"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
            button.tk-folder__tool type="button" title="Delete the folder" aria-label="Delete the folder" data-folder-delete="backend"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
        div.tk-folder__body
          ul.tk-arch__list.tk-folder__list
            li draggable="true" data-folder-item="backend/services"
              a.tk-arch__item href="?diagram=backend/services" data-open="backend/services" aria-current="true"
                svg.tk-icon.tk-icon--sm aria-hidden="true"
                span.tk-arch__item-name "Services"
      ul.tk-arch__list
        li draggable="true" data-folder-item="overview"
          a.tk-arch__item href="?diagram=overview" data-open="overview"
            svg.tk-icon.tk-icon--sm aria-hidden="true"
            span.tk-arch__item-name "System overview (example)"
            span.tk-arch__count title="3 notes" "3"
    button.tk-button.tk-button--ghost.tk-button--sm type="button" data-new=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "New diagram"
  div.tk-arch__documents
    div.tk-folders__head
      p.tk-eyebrow "Architecture documents"
      span.tk-folders__head-tools
        button.tk-folder__tool type="button" title="New folder" aria-label="New folder" data-folder-create="" data-folder-area="architecture-docs"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
        button.tk-folder__tool type="button" title="New document" aria-label="New document" data-folder-new-item=""
          svg.tk-icon.tk-icon--sm aria-hidden="true"
    div.tk-folders data-drop="" data-folder-area="architecture-docs"
      details.tk-folder data-folder="decisions" open=""
        summary.tk-folder__head data-drop="decisions" draggable="true" data-folder-drag="decisions"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          span.tk-folder__name "decisions"
          span.tk-folder__count "1"
          span.tk-folder__tools
            button.tk-folder__tool type="button" title="New document" aria-label="New document" data-folder-new-item="decisions"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
            button.tk-folder__tool type="button" title="New folder inside" aria-label="New folder inside" data-folder-create="decisions"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
            button.tk-folder__tool type="button" title="Rename or move the folder" aria-label="Rename or move the folder" data-folder-rename="decisions"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
            button.tk-folder__tool type="button" title="Delete the folder" aria-label="Delete the folder" data-folder-delete="decisions"
              svg.tk-icon.tk-icon--sm aria-hidden="true"
        div.tk-folder__body
          ul.tk-docs__list.tk-folder__list
            li draggable="true" data-folder-item="architecture/docs/decisions/api.md"
              a.tk-docs__item href="?doc=architecture%2Fdocs%2Fdecisions%2Fapi.md" data-doc="architecture/docs/decisions/api.md"
                svg.tk-icon.tk-icon--sm aria-hidden="true"
                span.tk-docs__item-name "One API"
      ul.tk-docs__list
        li draggable="true" data-folder-item="architecture/docs/overview.md"
          a.tk-docs__item href="?doc=architecture%2Fdocs%2Foverview.md" data-doc="architecture/docs/overview.md"
            svg.tk-icon.tk-icon--sm aria-hidden="true"
            span.tk-docs__item-name "Architecture overview (example)"
    button.tk-button.tk-button--ghost.tk-button--sm type="button" data-doc-new=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "New document"`,
  bar: `div.tk-arch__bar
  div.tk-arch__tools role="toolbar" aria-label="Tools"
    button.tk-arch__tool type="button" data-tool="select" aria-pressed="true" title="Select (V)" aria-label="Select"
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-arch__tool type="button" data-tool="link" aria-pressed="false" title="Link two elements (K)" aria-label="Link two elements"
      svg.tk-icon.tk-icon--md aria-hidden="true"
    span.tk-divider
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:browser" aria-pressed="false" title="Web app (browser)" aria-label="Web app (browser)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:circle" aria-pressed="false" title="Circle" aria-label="Circle"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:cloud" aria-pressed="false" title="Cloud" aria-label="Cloud"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:database" aria-pressed="false" title="Database (disk, storage)" aria-label="Database (disk, storage)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:diamond" aria-pressed="false" title="Decision" aria-label="Decision"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:document" aria-pressed="false" title="Document (file)" aria-label="Document (file)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:mobile" aria-pressed="false" title="Mobile app (phone)" aria-label="Mobile app (phone)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:note" aria-pressed="false" title="Note" aria-label="Note"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:queue" aria-pressed="false" title="Queue (messages, events)" aria-label="Queue (messages, events)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:rect" aria-pressed="false" title="Box" aria-label="Box"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:rounded" aria-pressed="false" title="Service (rounded box)" aria-label="Service (rounded box)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:server" aria-pressed="false" title="Server" aria-label="Server"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:text" aria-pressed="false" title="Text (a label alone)" aria-label="Text (a label alone)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:user" aria-pressed="false" title="User (actor)" aria-label="User (actor)"
      svg.tk-arch__shape-icon aria-hidden="true"
    button.tk-arch__tool.tk-arch__tool--shape type="button" data-tool="shape:zone" aria-pressed="false" title="Zone (a network, a cluster, a bounded context)" aria-label="Zone (a network, a cluster, a bounded context)"
      svg.tk-arch__shape-icon aria-hidden="true"
  div.tk-arch__actions
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Undo (Ctrl Z)" title="Undo (Ctrl Z)" data-undo="" disabled=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Redo (Ctrl Y)" title="Redo (Ctrl Y)" data-redo="" disabled=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Zoom out" title="Zoom out" data-zoom="-1"
      svg.tk-icon.tk-icon--md aria-hidden="true"
    output.tk-mono.tk-text-secondary.tk-arch__zoom "N%"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon type="button" aria-label="Zoom in" title="Zoom in" data-zoom="1"
      svg.tk-icon.tk-icon--md aria-hidden="true"
    button.tk-button.tk-button--quiet.tk-button--sm type="button" data-zoom="0"
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "Fit"
    button.tk-button.tk-button--primary.tk-button--sm type="button" data-save="" disabled=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "Save"
      kbd.tk-button__shortcut "Ctrl S"`,
  canvas: `div.tk-arch__canvas
  div.tk-arch__stage
    svg.tk-arch__board data-tool="select" role="img" aria-label="Services"
      style
      defs
      defs
      rect
      rect
      g.tk-arch__node data-node="n1"
      g.tk-arch__link data-link="l1"
      g.tk-arch__node data-node="n2"
      g.tk-arch__node data-node="n3"
      rect.tk-arch__draft hidden=""
      line.tk-arch__ink hidden=""`,
  inspector: `div.tk-tool-shell__inspector.tk-arch__inspector
  section.tk-panel aria-label="Diagram"
    header.tk-panel__header
      div.tk-panel__titles
        p.tk-eyebrow "Diagram"
        h2.tk-panel__heading "Services"
    div.tk-panel__body.tk-arch__form
      label.tk-field
        span.tk-field__label "Title"
        input.tk-input.tk-input--sm data-dg="title" value="Services"
      div.tk-arch__grid
        label.tk-field.tk-arch__number
          span.tk-field__label "Width"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-dg="width" value="800"
        label.tk-field.tk-arch__number
          span.tk-field__label "Height"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-dg="height" value="600"
      label.tk-field
        span.tk-field__label "Note about the whole diagram"
        textarea.tk-input.tk-arch__textarea rows="4" data-dg="note" placeholder="What it shows, the main choices, what is left out…" value=""
      div.tk-arch__use
        p.tk-eyebrow "Give it to an agent"
        p.tk-text-secondary "An agent reads it with:"
        code.tk-mono.tk-arch__command "npm run diagrams -- backend/services"
        p.tk-text-secondary "To show it in a document, paste this line (in content/; adjust the path from a subfolder):"
        code.tk-mono.tk-arch__command data-embed="" "![Diagram: Services](architecture/diagrams/backend/services.svg \\"dezaign:diagram/backend/services\\")"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-copy-embed=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Copy"
        a.tk-arch__image href="/architecture/diagrams/backend/services.svg" target="_blank" rel="noopener"
          svg.tk-icon.tk-icon--sm aria-hidden="true"
          span "Open the image"
      label.tk-field
        span.tk-field__label "Folder and name"
        input.tk-input.tk-input--sm.tk-mono data-place="" value="backend/services"
        span.tk-text-muted.tk-arch__hint "Change it to move or rename the file (folders are created)."
      div.tk-arch__row
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-move=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Move or rename"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-delete=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Delete this diagram"`,
  selectedCanvas: `div.tk-arch__canvas
  div.tk-arch__stage
    svg.tk-arch__board data-tool="select" role="img" aria-label="Services"
      style
      defs
      defs
      rect
      rect
      g.tk-arch__node data-node="n1"
      g.tk-arch__link data-link="l1"
      g.tk-arch__node data-node="n2"
      g.tk-arch__node data-node="n3"
      rect.tk-arch__selection
      rect.tk-arch__handle data-handle="nw"
      rect.tk-arch__handle data-handle="ne"
      rect.tk-arch__handle data-handle="sw"
      rect.tk-arch__handle data-handle="se"
      rect.tk-arch__draft hidden=""
      line.tk-arch__ink hidden=""`,
  selectedInspector: `div.tk-tool-shell__inspector.tk-arch__inspector
  section.tk-panel aria-label="Element"
    header.tk-panel__header
      div.tk-panel__titles
        p.tk-eyebrow "Element"
        h2.tk-panel__heading "Service"
          span.tk-mono.tk-text-muted "n2"
    div.tk-panel__body.tk-arch__form
      label.tk-field
        span.tk-field__label "Shape"
        select.tk-input.tk-input--sm data-field="shape" value="rounded"
          option "Web app"
          option "Circle"
          option "Cloud"
          option "Database"
          option "Decision"
          option "Document"
          option "Mobile app"
          option "Note"
          option "Queue"
          option "Box"
          option "Service"
          option "Server"
          option "Text"
          option "User"
          option "Zone"
      label.tk-field
        span.tk-field__label "Label"
        textarea.tk-input.tk-arch__textarea rows="2" data-field="label" value="API"
      label.tk-field
        span.tk-field__label "Note for the reader"
        textarea.tk-input.tk-arch__textarea rows="3" data-field="note" placeholder="What it is, what it runs, why it is there…" value=""
      div.tk-field
        span.tk-field__label "Color"
        div.tk-arch__colors role="group" aria-label="Color"
          button.tk-arch__color type="button" data-color="default" aria-pressed="true" title="Default" aria-label="Default"
          button.tk-arch__color type="button" data-color="blue" aria-pressed="false" title="Blue" aria-label="Blue"
          button.tk-arch__color type="button" data-color="green" aria-pressed="false" title="Green" aria-label="Green"
          button.tk-arch__color type="button" data-color="orange" aria-pressed="false" title="Orange" aria-label="Orange"
          button.tk-arch__color type="button" data-color="red" aria-pressed="false" title="Red" aria-label="Red"
          button.tk-arch__color type="button" data-color="purple" aria-pressed="false" title="Purple" aria-label="Purple"
          button.tk-arch__color type="button" data-color="gray" aria-pressed="false" title="Gray" aria-label="Gray"
      div.tk-arch__grid
        label.tk-field.tk-arch__number
          span.tk-field__label "X"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="x" value="80"
        label.tk-field.tk-arch__number
          span.tk-field__label "Y"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="y" value="120"
        label.tk-field.tk-arch__number
          span.tk-field__label "Width"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="w" value="160"
        label.tk-field.tk-arch__number
          span.tk-field__label "Height"
          input.tk-input.tk-input--sm.tk-mono type="number" step="8" data-field="h" value="80"
      div.tk-arch__row
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-order="front"
          span.tk-button__label "Bring to front"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-order="back"
          span.tk-button__label "Send to back"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-duplicate=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Duplicate"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-delete-selected=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Delete"`,
  empty: `div.tk-arch__canvas
  div.tk-empty-state.tk-arch__empty
    span.tk-empty-state__icon
      svg.tk-icon.tk-icon--lg aria-hidden="true"
    h2 "Draw your architecture"
    p.tk-text-secondary "Place services, databases, clouds, users and zones, link them with arrows, and say what each one is in a note. Agents read it, documents show it."
    button.tk-button.tk-button--primary.tk-button--md type="button" data-new=""
      svg.tk-icon.tk-icon--md aria-hidden="true"
      span.tk-button__label "New diagram"`,
  linkInspector: `div.tk-tool-shell__inspector.tk-arch__inspector
  section.tk-panel aria-label="Link"
    header.tk-panel__header
      div.tk-panel__titles
        p.tk-eyebrow "Link"
        h2.tk-panel__heading "API → DB"
    div.tk-panel__body.tk-arch__form
      label.tk-field
        span.tk-field__label "Label"
        textarea.tk-input.tk-arch__textarea rows="1" data-field="label" placeholder="HTTPS, SQL, events…" value="SQL"
      label.tk-field
        span.tk-field__label "Note for the reader"
        textarea.tk-input.tk-arch__textarea rows="3" data-field="note" placeholder="What it is, what it runs, why it is there…" value=""
      label.tk-field
        span.tk-field__label "Line"
        select.tk-input.tk-input--sm data-field="style" value="solid"
          option "Solid"
          option "Dashed"
      label.tk-field
        span.tk-field__label "Arrow"
        select.tk-input.tk-input--sm data-field="arrow" value="end"
          option "At the end"
          option "Both ends"
          option "None"
      div.tk-arch__row
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-reverse=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Reverse"
        button.tk-button.tk-button--ghost.tk-button--sm type="button" data-delete-selected=""
          svg.tk-icon.tk-icon--md aria-hidden="true"
          span.tk-button__label "Delete the link"`,
};

describe('the architecture screen', () => {
  world = useScreens(prepareDesign);
  canvasTests(world, canvas);
  const { folders, one, open, board, ids, placeOf, selection, at, drag, select, press, unsaved, guarded, heading, answer, param, settled, create } = canvasTools(world, canvas);

  const links = (page: Page) => page.locator('.tk-arch__link').evaluateAll((all) => all.map((link) => link.getAttribute('data-link')!));
  const ends = (page: Page, id: string) => page.locator(`[data-link="${id}"] .tk-arch__link-hit`).evaluate((line) => ['x1', 'y1', 'x2', 'y2'].map((name) => Number(line.getAttribute(name))));
  const pressedTool = (page: Page) => page.locator('button[data-tool][aria-pressed="true"]').getAttribute('data-tool');
  const saved = () => readDrawing(world, canvas) as unknown as Saved;
  const save = async (page: Page) => {
    await pauseClock(page);
    await press(page, 'Control+s');
    await page.locator('.tk-toast', { hasText: 'Saved' }).waitFor();
    // the board is read again after this: its frames run again
    await page.clock.resume();
  };
  const clickAt = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
  const openDoc = async (page: Page) => page.locator(`[data-doc="${DOC}"]`).click();
  const openDiagram = async (page: Page) => page.locator(`[data-open="${canvas.id}"]`).click();
  const editDoc = async (page: Page) => {
    await page.locator('[data-doc-mode="edit"]').click();
    await page.locator('.tk-docs__source').fill('# Changed\n');
  };

  test('the markup of the four parts, nothing selected then an element selected', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await outline(page, '.tk-arch__side'), MARKUP.side);
    assert.equal(await outline(page, '.tk-arch__bar'), MARKUP.bar);
    assert.equal(await outline(page, '.tk-arch__canvas'), MARKUP.canvas);
    assert.equal(await outline(page, '.tk-arch__inspector'), MARKUP.inspector);
    await select(page);
    assert.equal(await outline(page, '.tk-arch__canvas'), MARKUP.selectedCanvas);
    assert.equal(await outline(page, '.tk-arch__inspector'), MARKUP.selectedInspector);
    await page.mouse.click(...(await at(page, 290, 175)));
    assert.equal(await outline(page, '.tk-arch__inspector'), MARKUP.linkInspector);
    assert.deepEqual(problems, []);
  });

  test('the markup of an empty board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, `/${canvas.screen}/?${canvas.param}=nothing`);
    await page.locator('.tk-arch__empty').waitFor();
    assert.equal(await outline(page, '.tk-arch__canvas'), MARKUP.empty);
    assert.equal(await outline(page, '.tk-arch__bar'), 'div.tk-arch__bar');
    assert.deepEqual(problems, ['status: 404 GET /__diagrams?id=nothing']);
  });

  test('each shape of the palette is drawn at its usual size', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const sizes: Record<string, [number, number]> = { browser: [160, 112], circle: [104, 104], cloud: [160, 104], database: [104, 120], diamond: [120, 80], document: [80, 136], mobile: [64, 136], note: [160, 104], queue: [160, 64], rect: [160, 80], rounded: [160, 80], server: [80, 136], text: [160, 40], user: [80, 136], zone: [320, 200] };
    const palette = await page.locator('button[data-tool^="shape:"]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-tool')!.slice(6)));
    assert.deepEqual(palette.toSorted(), Object.keys(sizes));
    for (const shape of palette) {
      await page.locator(`button[data-tool="shape:${shape}"]`).click();
      assert.equal(await board(page).getAttribute('data-tool'), 'shape');
      await clickAt(page, 40, 400);
      assert.deepEqual((await placeOf(page, 'n4')).slice(2), sizes[shape], shape);
      assert.equal(await pressedTool(page), 'select');
      await page.locator('[data-undo]').click();
    }
    assert.deepEqual(problems, []);
  });

  test('V, K and Escape pick the tools', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await press(page, 'k');
    assert.equal(await pressedTool(page), 'link');
    await press(page, 'v');
    assert.equal(await pressedTool(page), 'select');
    await select(page);
    await press(page, 'k');
    await press(page, 'Escape');
    assert.equal(await pressedTool(page), 'select');
    assert.equal(await selection(page), null);
    assert.deepEqual(problems, []);
  });

  test('a link is drawn from one element to another, and only so', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await press(page, 'k');
    // onto itself, onto nothing, from nothing
    await drag(page, [120, 140], [200, 180]);
    await drag(page, [160, 160], [700, 500]);
    await drag(page, [700, 500], [160, 160]);
    assert.deepEqual(await links(page), ['l1']);
    assert.equal(await unsaved(page), false);
    await drag(page, [420, 190], [120, 140]);
    assert.deepEqual(await links(page), ['l1', 'l2']);
    assert.deepEqual(await ends(page, 'l2'), [420, 190, 160, 160]);
    assert.equal(await page.locator('.tk-arch__link--selected').getAttribute('data-link'), 'l2');
    assert.equal(await page.locator('.tk-arch__inspector [data-field="label"]').evaluate((field) => field === document.activeElement), true);
    // the tool stays on Link after a link
    assert.equal(await pressedTool(page), 'link');
    assert.deepEqual(problems, []);
  });

  test('a link is selected, labelled, styled, reversed and deleted', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await clickAt(page, 290, 175);
    assert.equal(await page.locator('.tk-arch__inspector .tk-panel__heading').textContent(), 'API → DB');
    assert.equal(await selection(page), null);
    await press(page, 'ArrowRight');
    assert.equal(await unsaved(page), false);
    await page.locator('[data-field="label"]').fill('TLS');
    await page.locator('[data-field="label"]').blur();
    await page.locator('[data-field="style"]').selectOption('dashed');
    await page.locator('[data-field="arrow"]').selectOption('both');
    await page.locator('[data-reverse]').click();
    assert.equal(await page.locator('.tk-arch__inspector .tk-panel__heading').textContent(), 'DB → API');
    assert.deepEqual(await ends(page, 'l1'), [420, 190, 160, 160]);
    await save(page);
    assert.deepEqual(saved().links.map(({ from, to, style, arrow, label }) => [from, to, style, arrow, label]), [['n3', 'n2', 'dashed', 'both', 'TLS']]);
    await page.locator('[data-delete-selected]').click();
    assert.deepEqual(await links(page), []);
    await page.locator('[data-undo]').click();
    // the selection was emptied by the delete: the link is clicked again for the key
    await clickAt(page, 290, 175);
    await press(page, 'Delete');
    assert.deepEqual(await links(page), []);
    assert.deepEqual(problems, []);
  });

  test('Ctrl D leaves a selected link alone', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await clickAt(page, 290, 175);
    await press(page, 'Control+d');
    assert.deepEqual(await links(page), ['l1']);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('the color of an element, and its number once it has a note', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    assert.equal(await page.locator('[data-color][aria-pressed="true"]').getAttribute('data-color'), 'default');
    await page.locator('[data-color="red"]').click();
    assert.equal(await page.locator('[data-color][aria-pressed="true"]').getAttribute('data-color'), 'red');
    await page.locator('[data-field="note"]').fill('Public');
    await page.locator('[data-field="note"]').blur();
    assert.equal(await page.locator('.tk-arch__mark').textContent(), '1');
    await save(page);
    assert.equal(saved().nodes.find((node) => node.id === 'n2')!.color, 'red');
    assert.deepEqual(problems, []);
  });

  test('a zone dragged takes what it holds whole; nudged, it goes alone', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const places = async () => [await placeOf(page, 'n1'), await placeOf(page, 'n2'), await placeOf(page, 'n3')];
    await drag(page, [60, 60], [100, 84]);
    assert.deepEqual(await places(), [[80, 64, 480, 320], [120, 144, 160, 80], [400, 144, 120, 140]]);
    await press(page, 'Shift+ArrowRight');
    assert.deepEqual(await places(), [[88, 64, 480, 320], [120, 144, 160, 80], [400, 144, 120, 140]]);
    await press(page, 'Control+z');
    await press(page, 'Control+z');
    assert.deepEqual(await places(), [[40, 40, 480, 320], [80, 120, 160, 80], [360, 120, 120, 140]]);
    // an element that sticks out is left where it is
    await drag(page, [420, 190], [500, 190]);
    await drag(page, [60, 60], [100, 60]);
    assert.deepEqual(await places(), [[80, 40, 480, 320], [120, 120, 160, 80], [440, 120, 120, 140]]);
    assert.deepEqual(problems, []);
  });

  test('the inspector: the shape, the place and size of an element, the size and note of the diagram', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const number = async (selector: string, value: string) => {
      await page.locator(selector).fill(value);
      await page.locator(selector).press('Tab');
    };
    await select(page);
    await page.locator('[data-field="shape"]').selectOption('database');
    assert.equal(await page.locator('.tk-arch__inspector .tk-panel__heading').textContent(), 'Database n2');
    for (const [name, value] of [['x', '41'], ['y', '9999'], ['w', '2'], ['h', '100']] as const) await number(`[data-field="${name}"]`, value);
    // not snapped to the grid, and kept inside the diagram
    assert.deepEqual(await placeOf(page), [41, 500, 8, 100]);
    await press(page, 'Escape');
    await number('[data-dg="width"]', '100');
    assert.equal(await board(page).getAttribute('viewBox'), '0 0 320 600');
    await number('[data-dg="height"]', '9999');
    assert.equal(await board(page).getAttribute('viewBox'), '0 0 320 8000');
    await page.locator('[data-dg="note"]').fill('One region');
    await page.locator('[data-dg="note"]').blur();
    await save(page);
    const file = readDrawing(world, canvas) as unknown as { width: number; height: number; note: string; nodes: object[] };
    assert.deepEqual([file.width, file.height, file.note], [320, 8000, 'One region']);
    assert.deepEqual(file.nodes[1], { id: 'n2', shape: 'database', x: 41, y: 500, w: 8, h: 100, label: 'API', note: '', color: 'default' });
    assert.deepEqual(problems, []);
  });

  test('deleting an element deletes its links', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, 'n3');
    await press(page, 'Delete');
    assert.deepEqual([(await ids(page)).toSorted(), await links(page)], [['n1', 'n2'], []]);
    await press(page, 'Control+z');
    assert.deepEqual([(await ids(page)).toSorted(), await links(page)], [['n1', 'n2', 'n3'], ['l1']]);
    assert.deepEqual(problems, []);
  });

  test('Copy puts the embed line on the clipboard, and says so even when the browser refuses', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(canvas.id, async (p) => {
      await p.addInitScript(() => {
        const copied: string[] = [];
        Object.assign(window, { copied });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { copied.push(text); if (copied.length > 1) throw new Error('refused'); } } });
      });
    });
    const line = '![Diagram: Services](architecture/diagrams/backend/services.svg "dezaign:diagram/backend/services")';
    assert.equal(await page.locator('[data-embed]').textContent(), line);
    assert.equal(await page.locator('.tk-arch__command').first().textContent(), 'npm run diagrams -- backend/services');
    await pauseClock(page);
    for (const times of [1, 2]) {
      await page.locator('[data-copy-embed]').click();
      assert.deepEqual(await toastMessages(page), ['Copied']);
      assert.deepEqual(await page.evaluate(() => (window as unknown as { copied: string[] }).copied), Array(times).fill(line));
    }
    assert.deepEqual(problems, []);
  });

  test('a document takes the place of the diagram, whose keys stop; the diagram comes back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await openDoc(page);
    await page.locator('.tk-docs__bar').waitFor();
    assert.deepEqual(await settled(page, requests), [get(folders), get(`/__documents?path=${encodeURIComponent(DOC)}`)]);
    assert.equal(new URL(page.url()).search, `?doc=${encodeURIComponent(DOC)}`);
    assert.equal(await page.title(), 'One API · Architecture documents');
    assert.equal(await board(page).count(), 0);
    assert.equal(await page.locator(`[data-open="${canvas.id}"]`).getAttribute('aria-current'), null);
    requests.length = 0;
    for (const key of ['k', 'Delete', 'Control+z', 'Control+d']) await press(page, key);
    assert.deepEqual(await settled(page, requests), []);
    await openDiagram(page);
    await board(page).waitFor();
    assert.deepEqual(await settled(page, requests), [get(one(canvas.id)), get(folders)]);
    assert.equal(new URL(page.url()).search, `?diagram=${encodeURIComponent(canvas.id)}`);
    assert.equal(await page.locator('.tk-docs__bar').count(), 0);
    assert.deepEqual((await ids(page)).toSorted(), ['n1', 'n2', 'n3']);
    assert.deepEqual(problems, []);
  });

  test('?doc opens the document, and no diagram', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, `/architecture/?doc=${DOC}&diagram=overview`);
    await page.locator('.tk-docs__bar').waitFor();
    await settled(page, requests);
    assert.equal(requests.filter((request) => request.path.startsWith('/__diagrams?')).length, 0);
    assert.equal(await board(page).count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a document is opened over an unsaved diagram after a question; Leave drops the changes', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await openDoc(page);
    assert.equal(await heading(page), 'Leave without saving?');
    assert.equal(await page.locator('.tk-dialog__body').textContent(), 'The changes to this diagram are not saved.');
    await answer(page, 'Cancel');
    assert.deepEqual(await placeOf(page), [81, 120, 160, 80]);
    assert.equal(param(page), canvas.id);
    await openDoc(page);
    await answer(page, 'Leave');
    await page.locator('.tk-docs__bar').waitFor();
    assert.equal(await guarded(page), false);
    await openDiagram(page);
    await board(page).waitFor();
    assert.deepEqual(await placeOf(page), [80, 120, 160, 80]);
    assert.deepEqual(problems, []);
  });

  test('difference: a diagram is opened over an unsaved document after a question', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await openDoc(page);
    await editDoc(page);
    assert.equal(await guarded(page), true);
    requests.length = 0;
    await openDiagram(page);
    assert.equal(await heading(page), 'Leave without saving?');
    assert.equal(await page.locator('.tk-dialog__body').textContent(), 'The changes to this document are not saved.');
    await answer(page, 'Cancel');
    assert.equal(await page.locator('.tk-docs__source').inputValue(), '# Changed\n');
    assert.deepEqual(await settled(page, requests), []);
    await openDiagram(page);
    await answer(page, 'Leave');
    await board(page).waitFor();
    assert.equal(await guarded(page), false);
    assert.equal(await page.locator('.tk-docs__source').count(), 0);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('a diagram created over an unsaved document is written even when the question is refused', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await openDoc(page);
    await editDoc(page);
    requests.length = 0;
    await create(page, 'Fresh', '');
    await page.locator('.tk-dialog__body', { hasText: 'document' }).waitFor();
    await answer(page, 'Cancel');
    assert.deepEqual(writes(await settled(page, requests)).map((request) => request.method), ['PUT']);
    assert.equal(await page.locator('.tk-docs__source').count(), 1);
    assert.equal(await board(page).count(), 0);
    assert.deepEqual(problems, []);
  });

  for (const [how, spoil, thrown, status] of [['refused', refuse, `pageerror: Unexpected token 'r', "refused" is not valid JSON`, ['status: 400 GET /__shapes']], ['unreadable', unreadable, `pageerror: Unexpected token 'o', "not json" is not valid JSON`, []]] as const) {
    test(`the shapes ${how} stop the screen`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await openScreen(world, '/architecture/', (p) => spoil(p, '/__shapes'));
      await settled(page, requests);
      assert.equal(await page.locator('[data-open]').count(), 0);
      assert.deepEqual(problems.toSorted(), [thrown, ...status]);
    });
  }
});
