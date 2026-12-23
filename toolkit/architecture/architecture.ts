// Architecture (/architecture/): the architect draws diagrams with simple shapes (boxes, services, clouds, databases,
// servers, users, queues, apps, documents, zones, notes) linked by arrows, and says what each part is in a note; agents
// read them (npm run diagrams) and documents show them. Tools: Select (V), Link (K: drag from one element to another),
// then a shape of the palette: drag on the board to draw it (a click gives its usual size). Select: click an element or a
// link, drag to move (a zone takes what it holds along), the corner handles to resize, arrows to nudge (Shift: 8 px),
// Delete, Ctrl D, Ctrl Z / Ctrl Y, Ctrl S. Everything snaps to an 8 px grid.
// Saved through PUT /__diagrams (tools/app/diagrams/) as content/architecture/diagrams/<id>.json and <id>.svg.
// The `!`: an element asked for is in the markup of index.html or in what was just drawn (the board, the fields); a
// diagram is open where its own controls act, and the selection names one of its elements or links; a data-* attribute
// read is the one just matched; a shape of the palette is in the catalog (an element of a read diagram may name one that
// is not); a gesture has its element or link as long as no key removes it during the gesture, which the code does not check.
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { badge, button, confirmDialog, esc, icon, promptDialog, toast } from '/lib/ui.js';
import { startShell } from '/lib/shell.js';
import { COLORS, DEFS, STYLE, layers, markerPlace, normalize, numbered, renderLink, renderNode } from '/lib/diagram.js';
import { startDocuments } from '/lib/documents-panel.js';
import { askTitleAndFolder, cleanId, folderHeadHtml, folderOf, folderTreeHtml, listFolders, startFolders } from '/lib/folders.js';
import type { Color, Diagram, DiagramLink, DiagramNode, Position, RawDiagram, Shape } from '/lib/core/diagram.js';
import type { DiagramId, DiagramRow, ListedShape, MoveDiagramInput } from '../tools/app/diagrams/use-cases.mjs';

type Selection = { kind: 'node' | 'link'; id: string };
/** What the pointer is doing on the board since it was pressed. */
type Gesture = { moved?: boolean } & (
  | { kind: 'draw'; shape: string; from: Position; to: Position }
  | { kind: 'link'; from: string }
  | { kind: 'resize'; corner: string; start: Position; origin: DiagramNode; before: string }
  | { kind: 'move'; start: Position; origins: { id: string; x: number; y: number }[]; before: string }
);

const GRID = 8;
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const snap = (value: number) => Math.round(value / GRID) * GRID;
const params = new URLSearchParams(location.search);
const shapes = new Map((await fetch('/__shapes').then((response): Promise<ListedShape[]> => response.json())).map((shape): [string, ListedShape] => [shape.id, shape]));
const PALETTE = [...shapes.keys()];

let list = await fetch('/__diagrams').then((response): Promise<DiagramRow[]> | DiagramRow[] => (response.ok ? response.json() : []), (): DiagramRow[] => []);
let folders = await listFolders('diagrams');
let diagram: Diagram | null = null;
let saved = '';
let selected: Selection | null = null;
let tool = 'select';
let zoom = 1;
let fitted = true;
const undo: string[] = [];
const redo: string[] = [];
let documents: Awaited<ReturnType<typeof startDocuments>> | null = null; // the architecture documents (lib/documents-panel.ts), set at the end

const dirty = () => diagram && JSON.stringify(diagram) !== saved;
const node = (id: string) => diagram?.nodes.find((item) => item.id === id) ?? null;
const link = (id: string) => diagram?.links.find((item) => item.id === id) ?? null;
const current = () => (selected?.kind === 'node' ? node(selected.id) : selected?.kind === 'link' ? link(selected.id) : null);
const nextId = (prefix: string, items: { id: string }[]) => `${prefix}${Math.max(0, ...items.map((item) => Number(item.id.slice(1)))) + 1}`;
const sizeOf = (shapeId: string): [number, number] => {
  const shape = shapes.get(shapeId)!;
  // parseShape checked that the viewBox has four parts, not that they are numbers nor that no space surrounds them
  const [, , width, height] = shape.viewBox.split(/[\s,]+/).map(Number) as [number, number, number, number];
  const scale = Math.max(width, height) > 200 ? 1 : 1;
  return [snap(width * scale), snap(height * scale + (shape.text === 'below' ? 32 : 0))];
};
const nameOf = (item: DiagramNode) => item.label || shapes.get(item.shape)?.label || item.id;

// -- loading and saving
async function open(id: string | null) {
  if (dirty() && !(await confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt('arch.leave.body'))}</p>`, action: tt('wireframes.leave.confirm') }))) return false;
  if (documents?.dirty() && !(await confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt('docs.leave.body'))}</p>`, action: tt('wireframes.leave.confirm') }))) return false;
  diagram = id ? await fetch(`/__diagrams?id=${encodeURIComponent(id)}`).then((response): Promise<Diagram> | null => (response.ok ? response.json() : null)) : null;
  saved = JSON.stringify(diagram);
  selected = null;
  undo.length = 0;
  redo.length = 0;
  fitted = true;
  const url = new URL(location.href);
  url.searchParams.delete('doc');
  if (diagram) url.searchParams.set('diagram', diagram.id);
  else url.searchParams.delete('diagram');
  history.replaceState(null, '', url);
  documents?.close();
  renderAll();
  return true;
}

