// Architecture (/architecture/): the architect draws diagrams with simple shapes (boxes, services, clouds, databases,
// servers, users, queues, apps, documents, zones, notes) linked by arrows, and says what each part is in a note; agents
// read them (npm run diagrams) and documents show them. Tools: Select (V), Link (K: drag from one element to another),
// then a shape of the palette: drag on the board to draw it (a click gives its usual size). Select: click an element or a
// link, drag to move (a zone takes what it holds along), the corner handles to resize, arrows to nudge (Shift: 8 px),
// Delete, Ctrl D, Ctrl Z / Ctrl Y, Ctrl S. Everything snaps to an 8 px grid.
// Saved through PUT /__diagrams (tools/app/diagrams/) as content/architecture/diagrams/<id>.json and <id>.svg.
// The documents of the architecture take the board's place while one is open (screens/documents/documents-panel.ts).
// The `!`: a data-* attribute read is the one just matched; the links of a diagram join its elements (normalize drops
// the others).
import type { Corner } from '../../../core/canvas-geometry.js';
import type { Color, DiagramLink, DiagramNode } from '../../../core/diagram.js';
import type { ArchitectureDocuments, DiagramAddress } from '../../../app/architecture/ports.js';
import { ListShapesUseCase } from '../../../app/architecture/use-cases.js';
import { ArchitectureViewModel } from '../../../app/architecture/view-model.js';
import type { DiagramPreview } from '../../../app/architecture/view-model.js';
import { startDocuments } from '../documents/documents-panel.js';
import { startShell } from '../../dom/shell.js';
import { translateTooling, tt } from '../../dom/toolkit-i18n.js';
import { toast } from '../../dom/ui.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpDiagramRepository, HttpShapeRepository } from '../../http/http-diagrams.js';
import { confirmLeaving } from '../confirm-leaving.js';
import { canvasDependencies, canvasQuestions, replaceQuery } from '../canvas/canvas-composition.js';
import { boardArea, drawOn, find, listenToClicks, listenToFields, listenToFolders, listenToKeys, listenToPage, orderOf } from '../canvas/canvas-events.js';
import type { InspectorField } from '../canvas/canvas-events.js';
import { emptyHtml, sideHtml } from '../canvas/canvas-html.js';
import { createFoldersViewModel, preferences, shellSource } from '../design-session.js';
import { pointInBoard, showOverBoard, takePress } from '../canvas/pointer.js';
import { barHtml, canvasHtml } from './architecture-html.js';
import { linkHtml, nodeHtml, settingsHtml } from './architecture-inspector-html.js';

const BOARD = '.tk-arch__board';
const INSPECTOR = '.tk-arch__inspector';

type DocumentsPanel = Awaited<ReturnType<typeof startDocuments>>;

const address: DiagramAddress = {
  show: (id) => replaceQuery((query) => {
    query.delete('doc');
    if (id) query.set('diagram', id);
    else query.delete('diagram');
  }),
  hide: () => replaceQuery((query) => query.delete('diagram')),
};

function createViewModel(documents: ArchitectureDocuments): ArchitectureViewModel {
  const http = new HttpClient((url, init) => fetch(url, init));
  return new ArchitectureViewModel({
    ...canvasDependencies(new HttpDiagramRepository(http)),
    listShapes: new ListShapesUseCase(new HttpShapeRepository(http)),
    questions: {
      ...canvasQuestions({ leaveBody: 'arch.leave.body', deleteHeading: 'arch.delete.heading', deleteBody: 'arch.delete.body', newHeading: 'arch.new' }),
      confirmLeaveDocument: () => confirmLeaving('docs.leave.body'),
    },
    address,
    documents,
  });
}

const selectedNode = (model: ArchitectureViewModel) => (model.selection?.kind === 'node' ? model.node(model.selection.id) : null);

// -- the four parts, and the title; while a document is open, only the list of the diagrams is theirs

function renderSide(model: ArchitectureViewModel) {
  find('.tk-arch__diagrams').innerHTML = sideHtml({
    preferences,
    css: 'tk-arch', area: 'diagrams', param: 'diagram', icon: 'diagram', title: tt('arch.diagrams'), newItem: tt('arch.new'), none: tt('arch.none'),
    rows: model.rows, folders: model.folders, openId: model.drawing?.id,
  });
  // the folders made elsewhere (a new item in a new folder, an agent) show at the next drawing
  void model.refreshFolders();
}

function renderBar(model: ArchitectureViewModel) {
  const { canUndo, canRedo, zoom, dirty, tool, shapes } = model;
  find('.tk-arch__bar').innerHTML = model.drawing ? barHtml({ canUndo, canRedo, zoom, dirty, tool, shapes }) : '';
}

function renderCanvas(model: ArchitectureViewModel) {
  const canvas = find('.tk-arch__canvas');
  if (!model.drawing) {
    canvas.innerHTML = emptyHtml('tk-arch', { iconName: 'diagram', title: tt('arch.empty.title'), hint: tt('arch.empty.hint'), newItem: tt('arch.new') });
    return;
  }
  const zoom = model.fitTo(boardArea);
  canvas.innerHTML = canvasHtml(model.drawing, { shapes: model.shapes, selection: model.selection, node: selectedNode(model), tool: model.tool, zoom });
}

function inspectorHtml(model: ArchitectureViewModel): string {
  if (!model.drawing) return '';
  // each branch reads the fields of what the selection's kind says it is
  const item = model.current();
  if (model.selection?.kind === 'node' && item) return nodeHtml(item as DiagramNode, model.shapes);
  if (model.selection?.kind === 'link' && item) {
    const link = item as DiagramLink;
    return linkHtml(link, model.node(link.from)!, model.node(link.to)!, model.shapes);
  }
  return settingsHtml(model.drawing, model.dirty);
}

