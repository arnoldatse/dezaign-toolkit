// Wireframes (/wireframes/): the owner draws a screen as simple blocks and says what each part is, for an agent to build the
// real design from it. Tools: Select (V), Box (B), Heading (H), Text (T), Button (U), Input (I), Image (G), List (L),
// Icon (O), Line (R), Note (N): drag on the board to draw (a click gives the usual size). Pen (P): draw freehand; with
// "Recognise shapes" on, a stroke that looks like a rectangle becomes a box, a straight one a line, a round one an icon,
// anything else stays a freehand sketch; both are then edited like any element (the type can be changed in the inspector). Select: click, drag to move,
// the corner handles to resize, arrows to nudge (Shift: 8 px), Delete, Ctrl D to duplicate, Ctrl Z / Ctrl Y, Ctrl S to save.
// Everything snaps to an 8 px grid. The inspector edits the selected element (its text, the owner's note, its place) or,
// with nothing selected, the wireframe (title, page, size, the note about the whole screen).
// Saved through PUT /__wireframes (tools/app/wireframes/) as content/wireframes/<id>.json and its image <id>.svg.
// The `!`: a data-* attribute read is the one just matched.
import type { Corner } from '../../../core/canvas-geometry.js';
import type { ElementType } from '../../../core/wireframe.js';
import { WireframesViewModel } from '../../../app/wireframes/view-model.js';
import type { WireframePreview } from '../../../app/wireframes/view-model.js';
import { startShell } from '../../dom/shell.js';
import { translateTooling, tt } from '../../dom/toolkit-i18n.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpWireframeRepository } from '../../http/http-wireframes.js';
import { canvasDependencies, canvasQuestions, replaceQuery } from '../canvas/canvas-composition.js';
import { boardArea, drawOn, find, listenToClicks, listenToFields, listenToFolders, listenToKeys, listenToPage, orderOf } from '../canvas/canvas-events.js';
import type { InspectorField } from '../canvas/canvas-events.js';
import { emptyHtml, sideHtml } from '../canvas/canvas-html.js';
import { pointInBoard, showOverBoard, takePress } from '../canvas/pointer.js';
import { createFoldersViewModel, preferences, session, shellSource } from '../design-session.js';
import { barHtml, canvasHtml, KEYS } from './wireframes-html.js';
import { elementHtml, settingsHtml } from './wireframes-inspector-html.js';

const { config } = session;

const BOARD = '.tk-wireframes__board';
const INSPECTOR = '.tk-wireframes__inspector';
const TEXT_FIELD = '[data-field="text"]';

function createViewModel(): WireframesViewModel {
  const http = new HttpClient((url, init) => fetch(url, init));
  return new WireframesViewModel({
    ...canvasDependencies(new HttpWireframeRepository(http)),
    questions: canvasQuestions({ leaveBody: 'wireframes.leave.body', deleteHeading: 'wireframes.delete.heading', deleteBody: 'wireframes.delete.body', newHeading: 'wireframes.new' }),
    address: { show: (id) => replaceQuery((query) => (id ? query.set('id', id) : query.delete('id'))) },
    config,
    preferences,
  });
}

// -- the four parts, and the title

function renderSide(model: WireframesViewModel) {
  find('.tk-wireframes__side').innerHTML = sideHtml({
    preferences,
    css: 'tk-wireframes', area: 'wireframes', param: 'id', icon: 'wireframe', title: tt('wireframes.list'), newItem: tt('wireframes.new'), none: tt('wireframes.none'),
    rows: model.rows, folders: model.folders, openId: model.drawing?.id,
  });
  // the folders made elsewhere (a new item in a new folder, an agent) show at the next drawing
  void model.refreshFolders();
}

function renderBar(model: WireframesViewModel) {
  const { canUndo, canRedo, zoom, dirty, tool, recognise } = model;
  find('.tk-wireframes__bar').innerHTML = model.drawing ? barHtml({ canUndo, canRedo, zoom, dirty, tool, recognise }) : '';
}

function renderCanvas(model: WireframesViewModel) {
  const canvas = find('.tk-wireframes__canvas');
  if (!model.drawing) {
    canvas.innerHTML = emptyHtml('tk-wireframes', { iconName: 'wireframe', title: tt('wireframes.empty.title'), hint: tt('wireframes.empty.hint'), newItem: tt('wireframes.new') });
    return;
  }
  const zoom = model.fitTo(boardArea);
  canvas.innerHTML = canvasHtml(model.drawing, model.current(), model.tool, zoom);
}

