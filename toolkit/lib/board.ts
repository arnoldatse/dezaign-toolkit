// The board (index.html): live previews of every page and component on a canvas you move (drag) and zoom (wheel), filters
// by status, quick actions. Grouped by space (lib/spaces.js), then by kind and folder; the space select shows one space,
// with the components it inherits (dimmed); a card's quick action moves it into another space.
// Design: design/pages/board (DC-001). Design tooling.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or by the shell) or of the selector
// just matched.
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { button, badge, confirmDialog, esc, icon, toast, TONE } from '/lib/ui.js';
import { designLanguage, items, openCount, spaces, spaceTitle, specs, startShell } from '/lib/shell.js';
import { chainOf } from '/lib/spaces.js';
import type { DesignItem, ShellSpace, SpecItem } from '/lib/shell.js';
import type { MovedEntry, MoveEntryInput } from '../tools/app/spaces/use-cases.mjs';

const lang = designLanguage();
const plane = document.querySelector<HTMLElement>('.tk-board__plane')!;
const filters = document.querySelector<HTMLElement>('.tk-board__filters')!;
let filter = 'all';
let query = '';
// the space shown ('all': every space, one block each)
let spaceShown = new URLSearchParams(location.search).get('space') ?? sessionStorage.getItem('design.board-space') ?? 'all';
if (spaceShown !== 'all' && !spaces.some((space) => space.id === spaceShown)) spaceShown = 'all';
const depthOf = (id: string) => (id ? id.split('/').length : 0);
if (spaces.length > 1) {
  document.querySelector('.tk-board__title')!.insertAdjacentHTML('afterend', `<label class="tk-board__space-pick"><span class="tk-visually-hidden">${esc(tt('spaces.label'))}</span>${icon('layers', 'sm')}<select class="tk-input tk-input--sm" data-board-space aria-label="${esc(tt('spaces.label'))}">
    <option value="all"${spaceShown === 'all' ? ' selected' : ''}>${esc(tt('spaces.all'))}</option>
    ${spaces.map((space) => `<option value="${esc(space.id)}"${space.id === spaceShown ? ' selected' : ''}>${'\u2003'.repeat(depthOf(space.id))}${esc(space.title)}</option>`).join('')}</select></label>`);
}

// -- the filters: All, each status, With open comments; the counts are those of the whole design
const count = (status: DesignItem['status']) => items.filter((item) => item.status === status).length;
const withOpen = items.filter((item) => openCount(item.path)).length;
const chip = (value: string, label: string, n: number, iconName?: string) => `<button type="button" class="tk-chip" data-filter="${value}" aria-pressed="${value === filter}">${iconName ? icon(iconName, 'sm') : ''}<span>${esc(label)}</span><span class="tk-chip__count">${n}</span></button>`;
filters.innerHTML = [
  chip('all', tt('board.filter.all'), items.length),
  ...(['draft', 'review', 'validated'] as const).map((status) => chip(status, tt(`status.${status}`), count(status))),
  chip('open', tt('board.filter.open'), withOpen, 'comment'),
].join('');

document.querySelector('.tk-board__zoom')!.innerHTML = `${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}<output class="tk-board__zoom-value tk-mono">100%</output>${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}`;