async function save() {
  if (!diagram) return;
  const response = await fetch('/__diagrams', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ diagram } satisfies { diagram: Diagram }) });
  if (!response.ok) return toast(tt('arch.not-saved', { error: await response.text() }), { tone: 'danger' });
  diagram = await (response.json() as Promise<Diagram>);
  saved = JSON.stringify(diagram);
  list = await fetch('/__diagrams').then((answer): Promise<DiagramRow[]> => answer.json());
  const typing = document.activeElement?.closest?.<HTMLInputElement | HTMLTextAreaElement>('.tk-arch__inspector [data-field], .tk-arch__inspector [data-dg]');
  const again = typing && `[data-${typing.dataset.dg ? 'dg' : 'field'}="${typing.dataset.dg ?? typing.dataset.field}"]` as const;
  const caret = typing && 'selectionStart' in typing ? [typing.selectionStart, typing.selectionEnd] as const : null;
  renderAll();
  // a select has no setSelectionRange: tested below
  const field = again && $(`.tk-arch__inspector ${again}`) as HTMLInputElement | null;
  field?.focus();
  if (field && caret && field.setSelectionRange) field.setSelectionRange(...caret);
  toast(tt('arch.saved', { files: `architecture/diagrams/${diagram.id}.json, .svg` }));
}

function change(apply: () => unknown) {
  undo.push(JSON.stringify(diagram));
  if (undo.length > 100) undo.shift();
  redo.length = 0;
  apply();
  diagram = normalize(diagram, null, new Date().toISOString().slice(0, 10));
  if (selected && !current()) selected = null;
  renderCanvas();
  renderInspector();
  renderBar();
}

function step(from: string[], to: string[]) {
  if (!from.length) return;
  to.push(JSON.stringify(diagram));
  diagram = JSON.parse(from.pop()!) as Diagram;
  if (selected && !current()) selected = null;
  renderAll();
}

const slug = (title: string) => title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diagram';

async function create(inFolder?: string) {
  const asked = await askTitleAndFolder({ heading: tt('arch.new'), action: tt('wireframes.create'), folders, folder: inFolder ?? (diagram ? folderOf(diagram.id) : '') });
  if (!asked) return;
  const { title } = asked;
  const base = `${asked.folder ? `${asked.folder}/` : ''}${asked.slug}`;
  let id = base;
  for (let n = 2; list.some((item) => item.id === id); n += 1) id = `${base}-${n}`;
  const response = await fetch('/__diagrams', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ diagram: { id, title, width: 1280, height: 800, note: '', nodes: [], links: [] } } satisfies { diagram: RawDiagram }) });
  if (!response.ok) return toast(tt('arch.not-saved', { error: await response.text() }), { tone: 'danger' });
  list = await fetch('/__diagrams').then((answer): Promise<DiagramRow[]> => answer.json());
  saved = JSON.stringify(diagram);
  await open(id);
}

// Moves or renames the diagram: its id holds its folders (backend/payments)
async function move() {
  const to = cleanId(($('[data-place]') as HTMLInputElement).value);
  if (!to || to === diagram!.id) return;
  if (dirty()) await save();
  const response = await fetch('/__diagrams', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: diagram!.id, to } satisfies MoveDiagramInput) });
  if (!response.ok) return toast(tt('arch.not-saved', { error: await response.text() }), { tone: 'danger' });
  list = await fetch('/__diagrams').then((answer): Promise<DiagramRow[]> => answer.json());
  saved = JSON.stringify(diagram);
  await open(to);
  toast(tt('docs.moved', { path: `architecture/diagrams/${to}` }), { tone: 'info' });
}

async function remove() {
  if (!(await confirmDialog({ heading: tt('arch.delete.heading'), body: `<p>${esc(tt('arch.delete.body', { id: diagram!.id }))}</p>`, action: tt('wireframes.delete.confirm'), tone: 'danger' }))) return;
  await fetch('/__diagrams', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: diagram!.id } satisfies DiagramId) });
  list = await fetch('/__diagrams').then((answer): Promise<DiagramRow[]> => answer.json());
  saved = JSON.stringify(diagram);
  await open(list[0]?.id ?? null);
  toast(tt('arch.deleted'), { tone: 'info' });
}