function renderInspector(model: WireframesViewModel) {
  const panel = find(INSPECTOR);
  if (!model.drawing) {
    panel.innerHTML = '';
    return;
  }
  const element = model.current();
  panel.innerHTML = element ? elementHtml(element) : settingsHtml(model.drawing, config.pages, model.dirty);
}

function draw(model: WireframesViewModel) {
  drawOn(model, {
    parts: { side: () => renderSide(model), bar: () => renderBar(model), canvas: () => renderCanvas(model), inspector: () => renderInspector(model) },
    title: () => (document.title = model.drawing ? `${model.drawing.title} · ${tt('nav.wireframes')}` : tt('nav.wireframes')),
    inspector: INSPECTOR, own: 'wf', textField: TEXT_FIELD,
  });
}

// -- pointer: draw, select, move, resize (in board units)

function showPreview(preview: WireframePreview) {
  if (preview.kind === 'ink') return showOverBoard('.tk-wireframes__ink', { points: preview.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ') });
  const { x, y, w: width, h: height } = preview.box;
  showOverBoard('.tk-wireframes__draft', { x, y, width, height });
}

function listenToPointer(model: WireframesViewModel) {
  const canvas = find('.tk-wireframes__canvas');
  canvas.addEventListener('pointerdown', (event) => {
    if (!takePress(event, BOARD)) return;
    const target = event.target as Element;
    model.start({
      point: pointInBoard(BOARD, event, model.zoom),
      // drawn from CORNERS
      corner: (target.closest<HTMLElement>('[data-handle]')?.dataset.handle as Corner | undefined) ?? null,
      id: target.closest<HTMLElement>('[data-id]')?.dataset.id ?? null,
    });
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!model.gesturing) return;
    const preview = model.moveTo(pointInBoard(BOARD, event, model.zoom));
    if (preview) showPreview(preview);
  });
  addEventListener('pointerup', () => model.end());
  canvas.addEventListener('dblclick', (event) => {
    if ((event.target as Element).closest('[data-id]')) document.querySelector<HTMLElement>(`${INSPECTOR} ${TEXT_FIELD}`)?.focus();
  });
}

// -- the buttons of an element, and the fields

function clickElement(model: WireframesViewModel, target: Element) {
  if (target.closest('[data-delete-element]')) return model.deleteSelected();
  if (target.closest('[data-duplicate]')) return model.duplicate();
  const order = orderOf(target);
  if (order) model.reorder(order);
}

function setField(model: WireframesViewModel, field: InspectorField) {
  // `as`: the options of the type's select are types
  if (field.matches('[data-field="type"]')) return model.setType(field.value as ElementType);
  if (field.matches('input[type="number"][data-field]')) return model.setSelected(field.dataset.field!, Number(field.value));
  if (field.matches('[data-wf="preset"]')) return model.setSize(field.value);
  if (field.matches('input[type="number"][data-wf]')) return model.setDrawing(field.dataset.wf!, Number(field.value));
  // a typed text is already in its field: the inspector is not drawn again (its field may be leaving the page, a Save
  // drawing it while the field loses the focus)
  if (field.matches('[data-wf="title"], [data-wf="page"], [data-wf="note"], [data-field="text"], [data-field="note"]')) model.settle();
}

function listen(model: WireframesViewModel) {
  listenToFolders(model, find('.tk-wireframes__side'), 'wireframes', createFoldersViewModel);
  listenToPointer(model);
  listenToClicks(model, { element: (target) => clickElement(model, target) });
  listenToFields(model, {
    inspector: INSPECTOR, own: 'wf', typed: 'textarea[data-field], textarea[data-wf], input[data-wf="title"], input[data-wf="page"]',
    set: (field) => setField(model, field),
  });
  // `Object.hasOwn`: a key is not a name of what every object has
  listenToKeys(model, { toolOf: (key) => (Object.hasOwn(KEYS, key) ? KEYS[key as keyof typeof KEYS] : undefined), holds: () => model.current() !== null });
  find('.tk-wireframes__bar').addEventListener('change', (event) => {
    if ((event.target as Element).matches('[data-recognise]')) model.setRecognise((event.target as HTMLInputElement).checked);
  });
  listenToPage(model);
}

export async function startWireframesScreen(): Promise<void> {
  const asked = new URLSearchParams(location.search).get('id');
  const model = createViewModel();
  await model.load();
  draw(model);
  listen(model);
  startShell(shellSource);
  translateTooling();
  await model.open(asked ?? model.rows[0]?.id ?? null);
}