// -- the cards
function card(item: DesignItem & { inherited?: boolean }) {
  const open = openCount(item.path);
  const href = `${item.path}?lang=${lang}`;
  const frame = frameLink(item.path);
  return `<article class="tk-board__card" data-status="${esc(item.status)}" data-open="${open}" data-name="${esc(item.title.toLowerCase())}">
    <a class="tk-board__preview" href="${href}" tabindex="-1" aria-hidden="true"><iframe data-src="${item.path}?lang=${lang}&shot=1" title="${esc(item.title)}" tabindex="-1" loading="lazy"></iframe></a>
    <div class="tk-board__meta">
      <a class="tk-board__name" href="${href}">${esc(item.title)}</a>
      ${open ? `<a class="tk-board__comments" href="${href}&mode=comment" title="${esc(tt('board.open-comments', { n: open }))}">${icon('comment', 'sm')}${open}</a>` : ''}
      ${badge(tt(`status.${item.status}`), TONE[item.status], true)}
    </div>
    ${item.kind === 'page' ? `<span class="tk-board__states tk-text-muted" data-states-of="${item.path}"></span>` : ''}
    <div class="tk-board__quick">
      ${spaces.length > 1 && !item.inherited ? button({ label: tt('spaces.move'), icon: 'layers', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-move-space="${esc(`${item.kind}s|${item.id}|${item.space}`)}"` }) : ''}
      ${button({ label: tt('board.open-frame'), icon: 'frame', variant: 'ghost', size: 'sm', iconOnly: true, href: frame })}
      ${button({ label: tt('board.page-comments'), icon: 'comment', variant: 'ghost', size: 'sm', iconOnly: true, href: `${href}&mode=comment&panel=comments` })}
    </div>
  </article>`;
}
const frameLink = (path: string) => `/frame/?page=${encodeURIComponent(path)}`;

const section = (title: string, list: (DesignItem & { inherited?: boolean })[], parts = false, inherited = false) => (list.length ? `<section class="tk-board__section${inherited ? ' tk-board__section--inherited' : ''}" data-section><h2 class="tk-board__heading"><span>${esc(title)}</span><span class="tk-text-muted">${list.length}</span></h2><div class="tk-board__grid${parts ? ' tk-board__grid--parts' : ''}">${list.map(card).join('')}</div></section>` : '');

// -- the previews load when their card comes near the view; a page without a "default" state shows its first state
const canvas = document.querySelector<HTMLElement>('.tk-board__canvas')!;
const loader = new IntersectionObserver((entries) => entries.forEach((entry) => {
  if (!entry.isIntersecting) return;
  const frame = entry.target.querySelector('iframe')!;
  frame.src = frame.dataset.src!;
  frame.addEventListener('load', () => {
    const states = frame.contentDocument?.body?.dataset.states?.split(/\s+/).filter(Boolean) ?? [];
    const label = document.querySelector(`[data-states-of="${entry.target.querySelector('.tk-board__preview')!.getAttribute('href')!.split('?')[0]}"]`);
    if (label && states.length) label.textContent = tt(states.length === 1 ? 'board.states.one' : 'board.states.other', { n: states.length });
  }, { once: true });
  loader.unobserve(entry.target);
}), { root: canvas, rootMargin: '400px' });
// one section per folder (design.json "folder"), the pages and components without folder first; a space's spec after them
const specCard = (spec: SpecItem) => `<article class="tk-board__card" data-status="spec" data-open="0" data-name="${esc(spec.title.toLowerCase())}">
  <a class="tk-board__preview" href="${spec.path}?lang=${lang}" tabindex="-1" aria-hidden="true"><iframe data-src="${spec.path}?lang=${lang}&shot=1" title="${esc(spec.title)}" tabindex="-1" loading="lazy"></iframe></a>
  <div class="tk-board__meta"><a class="tk-board__name" href="${spec.path}?lang=${lang}">${esc(spec.title)}</a></div></article>`;
function spaceBlock(space: ShellSpace) {
  const own = items.filter((item) => item.space === space.id);
  const byFolder = (kind: DesignItem['kind'], title: string, parts: boolean) => [...new Set(own.filter((item) => item.kind === kind).map((item) => item.folder))]
    .sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
    .map((folder) => section(folder ? `${title} · ${folder}` : title, own.filter((item) => item.kind === kind && item.folder === folder), parts)).join('');
  const spec = specs.find((item) => item.space === space.id);
  // one space shown: the components it gets from the spaces above it, dimmed
  const inherited = spaceShown !== 'all' && space.id ? chainOf(space.id).slice(0, -1).map((level) => section(tt('spaces.inherited', { space: spaceTitle(level) }), items.filter((item) => item.kind === 'component' && item.space === level).map((item) => ({ ...item, inherited: true })), true, true)).join('') : '';
  const body = `${byFolder('page', tt('board.pages'), false)}${byFolder('component', tt('board.components'), true)}${spec ? `<section class="tk-board__section" data-section><h2 class="tk-board__heading"><span>${esc(tt('board.spec'))}</span></h2><div class="tk-board__grid">${specCard(spec)}</div></section>` : ''}${inherited}`;
  if (spaces.length === 1) return body;
  return `<div class="tk-board__space" data-space-block><h2 class="tk-board__space-title">${icon(space.id ? 'layers' : 'globe')}<span>${esc(space.title)}</span>${space.id ? `<span class="tk-mono tk-text-muted">${esc(space.id)}</span>` : ''}</h2>${body || `<p class="tk-text-muted tk-board__space-empty">${esc(tt('spaces.empty'))}</p>`}</div>`;
}

function renderPlane() {
  if (!items.length && spaces.length === 1) {
    plane.innerHTML = `<div class="tk-empty-state tk-board__empty"><span class="tk-empty-state__icon">${icon('board', 'lg')}</span><h2>${esc(tt('board.empty.title'))}</h2><p class="tk-text-secondary">${esc(tt('board.empty.hint'))}</p><code class="tk-board__prompt">${esc(tt('board.empty.prompt'))}</code>${button({ label: tt('board.empty.copy'), icon: 'copy', variant: 'quiet', attrs: 'data-copy-prompt' })}</div>`;
    return;
  }
  plane.innerHTML = `${(spaceShown === 'all' ? spaces : spaces.filter((space) => space.id === spaceShown)).map(spaceBlock).join('')}
    <div class="tk-empty-state tk-board__no-match" hidden><span class="tk-empty-state__icon">${icon('filter', 'lg')}</span><h2>${esc(tt('board.no-match.title'))}</h2><p class="tk-text-secondary">${esc(tt('board.no-match.hint'))}</p>${button({ label: tt('board.no-match.reset'), attrs: 'data-reset-filters' })}</div>`;
  plane.querySelectorAll('.tk-board__card').forEach((element) => loader.observe(element));
}

renderPlane();

// -- filtering: by status and by the sidebar's filter text
function filterCards() {
  let shown = 0;
  plane.querySelectorAll<HTMLElement>('.tk-board__card').forEach((element) => {
    const status = element.dataset.status;
    const byStatus = filter === 'all' || status === filter || (filter === 'open' && Number(element.dataset.open) > 0);
    element.hidden = !(byStatus && element.dataset.name!.includes(query));
    shown += element.hidden ? 0 : 1;
  });
  plane.querySelectorAll<HTMLElement>('[data-section]').forEach((element) => (element.hidden = !element.querySelector('.tk-board__card:not([hidden])')));
  // a space with nothing left to show goes while a filter is on
  plane.querySelectorAll<HTMLElement>('[data-space-block]').forEach((element) => (element.hidden = (filter !== 'all' || Boolean(query)) && !element.querySelector('.tk-board__card:not([hidden])')));
  const none = plane.querySelector<HTMLElement>('.tk-board__no-match');
  if (none) none.hidden = shown > 0;
}
filters.addEventListener('click', (event) => {
  const choice = (event.target as Element).closest<HTMLElement>('[data-filter]');
  if (!choice) return;
  filter = choice.dataset.filter!;
  filters.querySelectorAll('.tk-chip').forEach((element) => element.setAttribute('aria-pressed', String(element === choice)));
  filterCards();
});
plane.addEventListener('click', async (event) => {
  if ((event.target as Element).closest('[data-reset-filters]')) {
    filter = 'all';
    query = '';
    document.querySelector<HTMLInputElement>('.tk-design-tree__input')!.value = '';
    document.querySelector('.tk-design-tree__input')!.dispatchEvent(new Event('input'));
    filters.querySelectorAll<HTMLElement>('.tk-chip').forEach((element) => element.setAttribute('aria-pressed', String(element.dataset.filter === 'all')));
    filterCards();
  }
  if ((event.target as Element).closest('[data-copy-prompt]')) await navigator.clipboard?.writeText(tt('board.empty.prompt'));
  const move = (event.target as Element).closest<HTMLElement>('[data-move-space]');
  if (move) moveToSpace(...(move.dataset.moveSpace!.split('|') as [kind: string, id: string, from: string]));
});

// -- the space shown, and a card moved into another space (its folder, its texts and its comments follow: tools/app/spaces/)
document.querySelector('[data-board-space]')?.addEventListener('change', (event) => {
  spaceShown = (event.target as HTMLSelectElement).value;
  sessionStorage.setItem('design.board-space', spaceShown);
  renderPlane();
  filterCards();
});
async function moveToSpace(kind: string, id: string, from: string) {
  let to = from;
  const body = `<p class="tk-text-secondary">${esc(tt('spaces.move-body'))}</p><label class="tk-field"><span class="tk-field__label">${esc(tt('spaces.label'))}</span><select class="tk-input" data-move-to>${spaces.map((space) => `<option value="${esc(space.id)}"${space.id === from ? ' selected' : ''}>${'\u2003'.repeat(depthOf(space.id))}${esc(space.title)}</option>`).join('')}</select></label>`;
  const track = (event: Event) => (event.target as Element).matches?.('[data-move-to]') && (to = (event.target as HTMLSelectElement).value);
  document.addEventListener('change', track, true);
  const sure = await confirmDialog({ heading: tt('spaces.move-heading', { name: id }), body, action: tt('spaces.move'), tone: 'default' });
  document.removeEventListener('change', track, true);
  if (!sure || to === from) return;
  const response = await fetch('/__spaces', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'move', kind, id, from, to } satisfies MoveEntryInput & { action: 'move' }) });
  if (!response.ok) return toast(tt('spaces.failed', { error: await response.text() }), { tone: 'danger' });
  const moved: MovedEntry = await response.json();
  sessionStorage.setItem('design.space-note', tt(moved.kept?.length ? 'spaces.kept' : 'spaces.moved', { space: spaces.find((space) => space.id === to)?.title ?? to, n: moved.kept?.length || moved.texts }));
  location.reload();
}

// -- the canvas: drag anywhere (a card too) to move it, wheel to zoom at the pointer from 10 % to 400 % (Shift + wheel
// scrolls sideways), the buttons zoom in steps from the centre, Fit shows everything; the view is kept for this tab. A card opens only on a click that did
// not move. Keys on the focused canvas: arrows move it, + and − zoom, 0 fits.
const STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
// parsed, not checked: what this tab kept
const saved: { x: number; y: number; zoom: number } | null = JSON.parse(sessionStorage.getItem('design.board') ?? 'null');
const view = saved && Number.isFinite(saved.zoom) ? saved : { x: 0, y: 0, zoom: 1 };
function apply() {
  plane.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  document.querySelector('.tk-board__zoom-value')!.textContent = `${Math.round(view.zoom * 100)}%`;
  sessionStorage.setItem('design.board', JSON.stringify(view));
}
function zoomAt(next: number, cx: number, cy: number) {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
  view.x = cx - ((cx - view.x) * zoom) / view.zoom;
  view.y = cy - ((cy - view.y) * zoom) / view.zoom;
  view.zoom = zoom;
  apply();
}
function fit() {
  const zoom = Math.min(1, (canvas.clientWidth - 32) / plane.offsetWidth, (canvas.clientHeight - 32) / plane.offsetHeight);
  Object.assign(view, { x: (canvas.clientWidth - plane.offsetWidth * zoom) / 2, y: 16, zoom: Math.max(MIN_ZOOM, zoom) });
  apply();
}
const centre = (): [number, number] => [canvas.clientWidth / 2, canvas.clientHeight / 2];
document.querySelector('.tk-board__zoom')!.addEventListener('click', (event) => {
  const step = (event.target as Element).closest<HTMLElement>('[data-zoom]');
  if (!step) return;
  const delta = Number(step.dataset.zoom);
  if (delta === 0) return fit();
  const index = delta > 0 ? STEPS.findIndex((value) => value > view.zoom + 0.001) : STEPS.findLastIndex((value) => value < view.zoom - 0.001);
  zoomAt(STEPS[index] ?? view.zoom, ...centre());
});
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const box = canvas.getBoundingClientRect();
  if (event.shiftKey) {
    view.x -= event.deltaY;
    return apply();
  }
  zoomAt(view.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1), event.clientX - box.left, event.clientY - box.top);
}, { passive: false });
let drag: { x: number; y: number; startX: number; startY: number; id: number } | null = null;
let moved = false;
canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || (event.target as Element).closest('button, input, select')) return;
  drag = { x: event.clientX - view.x, y: event.clientY - view.y, startX: event.clientX, startY: event.clientY, id: event.pointerId };
  moved = false;
});
addEventListener('pointermove', (event) => {
  if (!drag) return;
  if (!moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
  if (!moved) {
    moved = true;
    canvas.setPointerCapture(drag.id);
    canvas.classList.add('tk-board__canvas--dragging');
  }
  view.x = event.clientX - drag.x;
  view.y = event.clientY - drag.y;
  apply();
});
const stop = () => {
  drag = null;
  canvas.classList.remove('tk-board__canvas--dragging');
};
addEventListener('pointerup', stop);
addEventListener('pointercancel', stop);
// a drag that moved is not a click on the card under it
canvas.addEventListener('click', (event) => {
  if (!moved) return;
  event.preventDefault();
  event.stopPropagation();
  moved = false;
}, true);
canvas.addEventListener('dragstart', (event) => event.preventDefault());
canvas.addEventListener('keydown', (event) => {
  if (event.target !== canvas) return;
  const move = ({ ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] } as Record<string, [number, number]>)[event.key];
  if (move) {
    event.preventDefault();
    view.x += move[0];
    view.y += move[1];
    return apply();
  }
  if (event.key === '+' || event.key === '=') zoomAt(view.zoom * 1.2, ...centre());
  if (event.key === '-') zoomAt(view.zoom / 1.2, ...centre());
  if (event.key === '0') fit();
});

startShell({ onFilter: (text) => ((query = text), filterCards()) });
translateTooling();
apply();
