// Wireframes (/wireframes/): the owner draws a screen as simple blocks and says what each part is, for an agent to build the
// real design from it. Tools: Select (V), Box (B), Heading (H), Text (T), Button (U), Input (I), Image (G), List (L),
// Icon (O), Line (R), Note (N): drag on the board to draw (a click gives the usual size). Pen (P): draw freehand; with
// "Recognise shapes" on, a stroke that looks like a rectangle becomes a box, a straight one a line, a round one an icon,
// anything else stays a freehand sketch; both are then edited like any element (the type can be changed in the inspector). Select: click, drag to move,
// the corner handles to resize, arrows to nudge (Shift: 8 px), Delete, Ctrl D to duplicate, Ctrl Z / Ctrl Y, Ctrl S to save.
// Everything snaps to an 8 px grid. The inspector edits the selected element (its text, the owner's note, its place) or,
// with nothing selected, the wireframe (title, page, size, the note about the whole screen).
// Saved through PUT /__wireframes (tools/app/wireframes/) as content/wireframes/<id>.json and its image <id>.svg.
// The `!`: an element asked for is in the markup of index.html or in what was just drawn (the board, the fields); a
// wireframe is open where its own controls act, and the selection names one of its elements; a data-* attribute read is
// the one just matched; a tool has its key; a gesture has its element as long as no key removes it or changes the tool
// during the gesture, which the code does not check.
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { badge, button, confirmDialog, esc, icon, promptDialog, toast } from '/lib/ui.js';
import { config, startShell } from '/lib/shell.js';
import { DEFAULT_SIZE, SIZES, TYPES, normalize, numbered, renderElement, strokeToElement } from '/lib/wireframe.js';
import { askTitleAndFolder, cleanId, folderHeadHtml, folderOf, folderTreeHtml, listFolders, startFolders } from '/lib/folders.js';
import type { ElementType, Point, RawWireframe, Wireframe, WireframeElement } from '/lib/core/wireframe.js';
import type { MoveWireframeInput, WireframeId, WireframeRow } from '../tools/app/wireframes/use-cases.mjs';

interface Position {
  x: number;
  y: number;
}
/** What the pointer is doing on the board since it was pressed. */
type Gesture = { moved?: boolean } & (
  | { kind: 'pen'; points: Point[] }
  | { kind: 'draw'; from: Position; to: Position }
  | { kind: 'resize'; corner: string; start: Position; origin: WireframeElement; before: string }
  | { kind: 'move'; start: Position; origin: WireframeElement; before: string }
);

const GRID = 8;
const KEYS: Record<string, string> = { v: 'select', p: 'pen', b: 'box', h: 'heading', t: 'text', u: 'button', i: 'input', g: 'image', l: 'list', o: 'icon', r: 'line', n: 'note' };
const TOOL_ICONS: Record<string, string> = { select: 'cursor', pen: 'edit', box: 'frame', heading: 'page', text: 'spec', button: 'plus', input: 'search', image: 'eye', list: 'layers', icon: 'dot', line: 'minus', note: 'comment' };
const DRAWN = TYPES.filter((type) => type !== 'sketch'); // the types drawn as a box (a sketch comes from the pen)
let recognise = localStorage.getItem('design.wireframe-recognise') !== 'off';
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const snap = (value: number) => Math.round(value / GRID) * GRID;
const params = new URLSearchParams(location.search);

let list = await fetch('/__wireframes').then((response): Promise<WireframeRow[]> | WireframeRow[] => (response.ok ? response.json() : []), (): WireframeRow[] => []);
let folders = await listFolders('wireframes');
let wireframe: Wireframe | null = null;
let saved = '';
let selected: string | null = null;
let tool = 'select';
let zoom = 1;
let fitted = true;
const undo: string[] = [];
const redo: string[] = [];

const dirty = () => wireframe && JSON.stringify(wireframe) !== saved;
const current = () => wireframe?.elements.find((element) => element.id === selected) ?? null;