// -- the sidebar: the diagrams (and, below, the architecture documents: lib/documents-panel.ts)
function renderSide() {
  const side = $('.tk-arch__diagrams')!;
  side.innerHTML = `
    ${folderHeadHtml({ area: 'diagrams', title: tt('arch.diagrams'), newItem: tt('arch.new') })}
    ${list.length || folders.length ? folderTreeHtml({ area: 'diagrams', items: list, folders, idOf: (item) => item.id, listClass: 'tk-arch__list', newItem: tt('arch.new'), row: (item) => `<li><a class="tk-arch__item" href="?diagram=${esc(item.id)}" data-open="${esc(item.id)}"${item.id === diagram?.id ? ' aria-current="true"' : ''}>${icon('diagram', 'sm')}<span class="tk-arch__item-name">${esc(item.title)}</span>${item.notes ? `<span class="tk-arch__count" title="${esc(tt('wireframes.notes-count', { n: item.notes }))}">${item.notes}</span>` : ''}</a></li>` }) : `<p class="tk-text-muted tk-arch__none">${esc(tt('arch.none'))}</p>`}
    ${button({ label: tt('arch.new'), icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-new' })}`;
  // the folders made elsewhere (a new item in a new folder, an agent) show at the next drawing
  listFolders('diagrams').then((fresh) => {
    if (JSON.stringify(fresh) === JSON.stringify(folders)) return;
    folders = fresh;
    renderSide();
  });
}


// A shape drawn small for the palette and the inspector
const shapeIcon = (shape: Shape) => `<svg class="tk-arch__shape-icon" viewBox="${shape.viewBox}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g class="dz-default">${shape.inner}</g></svg>`;