function draw(model: ArchitectureViewModel, documents: ArchitectureDocuments) {
  const unlessDocument = (render: () => void) => () => {
    if (!documents.isOpen()) render();
  };
  drawOn(model, {
    parts: {
      side: () => renderSide(model),
      bar: unlessDocument(() => renderBar(model)),
      canvas: unlessDocument(() => renderCanvas(model)),
      inspector: unlessDocument(() => (find(INSPECTOR).innerHTML = inspectorHtml(model))),
    },
    title: unlessDocument(() => (document.title = model.drawing ? `${model.drawing.title} · ${tt('nav.architecture')}` : tt('nav.architecture'))),
    inspector: INSPECTOR, own: 'dg', textField: '[data-field="label"]',
  });
}

// -- pointer: draw a shape, link two elements, select, move (a zone with what it holds), resize

const nodeAt = (target: Element) => target.closest?.<HTMLElement>('[data-node]')?.dataset.node ?? null;

function showPreview(preview: DiagramPreview) {
  if (preview.kind === 'link') return showOverBoard('.tk-arch__ink', { x1: preview.from.x, y1: preview.from.y, x2: preview.to.x, y2: preview.to.y });
  const { x, y, w: width, h: height } = preview.box;
  showOverBoard('.tk-arch__draft', { x, y, width, height });
}

function listenToPointer(model: ArchitectureViewModel) {
  const canvas = find('.tk-arch__canvas');
  canvas.addEventListener('pointerdown', (event) => {
    if (!takePress(event, BOARD)) return;
    const target = event.target as Element;
    model.start({
      point: pointInBoard(BOARD, event, model.zoom),
      // drawn from CORNERS
      corner: (target.closest<HTMLElement>('[data-handle]')?.dataset.handle as Corner | undefined) ?? null,
      node: nodeAt(target),
      link: target.closest<HTMLElement>('[data-link]')?.dataset.link ?? null,
    });
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!model.gesturing) return;
    const preview = model.moveTo(pointInBoard(BOARD, event, model.zoom));
    if (preview) showPreview(preview);
  });
  addEventListener('pointerup', (event) => model.end(() => {
    const target = document.elementFromPoint(event.clientX, event.clientY);
    return target && nodeAt(target);
  }));
}

// -- the buttons, the fields

// a copy the browser refuses is still said copied, as ever
async function copyEmbed() {
  await navigator.clipboard?.writeText(find('[data-embed]').textContent).catch(() => null);
  toast(tt('arch.copied'), { tone: 'info' });
}

// Reverse is a link's button, the colors and the order a node's
function clickElement(model: ArchitectureViewModel, target: Element) {
  if (target.closest('[data-delete-selected]')) return model.deleteSelected();
  if (target.closest('[data-duplicate]')) return model.duplicate();
  if (target.closest('[data-reverse]')) return model.reverse();
  // `as`: the data-color of the markup is a color
  const color = target.closest<HTMLElement>('[data-color]')?.dataset.color as Color | undefined;
  if (color) return model.setColor(color);
  const order = orderOf(target);
  if (order) model.reorder(order);
}

function setField(model: ArchitectureViewModel, field: InspectorField) {
  if (field.matches('select[data-field]')) return model.setSelected(field.dataset.field!, field.value);
  if (field.matches('input[type="number"][data-field]')) return model.setSelected(field.dataset.field!, Number(field.value));
  if (field.matches('input[type="number"][data-dg]')) return model.setDrawing(field.dataset.dg!, Number(field.value));
  // a typed text is already in its field: the inspector is not drawn again (it may be leaving the page)
  if (field.matches('textarea, input[data-dg="title"]')) model.settle();
}

function listen(model: ArchitectureViewModel, documents: ArchitectureDocuments) {
  listenToPointer(model);
  listenToClicks(model, { other: { selector: '[data-copy-embed]', act: copyEmbed }, element: (target) => clickElement(model, target) });
  listenToFields(model, { inspector: INSPECTOR, own: 'dg', typed: 'textarea, input[data-dg="title"]', set: (field) => setField(model, field) });
  listenToKeys(model, {
    blocked: () => documents.isOpen(),
    toolOf: (key) => (key === 'v' ? 'select' : key === 'k' ? 'link' : undefined),
    holds: () => model.selection !== null,
  });
  listenToPage(model);
}

// The sidebar holds two lists: the diagrams, then the architecture documents (opened in the same main area)
function startPanel(model: ArchitectureViewModel): Promise<DocumentsPanel> {
  return startDocuments({
    root: 'architecture/docs',
    list: find('.tk-arch__documents'),
    main: find('.tk-arch__canvas'),
    bar: find('.tk-arch__bar'),
    inspector: find(INSPECTOR),
    title: tt('arch.documents'),
    onOpen: () => model.leaveForDocument(),
  });
}

export async function startArchitectureScreen(): Promise<void> {
  const params = new URLSearchParams(location.search);
  let panel: DocumentsPanel | null = null;
  const documents: ArchitectureDocuments = {
    isOpen: () => Boolean(panel?.isOpen()),
    dirty: () => Boolean(panel?.dirty()),
    close: () => panel?.close(),
  };
  const model = createViewModel(documents);
  await model.load();
  draw(model, documents);
  listen(model, documents);
  find('.tk-arch__side').innerHTML = '<div class="tk-arch__diagrams"></div><div class="tk-arch__documents"></div>';
  listenToFolders(model, find('.tk-arch__diagrams'), 'diagrams', createFoldersViewModel);
  panel = await startPanel(model);
  startShell(shellSource);
  translateTooling();
  const doc = params.get('doc');
  if (doc) await panel.open(doc);
  else await model.open(params.get('diagram') ?? model.rows[0]?.id ?? null);
}