// -- loading and saving
async function open(id: string | null) {
  if (dirty() && !(await confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt('wireframes.leave.body'))}</p>`, action: tt('wireframes.leave.confirm') }))) return;
  wireframe = id ? await fetch(`/__wireframes?id=${encodeURIComponent(id)}`).then((response): Promise<Wireframe> | null => (response.ok ? response.json() : null)) : null;
  saved = JSON.stringify(wireframe);
  selected = null;
  undo.length = 0;
  redo.length = 0;
  fitted = true;
  const url = new URL(location.href);
  if (wireframe) url.searchParams.set('id', wireframe.id);
  else url.searchParams.delete('id');
  history.replaceState(null, '', url);
  renderAll();
}

async function save() {
  if (!wireframe) return;
  const response = await fetch('/__wireframes', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wireframe } satisfies { wireframe: Wireframe }) });
  if (!response.ok) return toast(tt('wireframes.not-saved', { error: await response.text() }), { tone: 'danger' });
  wireframe = await (response.json() as Promise<Wireframe>);
  saved = JSON.stringify(wireframe);
  list = await fetch('/__wireframes').then((answer): Promise<WireframeRow[]> => answer.json());
  // the field being typed in keeps the focus and the caret (Ctrl S while typing)
  const typing = document.activeElement?.closest?.<HTMLInputElement | HTMLTextAreaElement>('.tk-wireframes__inspector [data-wf], .tk-wireframes__inspector [data-field]');
  const again = typing && `[data-${typing.dataset.wf ? 'wf' : 'field'}="${typing.dataset.wf ?? typing.dataset.field}"]` as const;
  const caret = typing && 'selectionStart' in typing ? [typing.selectionStart, typing.selectionEnd] as const : null;
  renderAll();
  // a select has no setSelectionRange: tested below
  const field = again && $(`.tk-wireframes__inspector ${again}`) as HTMLInputElement | null;
  field?.focus();
  if (field && caret && field.setSelectionRange) field.setSelectionRange(...caret);
  toast(tt('wireframes.saved', { files: `wireframes/${wireframe.id}.json, wireframes/${wireframe.id}.svg` }));
}

// Every change goes through here: the state before it can be taken back (Ctrl Z)
function change(apply: () => unknown) {
  undo.push(JSON.stringify(wireframe));
  if (undo.length > 100) undo.shift();
  redo.length = 0;
  apply();
  wireframe = normalize(wireframe, new Date().toISOString().slice(0, 10));
  renderCanvas();
  renderInspector();
  renderBar();
}

function step(from: string[], to: string[]) {
  if (!from.length) return;
  to.push(JSON.stringify(wireframe));
  wireframe = JSON.parse(from.pop()!) as Wireframe;
  if (!current()) selected = null;
  renderAll();
}

const slug = (title: string) => title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wireframe';

async function create(inFolder?: string) {
  const asked = await askTitleAndFolder({ heading: tt('wireframes.new'), action: tt('wireframes.create'), folders, folder: inFolder ?? (wireframe ? folderOf(wireframe.id) : '') });
  if (!asked) return;
  const { title } = asked;
  const base = `${asked.folder ? `${asked.folder}/` : ''}${asked.slug}`;
  let id = base;
  for (let n = 2; list.some((item) => item.id === id); n += 1) id = `${base}-${n}`;
  const [width, height] = SIZES[config.platform === 'mobile' ? 'phone' : 'desktop'];
  const page = config.pages.find((item) => item.id === asked.slug)?.id ?? null;
  const response = await fetch('/__wireframes', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wireframe: { id, title, page, width, height, note: '', elements: [] } } satisfies { wireframe: RawWireframe }) });
  if (!response.ok) return toast(tt('wireframes.not-saved', { error: await response.text() }), { tone: 'danger' });
  list = await fetch('/__wireframes').then((answer): Promise<WireframeRow[]> => answer.json());
  saved = '';
  wireframe = null;
  await open(id);
}

// Moves or renames the wireframe: its id holds its folders (mobile/onboarding/sign-in)
async function move() {
  const to = cleanId(($('[data-place]') as HTMLInputElement).value);
  if (!to || to === wireframe!.id) return;
  if (dirty()) await save();
  const response = await fetch('/__wireframes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: wireframe!.id, to } satisfies MoveWireframeInput) });
  if (!response.ok) return toast(tt('wireframes.not-saved', { error: await response.text() }), { tone: 'danger' });
  list = await fetch('/__wireframes').then((answer): Promise<WireframeRow[]> => answer.json());
  saved = JSON.stringify(wireframe);
  await open(to);
  toast(tt('docs.moved', { path: `ui/wireframes/${to}` }), { tone: 'info' });
}

async function remove() {
  if (!(await confirmDialog({ heading: tt('wireframes.delete.heading'), body: `<p>${esc(tt('wireframes.delete.body', { id: wireframe!.id }))}</p>`, action: tt('wireframes.delete.confirm'), tone: 'danger' }))) return;
  await fetch('/__wireframes', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: wireframe!.id } satisfies WireframeId) });
  list = await fetch('/__wireframes').then((answer): Promise<WireframeRow[]> => answer.json());
  saved = JSON.stringify(wireframe);
  await open(list[0]?.id ?? null);
  toast(tt('wireframes.deleted'), { tone: 'info' });
}

// -- the sidebar: every wireframe, New
function renderSide() {
  const side = $('.tk-wireframes__side')!;
  side.innerHTML = `
    ${folderHeadHtml({ area: 'wireframes', title: tt('wireframes.list'), newItem: tt('wireframes.new') })}
    ${list.length || folders.length ? folderTreeHtml({ area: 'wireframes', items: list, folders, idOf: (item) => item.id, listClass: 'tk-wireframes__list', newItem: tt('wireframes.new'), row: (item) => `<li><a class="tk-wireframes__item" href="?id=${esc(item.id)}" data-open="${esc(item.id)}"${item.id === wireframe?.id ? ' aria-current="true"' : ''}>${icon('wireframe', 'sm')}<span class="tk-wireframes__item-name">${esc(item.title)}</span>${item.notes ? `<span class="tk-wireframes__count" title="${esc(tt('wireframes.notes-count', { n: item.notes }))}">${item.notes}</span>` : ''}</a></li>` }) : `<p class="tk-text-muted tk-wireframes__none">${esc(tt('wireframes.none'))}</p>`}
    ${button({ label: tt('wireframes.new'), icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-new' })}`;
  // the folders made elsewhere (a new item in a new folder, an agent) show at the next drawing
  listFolders('wireframes').then((fresh) => {
    if (JSON.stringify(fresh) === JSON.stringify(folders)) return;
    folders = fresh;
    renderSide();
  });
}

// The folders of the list: New folder, rename, delete, drag a wireframe or a folder onto a folder (lib/folders.ts)
startFolders($('.tk-wireframes__side')!, {
  area: 'wireframes',
  onNew: (folder) => create(folder),
  beforeMove: async (id) => id === wireframe?.id && dirty() && save(),
  onChanged: async ({ from, to, folder }) => {
    list = await fetch('/__wireframes').then((answer): Promise<WireframeRow[]> => answer.json());
    folders = await listFolders('wireframes');
    const openId = wireframe?.id;
    const followed = openId && from && (folder ? openId.startsWith(`${from}/`) : openId === from) ? (folder ? to + openId.slice(from.length) : to) : null;
    if (!followed) return renderSide();
    saved = JSON.stringify(wireframe);
    await open(followed);
  },
});

// -- the bar: the tools, the zoom, Undo, Redo, Save
function renderBar() {
  const tools = ['select', 'pen', ...DRAWN];
  const keyOf = (name: string) => Object.keys(KEYS).find((key) => KEYS[key] === name)!.toUpperCase();
  $('.tk-wireframes__bar')!.innerHTML = wireframe ? `
    <div class="tk-wireframes__tools" role="toolbar" aria-label="${esc(tt('wireframes.tools'))}">${tools.map((name) => `<button type="button" class="tk-wireframes__tool" data-tool="${name}" aria-pressed="${tool === name}" title="${esc(tt(`wireframes.tool.${name}`))} (${keyOf(name)})" aria-label="${esc(tt(`wireframes.tool.${name}`))}">${icon(TOOL_ICONS[name]!)}<span class="tk-wireframes__tool-label">${esc(tt(`wireframes.tool.${name}`))}</span></button>${name === 'pen' ? `<label class="tk-wireframes__recognise" title="${esc(tt('wireframes.recognise.hint'))}"><input type="checkbox" data-recognise${recognise ? ' checked' : ''}><span>${esc(tt('wireframes.recognise'))}</span></label>` : ''}`).join('')}</div>
    <div class="tk-wireframes__actions">
      ${button({ label: tt('wireframes.undo'), icon: 'undo', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-undo${undo.length ? '' : ' disabled'}` })}
      ${button({ label: tt('wireframes.redo'), icon: 'reopen', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-redo${redo.length ? '' : ' disabled'}` })}
      ${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}
      <output class="tk-mono tk-text-secondary tk-wireframes__zoom">${Math.round(zoom * 100)}%</output>
      ${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}
      ${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}
      ${dirty() ? `<span class="tk-text-muted tk-wireframes__state">${esc(tt('wireframes.unsaved'))}</span>` : ''}
      ${button({ label: tt('common.save'), icon: 'check', variant: 'primary', size: 'sm', shortcut: 'Ctrl S', attrs: `data-save${dirty() ? '' : ' disabled'}` })}
    </div>` : '';
}

// -- the board: the artboard on an 8 px grid, the elements as the image shows them, the selection and its handles
function renderCanvas() {
  const canvas = $('.tk-wireframes__canvas')!;
  if (!wireframe) {
    canvas.innerHTML = `<div class="tk-empty-state tk-wireframes__empty"><span class="tk-empty-state__icon">${icon('wireframe', 'lg')}</span><h2>${esc(tt('wireframes.empty.title'))}</h2><p class="tk-text-secondary">${esc(tt('wireframes.empty.hint'))}</p>${button({ label: tt('wireframes.new'), icon: 'plus', variant: 'primary', attrs: 'data-new' })}</div>`;
    return;
  }
  if (fitted) zoom = fitZoom();
  const { width, height } = wireframe;
  const marks = new Map(numbered(wireframe).map(({ number, element }) => [element.id, number]));
  const element = current();
  const handles = element ? ['nw', 'ne', 'sw', 'se'].map((corner) => {
    const x = corner.includes('w') ? element.x : element.x + element.w;
    const y = corner.includes('n') ? element.y : element.y + element.h;
    return `<rect class="tk-wireframes__handle" data-handle="${corner}" x="${x - 5 / zoom}" y="${y - 5 / zoom}" width="${10 / zoom}" height="${10 / zoom}"/>`;
  }).join('') : '';
  canvas.innerHTML = `<div class="tk-wireframes__stage" style="width:${Math.round(width * zoom)}px;height:${Math.round(height * zoom)}px">
    <svg class="tk-wireframes__board" data-tool="${tool}" viewBox="0 0 ${width} ${height}" width="${Math.round(width * zoom)}" height="${Math.round(height * zoom)}" role="img" aria-label="${esc(wireframe.title)}">
      <defs><pattern id="tk-wf-grid" width="${GRID}" height="${GRID}" patternUnits="userSpaceOnUse"><path d="M${GRID} 0H0V${GRID}" fill="none" stroke="#e7e9ee" stroke-width="${0.5 / zoom}"/></pattern></defs>
      <rect width="${width}" height="${height}" fill="#ffffff"/><rect width="${width}" height="${height}" fill="url(#tk-wf-grid)" data-board/>
      ${wireframe.elements.map((item) => `<g class="tk-wireframes__element" data-id="${item.id}">${renderElement(item)}<rect class="tk-wireframes__hit" x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}"/></g>`).join('')}
      ${[...marks].map(([id, number]) => {
        // `!`: a mark is on an element of the wireframe
        const item = wireframe!.elements.find((candidate) => candidate.id === id)!;
        const [cx, cy] = item.type === 'note' ? [item.x, item.y] : [Math.min(width - 10, item.x + item.w), Math.max(10, item.y)];
        return `<g class="tk-wireframes__mark"><circle cx="${cx}" cy="${cy}" r="${10}" fill="#6d4aff"/><text x="${cx}" y="${cy + 4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui, sans-serif">${number}</text></g>`;
      }).join('')}
      ${element ? `<rect class="tk-wireframes__selection" x="${element.x}" y="${element.y}" width="${element.w}" height="${element.h}" stroke-width="${2 / zoom}"/>${handles}` : ''}
      <rect class="tk-wireframes__draft" hidden stroke-width="${1.5 / zoom}"/>
      <polyline class="tk-wireframes__ink" hidden points="" stroke-width="2"/>
    </svg></div>`;
}

function fitZoom() {
  const area = $('.tk-tool-shell__main')!.getBoundingClientRect();
  return Math.max(0.1, Math.min(1.5, (area.width - 64) / wireframe!.width, (area.height - 64) / wireframe!.height));
}

// -- the inspector: the selected element, else the wireframe
function renderInspector() {
  const panel = $('.tk-wireframes__inspector')!;
  if (!wireframe) return (panel.innerHTML = '');
  const element = current();
  const number = (name: string, value: number, label: string) => `<label class="tk-field tk-wireframes__number"><span class="tk-field__label">${esc(label)}</span><input class="tk-input tk-input--sm tk-mono" type="number" step="${GRID}" data-field="${name}" value="${value}"></label>`;
  if (element) {
    panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('wireframes.element'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('wireframes.element'))}</p><h2 class="tk-panel__heading">${esc(tt(`wireframes.tool.${element.type}`))} <span class="tk-mono tk-text-muted">${element.id}</span></h2></div></header>
      <div class="tk-panel__body tk-wireframes__form">
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.type'))}</span><select class="tk-input tk-input--sm" data-field="type">${(element.type === 'sketch' ? TYPES : DRAWN).map((type) => `<option value="${type}"${type === element.type ? ' selected' : ''}>${esc(tt(`wireframes.tool.${type}`))}</option>`).join('')}</select></label>
        ${element.type === 'sketch' ? `<p class="tk-text-muted tk-wireframes__hint">${esc(tt('wireframes.sketch-hint'))}</p>` : `<label class="tk-field"><span class="tk-field__label">${esc(tt(element.type === 'note' ? 'wireframes.note-text' : 'wireframes.text'))}</span><textarea class="tk-input tk-wireframes__textarea" rows="${element.type === 'list' ? 4 : 2}" data-field="text">${esc(element.text)}</textarea>${element.type === 'list' ? `<span class="tk-text-muted tk-wireframes__hint">${esc(tt('wireframes.list-hint'))}</span>` : ''}</label>`}
        ${element.type === 'note' ? '' : `<label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.note'))}</span><textarea class="tk-input tk-wireframes__textarea" rows="3" data-field="note" placeholder="${esc(tt('wireframes.note-placeholder'))}">${esc(element.note)}</textarea></label>`}
        <div class="tk-wireframes__grid">${number('x', element.x, 'X')}${number('y', element.y, 'Y')}${number('w', element.w, tt('frame.width'))}${number('h', element.h, tt('frame.height'))}</div>
        <div class="tk-wireframes__row">
          ${button({ label: tt('wireframes.front'), variant: 'ghost', size: 'sm', attrs: 'data-order="front"' })}
          ${button({ label: tt('wireframes.back'), variant: 'ghost', size: 'sm', attrs: 'data-order="back"' })}
          ${button({ label: tt('wireframes.duplicate'), icon: 'copy', variant: 'ghost', size: 'sm', attrs: 'data-duplicate' })}
          ${button({ label: tt('wireframes.delete-element'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete-element' })}
        </div>
      </div></section>`;
  } else {
    const preset = Object.entries(SIZES).find(([, size]) => size[0] === wireframe!.width && size[1] === wireframe!.height)?.[0] ?? 'custom';
    panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('wireframes.settings'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('wireframes.settings'))}</p><h2 class="tk-panel__heading">${esc(wireframe.title)}</h2></div></header>
      <div class="tk-panel__body tk-wireframes__form">
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.title'))}</span><input class="tk-input tk-input--sm" data-wf="title" value="${esc(wireframe.title)}"></label>
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.page'))}</span><input class="tk-input tk-input--sm tk-mono" data-wf="page" list="tk-wf-pages" value="${esc(wireframe.page ?? '')}" placeholder="${esc(tt('wireframes.page-placeholder'))}"><datalist id="tk-wf-pages">${config.pages.map((page) => `<option value="${esc(page.id)}">${esc(page.title)}</option>`).join('')}</datalist><span class="tk-text-muted tk-wireframes__hint">${esc(tt('wireframes.page-hint'))}</span></label>
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.size'))}</span><select class="tk-input tk-input--sm" data-wf="preset">${[...Object.keys(SIZES), 'custom'].map((name) => `<option value="${name}"${name === preset ? ' selected' : ''}>${esc(tt(`wireframes.size.${name}`))}${SIZES[name as keyof typeof SIZES] ? ` · ${SIZES[name as keyof typeof SIZES].join(' × ')}` : ''}</option>`).join('')}</select></label>
        <div class="tk-wireframes__grid">${number('width', wireframe.width, tt('frame.width')).replace('data-field', 'data-wf')}${number('height', wireframe.height, tt('frame.height')).replace('data-field', 'data-wf')}</div>
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.screen-note'))}</span><textarea class="tk-input tk-wireframes__textarea" rows="4" data-wf="note" placeholder="${esc(tt('wireframes.screen-note-placeholder'))}">${esc(wireframe.note)}</textarea></label>
        <div class="tk-wireframes__use">
          <p class="tk-eyebrow">${esc(tt('wireframes.use'))}</p>
          <p class="tk-text-secondary">${esc(tt('wireframes.use-hint'))}</p>
          <code class="tk-mono tk-wireframes__command">npm run wireframes -- ${esc(wireframe.id)}</code>
          <a class="tk-wireframes__image" href="/wireframes/${esc(wireframe.id)}.svg" target="_blank" rel="noopener">${icon('external', 'sm')}<span>${esc(tt('wireframes.open-image'))}</span></a>
          ${dirty() ? badge(tt('wireframes.image-after-save'), 'warning') : ''}
        </div>
        <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.place'))}</span><input class="tk-input tk-input--sm tk-mono" data-place value="${esc(wireframe.id)}"><span class="tk-text-muted tk-wireframes__hint">${esc(tt('docs.place-hint'))}</span></label>
        <div class="tk-wireframes__row">${button({ label: tt('docs.move'), icon: 'folder', variant: 'ghost', size: 'sm', attrs: 'data-move' })}${button({ label: tt('wireframes.delete'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete' })}</div>
      </div></section>`;
  }
}

function renderAll() {
  renderSide();
  renderBar();
  renderCanvas();
  renderInspector();
  document.title = wireframe ? `${wireframe.title} · ${tt('nav.wireframes')}` : tt('nav.wireframes');
}

// -- pointer: draw, select, move, resize (in board units: the pointer's place divided by the zoom)
let gesture: Gesture | null = null;
const pointOf = (event: PointerEvent) => {
  const box = $('.tk-wireframes__board')!.getBoundingClientRect();
  return { x: (event.clientX - box.left) / zoom, y: (event.clientY - box.top) / zoom };
};

$('.tk-wireframes__canvas')!.addEventListener('pointerdown', (event) => {
  const board = (event.target as Element).closest('.tk-wireframes__board');
  if (!board || event.button !== 0) return;
  event.preventDefault();
  try {
    board.setPointerCapture(event.pointerId); // the moves stay ours even off the board
  } catch {
    // a pointer that cannot be captured still draws while it stays over the page
  }
  const point = pointOf(event);
  if (tool === 'pen') {
    gesture = { kind: 'pen', points: [[point.x, point.y]] };
    return;
  }
  if (tool !== 'select') {
    gesture = { kind: 'draw', from: { x: snap(point.x), y: snap(point.y) }, to: point };
    return;
  }
  const handle = (event.target as Element).closest<HTMLElement>('[data-handle]');
  const element = current();
  if (handle && element) {
    gesture = { kind: 'resize', corner: handle.dataset.handle!, start: point, origin: { ...element }, before: JSON.stringify(wireframe) };
    return;
  }
  const hit = (event.target as Element).closest<HTMLElement>('[data-id]');
  selected = hit ? hit.dataset.id! : null;
  if (hit) gesture = { kind: 'move', start: point, origin: { ...current()! }, before: JSON.stringify(wireframe) };
  renderCanvas();
  renderInspector();
});

$('.tk-wireframes__canvas')!.addEventListener('pointermove', (event) => {
  if (!gesture) return;
  const point = pointOf(event);
  if (gesture.kind === 'pen') {
    // a stroke starts with its first point
    const last = gesture.points.at(-1)!;
    if (Math.hypot(point.x - last[0], point.y - last[1]) < 1.5 / zoom) return;
    gesture.points.push([Math.min(wireframe!.width, Math.max(0, point.x)), Math.min(wireframe!.height, Math.max(0, point.y))]);
    // an SVG element has no `hidden` property: set as before
    const ink = $('.tk-wireframes__ink') as object as SVGElement & { hidden: boolean };
    ink.setAttribute('points', gesture.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
    ink.hidden = false;
    return;
  }
  if (gesture.kind === 'draw') {
    gesture.to = point;
    const [x, y] = [Math.min(gesture.from.x, snap(point.x)), Math.min(gesture.from.y, snap(point.y))];
    const draft = $('.tk-wireframes__draft') as object as SVGElement & { hidden: boolean };
    // setAttribute writes a number as its text
    Object.entries({ x, y, width: Math.abs(snap(point.x) - gesture.from.x), height: Math.abs(snap(point.y) - gesture.from.y) }).forEach(([name, value]) => draft.setAttribute(name, value as unknown as string));
    draft.hidden = false;
    return;
  }
  const element = current()!;
  const dx = point.x - gesture.start.x;
  const dy = point.y - gesture.start.y;
  if (gesture.kind === 'move') {
    element.x = Math.min(wireframe!.width - element.w, Math.max(0, snap(gesture.origin.x + dx)));
    element.y = Math.min(wireframe!.height - element.h, Math.max(0, snap(gesture.origin.y + dy)));
  } else {
    const { origin, corner } = gesture;
    const left = corner.includes('w') ? Math.min(origin.x + origin.w - GRID, Math.max(0, snap(origin.x + dx))) : origin.x;
    const top = corner.includes('n') ? Math.min(origin.y + origin.h - GRID, Math.max(0, snap(origin.y + dy))) : origin.y;
    const right = corner.includes('e') ? Math.max(origin.x + GRID, Math.min(wireframe!.width, snap(origin.x + origin.w + dx))) : origin.x + origin.w;
    const bottom = corner.includes('s') ? Math.max(origin.y + GRID, Math.min(wireframe!.height, snap(origin.y + origin.h + dy))) : origin.y + origin.h;
    Object.assign(element, { x: left, y: top, w: right - left, h: bottom - top });
  }
  gesture.moved = true;
  renderCanvas();
});

addEventListener('pointerup', () => {
  if (!gesture) return;
  const done = gesture;
  gesture = null;
  const nextId = () => `e${Math.max(0, ...wireframe!.elements.map((element) => Number(element.id.slice(1)))) + 1}`;
  if (done.kind === 'pen') {
    const xs = done.points.map(([x]) => x);
    const ys = done.points.map(([, y]) => y);
    if (done.points.length < 2 || Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 4) return renderCanvas();
    const id = nextId();
    change(() => wireframe!.elements.push({ id, text: '', note: '', ...strokeToElement(done.points, { recognise, grid: GRID }) }));
    selected = id;
    return renderAll(); // the pen stays: the next stroke follows
  }
  if (done.kind === 'draw') {
    const [x1, y1, x2, y2] = [done.from.x, done.from.y, snap(done.to.x), snap(done.to.y)];
    const small = Math.abs(x2 - x1) < GRID * 2 && Math.abs(y2 - y1) < GRID * 2;
    // a drawing tool is an element type (Select and Pen have their own gestures), as long as no key changes the tool
    // during the gesture, which the code does not check
    const [w, h] = small ? DEFAULT_SIZE[tool as ElementType] : [Math.max(GRID, Math.abs(x2 - x1)), Math.max(GRID, Math.abs(y2 - y1))];
    const id = `e${Math.max(0, ...wireframe!.elements.map((element) => Number(element.id.slice(1)))) + 1}`;
    const type = tool as ElementType;
    change(() => wireframe!.elements.push({ id, type, x: Math.min(x1, x2), y: Math.min(y1, y2), w, h, text: '', note: '' }));
    selected = id;
    tool = 'select';
    renderAll();
    $('.tk-wireframes__inspector [data-field="text"]')?.focus();
    return;
  }
  if (done.moved) {
    undo.push(done.before);
    redo.length = 0;
    renderBar();
    renderInspector();
  }
});

$('.tk-wireframes__canvas')!.addEventListener('dblclick', (event) => {
  if ((event.target as Element).closest('[data-id]')) $('.tk-wireframes__inspector [data-field="text"]')?.focus();
});

// -- clicks of the shell's parts
document.addEventListener('click', async (event) => {
  const target = event.target as Element;
  const link = target.closest<HTMLElement>('[data-open]');
  if (link) {
    event.preventDefault();
    return open(link.dataset.open!);
  }
  if (target.closest('[data-new]')) return create();
  if (target.closest('[data-save]')) return save();
  if (target.closest('[data-undo]')) return step(undo, redo);
  if (target.closest('[data-redo]')) return step(redo, undo);
  if (target.closest('[data-delete]')) return remove();
  if (target.closest('[data-move]')) return move();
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
  const element = current();
  if (!element) return;
  if (target.closest('[data-delete-element]')) return deleteSelected();
  if (target.closest('[data-duplicate]')) return duplicate();
  const order = target.closest<HTMLElement>('[data-order]')?.dataset.order;
  if (order) {
    change(() => {
      const others = wireframe!.elements.filter((item) => item.id !== element.id);
      wireframe!.elements = order === 'front' ? [...others, element] : [element, ...others];
    });
  }
});

function deleteSelected() {
  const id = selected;
  selected = null;
  change(() => (wireframe!.elements = wireframe!.elements.filter((item) => item.id !== id)));
}

function duplicate() {
  const element = current()!;
  const id = `e${Math.max(0, ...wireframe!.elements.map((item) => Number(item.id.slice(1)))) + 1}`;
  change(() => wireframe!.elements.push({ ...element, id, x: element.x + GRID * 2, y: element.y + GRID * 2 }));
  selected = id;
  renderCanvas();
  renderInspector();
}

// -- the inspector's fields: a text changes as it is typed, a number when it is set
$('.tk-wireframes__inspector')!.addEventListener('input', (event) => {
  const field = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (field.matches('textarea[data-field], textarea[data-wf], input[data-wf="title"], input[data-wf="page"]')) {
    const key = field.dataset.field ?? field.dataset.wf;
    const owner = field.dataset.field ? current() : wireframe;
    if (!owner) return;
    if (!field.dataset.typing) {
      field.dataset.typing = '1';
      undo.push(JSON.stringify(wireframe));
      redo.length = 0;
    }
    // data-field and data-wf name a text of what they edit
    (owner as object as Record<string, unknown>)[key!] = key === 'page' ? field.value.trim() || null : field.value;
    renderCanvas();
    renderBar();
    renderSide();
  }
});
$('.tk-wireframes__inspector')!.addEventListener('change', (event) => {
  const field = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  delete field.dataset.typing;
  if (field.matches('[data-field="type"]')) return change(() => (current()!.type = field.value as ElementType));
  if (field.matches('input[type="number"][data-field]')) return change(() => ((current() as object as Record<string, unknown>)[field.dataset.field!] = Number(field.value)));
  if (field.matches('[data-wf="preset"]') && SIZES[field.value as keyof typeof SIZES]) return change(() => ([wireframe!.width, wireframe!.height] = SIZES[field.value as keyof typeof SIZES]));
  if (field.matches('input[type="number"][data-wf]')) return change(() => ((wireframe as object as Record<string, unknown>)[field.dataset.wf!] = Number(field.value)));
  // a typed text is already in its field: the inspector is not drawn again (its field may be leaving the page, a Save
  // drawing it while the field loses the focus)
  if (field.matches('[data-wf="title"], [data-wf="page"], [data-wf="note"], [data-field="text"], [data-field="note"]')) {
    wireframe = normalize(wireframe, new Date().toISOString().slice(0, 10));
    renderSide();
    renderBar();
    renderCanvas();
  }
});

// -- keys: tools, nudge, delete, duplicate, undo, redo, save (never while typing in a field, except Ctrl S)
addEventListener('keydown', (event) => {
  if (!wireframe || document.querySelector('.tk-dialog-backdrop')) return;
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
  if (command && key === 'd' && current()) {
    event.preventDefault();
    return duplicate();
  }
  if (command || event.altKey) return;
  if (KEYS[key]) {
    tool = KEYS[key];
    renderBar();
    return renderCanvas();
  }
  if (key === 'escape') {
    tool = 'select';
    selected = null;
    return renderAll();
  }
  const element = current();
  if (!element) return;
  if (key === 'delete' || key === 'backspace') {
    event.preventDefault();
    return deleteSelected();
  }
  // another key gives none
  const move = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number] | undefined>)[key];
  if (move) {
    event.preventDefault();
    const distance = event.shiftKey ? GRID : 1;
    change(() => {
      element.x += move[0] * distance;
      element.y += move[1] * distance;
    });
  }
});

$('.tk-wireframes__bar')!.addEventListener('change', (event) => {
  if (!(event.target as Element).matches('[data-recognise]')) return;
  recognise = (event.target as HTMLInputElement).checked;
  localStorage.setItem('design.wireframe-recognise', recognise ? 'on' : 'off');
});

addEventListener('beforeunload', (event) => dirty() && event.preventDefault());
// "Fit" follows the board's area (the window, the inspector going under it below 1024 px)
let lastArea = '';
new ResizeObserver(([entry]) => {
  // an observer of one element is told of one entry
  const area = `${Math.round(entry!.contentRect.width)}x${Math.round(entry!.contentRect.height)}`;
  if (area === lastArea) return;
  lastArea = area;
  if (wireframe && fitted) {
    renderCanvas();
    renderBar();
  }
}).observe($('.tk-tool-shell__main')!);

startShell();
translateTooling();
await open(params.get('id') ?? list[0]?.id ?? null);