function renderBar() {
  if (documents?.isOpen()) return;
  const bar = $('.tk-arch__bar')!;
  if (!diagram) return (bar.innerHTML = '');
  bar.innerHTML = `
    <div class="tk-arch__tools" role="toolbar" aria-label="${esc(tt('wireframes.tools'))}">
      <button type="button" class="tk-arch__tool" data-tool="select" aria-pressed="${tool === 'select'}" title="${esc(tt('wireframes.tool.select'))} (V)" aria-label="${esc(tt('wireframes.tool.select'))}">${icon('cursor')}</button>
      <button type="button" class="tk-arch__tool" data-tool="link" aria-pressed="${tool === 'link'}" title="${esc(tt('arch.tool.link'))} (K)" aria-label="${esc(tt('arch.tool.link'))}">${icon('link')}</button>
      <span class="tk-divider"></span>
      ${PALETTE.map((id) => `<button type="button" class="tk-arch__tool tk-arch__tool--shape" data-tool="shape:${id}" aria-pressed="${tool === `shape:${id}`}" title="${esc(shapes.get(id)!.title)}" aria-label="${esc(shapes.get(id)!.title)}">${shapeIcon(shapes.get(id)!)}</button>`).join('')}
    </div>
    <div class="tk-arch__actions">
      ${button({ label: tt('wireframes.undo'), icon: 'undo', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-undo${undo.length ? '' : ' disabled'}` })}
      ${button({ label: tt('wireframes.redo'), icon: 'reopen', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-redo${redo.length ? '' : ' disabled'}` })}
      ${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}
      <output class="tk-mono tk-text-secondary tk-arch__zoom">${Math.round(zoom * 100)}%</output>
      ${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}
      ${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}
      ${dirty() ? `<span class="tk-text-muted tk-arch__state">${esc(tt('wireframes.unsaved'))}</span>` : ''}
      ${button({ label: tt('common.save'), icon: 'check', variant: 'primary', size: 'sm', shortcut: 'Ctrl S', attrs: `data-save${dirty() ? '' : ' disabled'}` })}
    </div>`;
}

function fitZoom() {
  const area = $('.tk-tool-shell__main')!.getBoundingClientRect();
  return Math.max(0.1, Math.min(1.25, (area.width - 64) / diagram!.width, (area.height - 64) / diagram!.height));
}

// -- the board: zones, links, the other elements, the notes' numbers, the selection
function renderCanvas() {
  const canvas = $('.tk-arch__canvas')!;
  if (documents?.isOpen()) return;
  if (!diagram) {
    canvas.innerHTML = `<div class="tk-empty-state tk-arch__empty"><span class="tk-empty-state__icon">${icon('diagram', 'lg')}</span><h2>${esc(tt('arch.empty.title'))}</h2><p class="tk-text-secondary">${esc(tt('arch.empty.hint'))}</p>${button({ label: tt('arch.new'), icon: 'plus', variant: 'primary', attrs: 'data-new' })}</div>`;
    return;
  }
  if (fitted) zoom = fitZoom();
  const { width, height } = diagram;
  const byId = new Map(diagram.nodes.map((item) => [item.id, item]));
  const { zones, others } = layers(diagram, shapes);
  // the handles and the frame are drawn for a node only
  const item = current() as DiagramNode | null;
  const nodeGroup = (entry: DiagramNode) => `<g class="tk-arch__node" data-node="${entry.id}">${renderNode(entry, shapes.get(entry.shape))}<rect class="tk-arch__hit" x="${entry.x}" y="${entry.y}" width="${entry.w}" height="${entry.h}"/></g>`;
  const handles = selected?.kind === 'node' && item ? ['nw', 'ne', 'sw', 'se'].map((corner) => {
    const x = corner.includes('w') ? item.x : item.x + item.w;
    const y = corner.includes('n') ? item.y : item.y + item.h;
    return `<rect class="tk-arch__handle" data-handle="${corner}" x="${x - 5 / zoom}" y="${y - 5 / zoom}" width="${10 / zoom}" height="${10 / zoom}"/>`;
  }).join('') : '';
  canvas.innerHTML = `<div class="tk-arch__stage" style="width:${Math.round(width * zoom)}px;height:${Math.round(height * zoom)}px">
    <svg class="tk-arch__board" data-tool="${tool.startsWith('shape:') ? 'shape' : tool}" viewBox="0 0 ${width} ${height}" width="${Math.round(width * zoom)}" height="${Math.round(height * zoom)}" role="img" aria-label="${esc(diagram.title)}">
      ${STYLE}${DEFS}
      <defs><pattern id="tk-dg-grid" width="${GRID * 2}" height="${GRID * 2}" patternUnits="userSpaceOnUse"><path d="M${GRID * 2} 0H0V${GRID * 2}" fill="none" stroke="#eceef2" stroke-width="${0.6 / zoom}"/></pattern></defs>
      <rect width="${width}" height="${height}" fill="#ffffff"/><rect width="${width}" height="${height}" fill="url(#tk-dg-grid)"/>
      ${zones.map(nodeGroup).join('')}
      ${diagram.links.map((entry) => `<g class="tk-arch__link${selected?.kind === 'link' && selected.id === entry.id ? ' tk-arch__link--selected' : ''}" data-link="${entry.id}">${renderLink(entry, byId)}<line class="tk-arch__link-hit" ${(() => {
        // the links of a diagram join its nodes (normalize drops the others)
        const from = byId.get(entry.from)!;
        const to = byId.get(entry.to)!;
        return `x1="${from.x + from.w / 2}" y1="${from.y + from.h / 2}" x2="${to.x + to.w / 2}" y2="${to.y + to.h / 2}"`;
      })()} stroke-width="${14 / zoom}"/></g>`).join('')}
      ${others.map(nodeGroup).join('')}
      ${numbered(diagram, shapes).map((entry) => {
        const place = markerPlace(entry, byId);
        return `<g class="tk-arch__mark"><circle cx="${Math.min(width - 10, place.x)}" cy="${Math.max(10, place.y)}" r="10" fill="#6d4aff"/><text x="${Math.min(width - 10, place.x)}" y="${Math.max(10, place.y) + 4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui, sans-serif">${entry.number}</text></g>`;
      }).join('')}
      ${selected?.kind === 'node' && item ? `<rect class="tk-arch__selection" x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}" stroke-width="${2 / zoom}"/>${handles}` : ''}
      <rect class="tk-arch__draft" hidden stroke-width="${1.5 / zoom}"/>
      <line class="tk-arch__ink" hidden stroke-width="${2 / zoom}"/>
    </svg></div>`;
}

// -- the inspector: the element, the link, or the diagram
function renderInspector() {
  const panel = $('.tk-arch__inspector')!;
  if (documents?.isOpen()) return;
  if (!diagram) return (panel.innerHTML = '');
  // each branch below reads the fields of what the selection's kind says it is
  const item = current() as (DiagramNode & DiagramLink) | null;
  const number = (name: string, value: number, label: string, attr = 'field') => `<label class="tk-field tk-arch__number"><span class="tk-field__label">${esc(label)}</span><input class="tk-input tk-input--sm tk-mono" type="number" step="${GRID}" data-${attr}="${name}" value="${value}"></label>`;
  const textarea = (name: string, value: string, label: string, placeholder = '', rows = 2, attr = 'field') => `<label class="tk-field"><span class="tk-field__label">${esc(label)}</span><textarea class="tk-input tk-arch__textarea" rows="${rows}" data-${attr}="${name}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}>${esc(value)}</textarea></label>`;
  const select = (name: string, value: string, options: [key: string, text: string][], label: string) => `<label class="tk-field"><span class="tk-field__label">${esc(label)}</span><select class="tk-input tk-input--sm" data-field="${name}">${options.map(([key, text]) => `<option value="${esc(key)}"${key === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
  if (selected?.kind === 'node' && item) {
    const shape = shapes.get(item.shape);
    panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('arch.element'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('arch.element'))}</p><h2 class="tk-panel__heading">${esc(shape?.label ?? item.shape)} <span class="tk-mono tk-text-muted">${item.id}</span></h2></div></header>
      <div class="tk-panel__body tk-arch__form">
        ${select('shape', item.shape, PALETTE.map((id) => [id, `${shapes.get(id)!.label}${shapes.get(id)!.source === 'project' ? ` · ${tt('arch.project-shape')}` : ''}`]), tt('arch.shape'))}
        ${textarea('label', item.label, shape?.note ? tt('wireframes.note-text') : tt('arch.label'))}
        ${shape?.note ? '' : textarea('note', item.note, tt('arch.note'), tt('arch.note-placeholder'), 3)}
        <div class="tk-field"><span class="tk-field__label">${esc(tt('arch.color'))}</span><div class="tk-arch__colors" role="group" aria-label="${esc(tt('arch.color'))}">${Object.entries(COLORS).map(([name, [ink, fill]]) => `<button type="button" class="tk-arch__color" data-color="${name}" aria-pressed="${item.color === name}" title="${esc(tt(`arch.color.${name}`))}" aria-label="${esc(tt(`arch.color.${name}`))}" style="--tk-arch-ink:${ink};--tk-arch-fill:${fill}"></button>`).join('')}</div></div>
        <div class="tk-arch__grid">${number('x', item.x, 'X')}${number('y', item.y, 'Y')}${number('w', item.w, tt('frame.width'))}${number('h', item.h, tt('frame.height'))}</div>
        <div class="tk-arch__row">
          ${button({ label: tt('wireframes.front'), variant: 'ghost', size: 'sm', attrs: 'data-order="front"' })}
          ${button({ label: tt('wireframes.back'), variant: 'ghost', size: 'sm', attrs: 'data-order="back"' })}
          ${button({ label: tt('wireframes.duplicate'), icon: 'copy', variant: 'ghost', size: 'sm', attrs: 'data-duplicate' })}
          ${button({ label: tt('wireframes.delete-element'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete-selected' })}
        </div>
      </div></section>`;
  } else if (selected?.kind === 'link' && item) {
    panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('arch.link'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('arch.link'))}</p><h2 class="tk-panel__heading">${esc(nameOf(node(item.from)!))} → ${esc(nameOf(node(item.to)!))}</h2></div></header>
      <div class="tk-panel__body tk-arch__form">
        ${textarea('label', item.label, tt('arch.label'), tt('arch.link-label-placeholder'), 1)}
        ${textarea('note', item.note, tt('arch.note'), tt('arch.note-placeholder'), 3)}
        ${select('style', item.style, [['solid', tt('arch.style.solid')], ['dashed', tt('arch.style.dashed')]], tt('arch.style'))}
        ${select('arrow', item.arrow, [['end', tt('arch.arrow.end')], ['both', tt('arch.arrow.both')], ['none', tt('arch.arrow.none')]], tt('arch.arrow'))}
        <div class="tk-arch__row">
          ${button({ label: tt('arch.reverse'), icon: 'rotate', variant: 'ghost', size: 'sm', attrs: 'data-reverse' })}
          ${button({ label: tt('arch.delete-link'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete-selected' })}
        </div>
      </div></section>`;
  } else {
    const embed = `![${tt('arch.embed-alt')}: ${diagram.title}](architecture/diagrams/${diagram.id}.svg "dezaign:diagram/${diagram.id}")`;
    panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('arch.settings'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('arch.settings'))}</p><h2 class="tk-panel__heading">${esc(diagram.title)}</h2></div></header>
      <div class="tk-panel__body tk-arch__form">
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.title'))}</span><input class="tk-input tk-input--sm" data-dg="title" value="${esc(diagram.title)}"></label>
        <div class="tk-arch__grid">${number('width', diagram.width, tt('frame.width'), 'dg')}${number('height', diagram.height, tt('frame.height'), 'dg')}</div>
        ${textarea('note', diagram.note, tt('arch.diagram-note'), tt('arch.diagram-note-placeholder'), 4, 'dg')}
        <div class="tk-arch__use">
          <p class="tk-eyebrow">${esc(tt('wireframes.use'))}</p>
          <p class="tk-text-secondary">${esc(tt('arch.use-hint'))}</p>
          <code class="tk-mono tk-arch__command">npm run diagrams -- ${esc(diagram.id)}</code>
          <p class="tk-text-secondary">${esc(tt('arch.embed-hint'))}</p>
          <code class="tk-mono tk-arch__command" data-embed>${esc(embed)}</code>
          ${button({ label: tt('arch.copy'), icon: 'copy', variant: 'ghost', size: 'sm', attrs: 'data-copy-embed' })}
          <a class="tk-arch__image" href="/architecture/diagrams/${esc(diagram.id)}.svg" target="_blank" rel="noopener">${icon('external', 'sm')}<span>${esc(tt('wireframes.open-image'))}</span></a>
          ${dirty() ? badge(tt('wireframes.image-after-save'), 'warning') : ''}
        </div>
        <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.place'))}</span><input class="tk-input tk-input--sm tk-mono" data-place value="${esc(diagram.id)}"><span class="tk-text-muted tk-arch__hint">${esc(tt('docs.place-hint'))}</span></label>
        <div class="tk-arch__row">${button({ label: tt('docs.move'), icon: 'folder', variant: 'ghost', size: 'sm', attrs: 'data-move' })}${button({ label: tt('arch.delete'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete' })}</div>
      </div></section>`;
  }
}

function renderAll() {
  renderSide();
  renderBar();
  renderCanvas();
  renderInspector();
  if (!documents?.isOpen()) document.title = diagram ? `${diagram.title} · ${tt('nav.architecture')}` : tt('nav.architecture');
}

// -- pointer: draw a shape, link two elements, select, move (a zone with what it holds), resize
let gesture: Gesture | null = null;
const pointOf = (event: PointerEvent) => {
  const box = $('.tk-arch__board')!.getBoundingClientRect();
  return { x: (event.clientX - box.left) / zoom, y: (event.clientY - box.top) / zoom };
};
const nodeAt = (target: Element) => target.closest?.<HTMLElement>('[data-node]')?.dataset.node ?? null;

$('.tk-arch__canvas')!.addEventListener('pointerdown', (event) => {
  const board = (event.target as Element).closest('.tk-arch__board');
  if (!board || event.button !== 0) return;
  event.preventDefault();
  try {
    board.setPointerCapture(event.pointerId);
  } catch {
    // a pointer that cannot be captured still works while it stays over the page
  }
  const point = pointOf(event);
  if (tool.startsWith('shape:')) {
    gesture = { kind: 'draw', shape: tool.slice(6), from: { x: snap(point.x), y: snap(point.y) }, to: point };
    return;
  }
  if (tool === 'link') {
    const from = nodeAt(event.target as Element);
    if (from) gesture = { kind: 'link', from };
    return;
  }
  const handle = (event.target as Element).closest<HTMLElement>('[data-handle]');
  const item = current();
  if (handle && selected?.kind === 'node') {
    gesture = { kind: 'resize', corner: handle.dataset.handle!, start: point, origin: { ...item as DiagramNode }, before: JSON.stringify(diagram) };
    return;
  }
  const hitLink = (event.target as Element).closest<HTMLElement>('[data-link]')?.dataset.link;
  const hitNode = nodeAt(event.target as Element);
  if (hitNode) {
    selected = { kind: 'node', id: hitNode };
    const moving = node(hitNode)!;
    // a zone takes along what it holds
    const held = shapes.get(moving.shape)?.zone ? diagram!.nodes.filter((other) => other !== moving && other.x >= moving.x && other.y >= moving.y && other.x + other.w <= moving.x + moving.w && other.y + other.h <= moving.y + moving.h) : [];
    gesture = { kind: 'move', start: point, origins: [moving, ...held].map((entry) => ({ id: entry.id, x: entry.x, y: entry.y })), before: JSON.stringify(diagram) };
  } else if (hitLink) selected = { kind: 'link', id: hitLink };
  else selected = null;
  renderCanvas();
  renderInspector();
});

$('.tk-arch__canvas')!.addEventListener('pointermove', (event) => {
  if (!gesture) return;
  const point = pointOf(event);
  if (gesture.kind === 'draw') {
    gesture.to = point;
    // an SVG element has no `hidden` property: set as before. setAttribute writes a number as its text
    const draft = $('.tk-arch__draft') as object as SVGElement & { hidden: boolean };
    Object.entries({ x: Math.min(gesture.from.x, snap(point.x)), y: Math.min(gesture.from.y, snap(point.y)), width: Math.abs(snap(point.x) - gesture.from.x), height: Math.abs(snap(point.y) - gesture.from.y) }).forEach(([name, value]) => draft.setAttribute(name, value as unknown as string));
    draft.hidden = false;
    return;
  }
  if (gesture.kind === 'link') {
    const from = node(gesture.from)!;
    const ink = $('.tk-arch__ink') as object as SVGElement & { hidden: boolean };
    Object.entries({ x1: from.x + from.w / 2, y1: from.y + from.h / 2, x2: point.x, y2: point.y }).forEach(([name, value]) => ink.setAttribute(name, value as unknown as string));
    ink.hidden = false;
    return;
  }
  const dx = point.x - gesture.start.x;
  const dy = point.y - gesture.start.y;
  if (gesture.kind === 'move') {
    for (const origin of gesture.origins) {
      const entry = node(origin.id)!;
      entry.x = Math.min(diagram!.width - entry.w, Math.max(0, snap(origin.x + dx)));
      entry.y = Math.min(diagram!.height - entry.h, Math.max(0, snap(origin.y + dy)));
    }
  } else {
    const item = current() as DiagramNode;
    const { origin, corner } = gesture;
    const left = corner.includes('w') ? Math.min(origin.x + origin.w - GRID, Math.max(0, snap(origin.x + dx))) : origin.x;
    const top = corner.includes('n') ? Math.min(origin.y + origin.h - GRID, Math.max(0, snap(origin.y + dy))) : origin.y;
    const right = corner.includes('e') ? Math.max(origin.x + GRID, Math.min(diagram!.width, snap(origin.x + origin.w + dx))) : origin.x + origin.w;
    const bottom = corner.includes('s') ? Math.max(origin.y + GRID, Math.min(diagram!.height, snap(origin.y + origin.h + dy))) : origin.y + origin.h;
    Object.assign(item, { x: left, y: top, w: right - left, h: bottom - top });
  }
  gesture.moved = true;
  renderCanvas();
});

addEventListener('pointerup', (event) => {
  if (!gesture) return;
  const done = gesture;
  gesture = null;
  if (done.kind === 'draw') {
    const [x1, y1, x2, y2] = [done.from.x, done.from.y, snap(done.to.x), snap(done.to.y)];
    const small = Math.abs(x2 - x1) < GRID * 2 && Math.abs(y2 - y1) < GRID * 2;
    const [w, h] = small ? sizeOf(done.shape) : [Math.max(GRID * 2, Math.abs(x2 - x1)), Math.max(GRID * 2, Math.abs(y2 - y1))];
    const id = nextId('n', diagram!.nodes);
    change(() => diagram!.nodes.push({ id, shape: done.shape, x: Math.min(x1, x2), y: Math.min(y1, y2), w, h, label: '', note: '', color: 'default' }));
    selected = { kind: 'node', id };
    tool = 'select';
    renderAll();
    $('.tk-arch__inspector [data-field="label"]')?.focus();
    return;
  }
  if (done.kind === 'link') {
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const to = target && nodeAt(target);
    if (to && to !== done.from) {
      const id = nextId('l', diagram!.links);
      change(() => diagram!.links.push({ id, from: done.from, to, label: '', note: '', style: 'solid', arrow: 'end' }));
      selected = { kind: 'link', id };
      renderAll();
      $('.tk-arch__inspector [data-field="label"]')?.focus();
    } else renderCanvas();
    return;
  }
  if (done.moved) {
    undo.push(done.before);
    redo.length = 0;
    renderBar();
    renderInspector();
  }
});

// -- clicks
document.addEventListener('click', async (event) => {
  const target = event.target as Element;
  const opener = target.closest<HTMLElement>('[data-open]');
  if (opener) {
    event.preventDefault();
    return open(opener.dataset.open!);
  }
  if (target.closest('[data-new]')) return create();
  if (target.closest('[data-save]')) return save();
  if (target.closest('[data-undo]')) return step(undo, redo);
  if (target.closest('[data-redo]')) return step(redo, undo);
  if (target.closest('[data-delete]')) return remove();
  if (target.closest('[data-move]')) return move();
  if (target.closest('[data-copy-embed]')) {
    await navigator.clipboard?.writeText($('[data-embed]')!.textContent).catch(() => null);
    return toast(tt('arch.copied'), { tone: 'info' });
  }
  const pick = target.closest<HTMLElement>('[data-tool]');
  if (pick && pick.matches('button')) {
    tool = pick.dataset.tool!;
    renderBar();
    return renderCanvas();
  }
  const zoomButton = target.closest<HTMLElement>('[data-zoom]');
  if (zoomButton) {
    const direction = Number(zoomButton.dataset.zoom);
    fitted = direction === 0;
    zoom = fitted ? fitZoom() : Math.min(4, Math.max(0.1, zoom * (direction > 0 ? 1.25 : 0.8)));
    renderBar();
    return renderCanvas();
  }
  // Reverse is a link's button, the colors and the order a node's
  const item = current() as (DiagramNode & DiagramLink) | null;
  if (!item) return;
  if (target.closest('[data-delete-selected]')) return deleteSelected();
  if (target.closest('[data-duplicate]')) return duplicate();
  if (target.closest('[data-reverse]')) return change(() => ([item.from, item.to] = [item.to, item.from]));
  const color = target.closest<HTMLElement>('[data-color]')?.dataset.color;
  if (color) return change(() => (item.color = color as Color));
  const order = target.closest<HTMLElement>('[data-order]')?.dataset.order;
  if (order) change(() => {
    const others = diagram!.nodes.filter((entry) => entry.id !== item.id);
    diagram!.nodes = order === 'front' ? [...others, item] : [item, ...others];
  });
});

function deleteSelected() {
  const { kind, id } = selected!;
  selected = null;
  change(() => {
    if (kind === 'link') diagram!.links = diagram!.links.filter((entry) => entry.id !== id);
    else {
      diagram!.nodes = diagram!.nodes.filter((entry) => entry.id !== id);
      diagram!.links = diagram!.links.filter((entry) => entry.from !== id && entry.to !== id);
    }
  });
}

function duplicate() {
  if (selected?.kind !== 'node') return;
  const item = current() as DiagramNode;
  const id = nextId('n', diagram!.nodes);
  change(() => diagram!.nodes.push({ ...item, id, x: item.x + GRID * 3, y: item.y + GRID * 3 }));
  selected = { kind: 'node', id };
  renderCanvas();
  renderInspector();
}

// -- the inspector's fields: a text changes as it is typed, the rest when set
$('.tk-arch__inspector')!.addEventListener('input', (event) => {
  const field = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (!field.matches('textarea, input[data-dg="title"]')) return;
  const key = field.dataset.field ?? field.dataset.dg;
  const owner = field.dataset.field ? current() : diagram;
  if (!owner) return;
  if (!field.dataset.typing) {
    field.dataset.typing = '1';
    undo.push(JSON.stringify(diagram));
    redo.length = 0;
  }
  // data-field and data-dg name a text of what they edit
  (owner as object as Record<string, unknown>)[key!] = field.value;
  renderCanvas();
  renderBar();
});
$('.tk-arch__inspector')!.addEventListener('change', (event) => {
  const field = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  delete field.dataset.typing;
  const item = current();
  if (field.matches('select[data-field]') && item) return change(() => ((item as object as Record<string, unknown>)[field.dataset.field!] = field.value));
  if (field.matches('input[type="number"][data-field]') && item) return change(() => ((item as object as Record<string, unknown>)[field.dataset.field!] = Number(field.value)));
  if (field.matches('input[type="number"][data-dg]')) return change(() => ((diagram as object as Record<string, unknown>)[field.dataset.dg!] = Number(field.value)));
  // a typed text is already in its field: the inspector is not drawn again (it may be leaving the page)
  if (field.matches('textarea, input[data-dg="title"]')) {
    diagram = normalize(diagram, null, new Date().toISOString().slice(0, 10));
    renderSide();
    renderBar();
    renderCanvas();
  }
});

// -- keys
addEventListener('keydown', (event) => {
  if (!diagram || documents?.isOpen() || document.querySelector('.tk-dialog-backdrop')) return;
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  if (command && key === 's') {
    event.preventDefault();
    return dirty() && save();
  }
  if ((event.target as Element).closest?.('input, textarea, select')) return;
  if (command && key === 'z') {
    event.preventDefault();
    return event.shiftKey ? step(redo, undo) : step(undo, redo);
  }
  if (command && key === 'y') {
    event.preventDefault();
    return step(redo, undo);
  }
  if (command && key === 'd') {
    event.preventDefault();
    return duplicate();
  }
  if (command || event.altKey) return;
  if (key === 'v' || key === 'k') {
    tool = key === 'v' ? 'select' : 'link';
    renderBar();
    return renderCanvas();
  }
  if (key === 'escape') {
    tool = 'select';
    selected = null;
    return renderAll();
  }
  if (!selected) return;
  if (key === 'delete' || key === 'backspace') {
    event.preventDefault();
    return deleteSelected();
  }
  // another key gives none
  const move = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number] | undefined>)[key];
  if (move && selected.kind === 'node') {
    event.preventDefault();
    const distance = event.shiftKey ? GRID : 1;
    const item = current() as DiagramNode;
    change(() => {
      item.x += move[0] * distance;
      item.y += move[1] * distance;
    });
  }
});

addEventListener('beforeunload', (event) => (dirty() || documents?.dirty()) && event.preventDefault());
let lastArea = '';
new ResizeObserver(([entry]) => {
  // an observer of one element is told of one entry
  const area = `${Math.round(entry!.contentRect.width)}x${Math.round(entry!.contentRect.height)}`;
  if (area === lastArea) return;
  lastArea = area;
  if (diagram && fitted && !documents?.isOpen()) {
    renderCanvas();
    renderBar();
  }
}).observe($('.tk-tool-shell__main')!);

// The sidebar holds two lists: the diagrams, then the architecture documents (opened in the same main area)
$('.tk-arch__side')!.innerHTML = '<div class="tk-arch__diagrams"></div><div class="tk-arch__documents"></div>';
// The folders of the list: New folder, rename, delete, drag a diagram or a folder onto a folder (lib/folders.ts)
startFolders($('.tk-arch__diagrams')!, {
  area: 'diagrams',
  onNew: (folder) => create(folder),
  beforeMove: async (id) => id === diagram?.id && dirty() && save(),
  onChanged: async ({ from, to, folder }) => {
    list = await fetch('/__diagrams').then((answer): Promise<DiagramRow[]> => answer.json());
    folders = await listFolders('diagrams');
    const openId = diagram?.id;
    const followed = openId && from && (folder ? openId.startsWith(`${from}/`) : openId === from) ? (folder ? to + openId.slice(from.length) : to) : null;
    if (!followed) return renderSide();
    saved = JSON.stringify(diagram);
    await open(followed);
  },
});
documents = await startDocuments({
  root: 'architecture/docs',
  list: $('.tk-arch__documents')!,
  main: $('.tk-arch__canvas')!,
  bar: $('.tk-arch__bar')!,
  inspector: $('.tk-arch__inspector')!,
  title: tt('arch.documents'),
  onOpen: async () => {
    if (dirty() && !(await confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt('arch.leave.body'))}</p>`, action: tt('wireframes.leave.confirm') }))) return false;
    saved = JSON.stringify(diagram);
    diagram = null;
    const url = new URL(location.href);
    url.searchParams.delete('diagram');
    history.replaceState(null, '', url);
    renderSide();
    return true;
  },
});

startShell();
translateTooling();
if (params.get('doc')) await documents.open(params.get('doc')!);
else await open(params.get('diagram') ?? list[0]?.id ?? null);
