// The board (index.html): live previews of every page and component on a canvas you move (drag) and zoom (wheel), filters
// by status, quick actions. Grouped by space (lib/core/spaces), then by kind and folder; the space select shows one space,
// with the components it inherits (dimmed); a card's quick action moves it into another space.
// Keys on the focused canvas: arrows move it, + and − zoom, 0 fits. Design: design/pages/board (DC-001). Design tooling.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or by the shell) or of the selector
// just matched.
import { tt, translateTooling } from '../../dom/toolkit-i18n.js';
import { confirmDialog } from '../../dom/ui.js';
import { startShell } from '../../dom/shell.js';
import { BoardViewModel } from '../../../app/board/view-model.js';
import type { EntryMove } from '../../../app/spaces/ports.js';
import { PAN_KEYS, zoomLabel } from '../../../core/view-zoom.js';
import type { Size } from '../../../core/view-zoom.js';
import { notifier } from '../../dom/notifier.js';
import { designLanguage, moveEntry, session, shellSource, spaceTitle, spaceWording, tab } from '../design-session.js';
import { emptyBoardHtml, filtersHtml, moveQuestionHtml, planeHtml, spacePickerHtml, zoomBarHtml } from './board-html.js';

interface BoardElements {
  plane: HTMLElement;
  filters: HTMLElement;
  canvas: HTMLElement;
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const sizeOfCanvas = (canvas: HTMLElement): Size => ({ width: canvas.clientWidth, height: canvas.clientHeight });
const sizeOfPlane = (plane: HTMLElement): Size => ({ width: plane.offsetWidth, height: plane.offsetHeight });

// the space chosen in the question, its own selected at first
async function askSpace(name: string, from: string): Promise<string | null> {
  let to = from;
  const body = moveQuestionHtml(session.spaces, from);
  const track = (event: Event) => (event.target as Element).matches?.('[data-move-to]') && (to = (event.target as HTMLSelectElement).value);
  document.addEventListener('change', track, true);
  const sure = await confirmDialog({ heading: tt('spaces.move-heading', { name }), body, action: tt('spaces.move'), tone: 'default' });
  document.removeEventListener('change', track, true);
  return sure ? to : null;
}

function createViewModel(): BoardViewModel {
  return new BoardViewModel({ session, askedSpace: new URLSearchParams(location.search).get('space') }, {
    moveEntry,
    questions: { askSpace },
    wording: spaceWording,
    tab,
    notifier,
  });
}

// the previews load when their card comes near the view; a page without a "default" state shows its first state
function previewLoader(canvas: HTMLElement): IntersectionObserver {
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
  return loader;
}

function planeRenderer(model: BoardViewModel, { plane, canvas }: BoardElements) {
  const context = { lang: designLanguage(), openCount: (path: string) => model.openCount(path), movable: model.hasSeveralSpaces() };
  const loader = previewLoader(canvas);
  return () => {
    if (model.isEmpty()) {
      plane.innerHTML = emptyBoardHtml();
      return;
    }
    plane.innerHTML = planeHtml(model.blocks(), context, spaceTitle);
    plane.querySelectorAll('.tk-board__card').forEach((element) => loader.observe(element));
  };
}

// by status and by the sidebar's filter text
function filterCards(model: BoardViewModel, plane: HTMLElement) {
  let shown = 0;
  plane.querySelectorAll<HTMLElement>('.tk-board__card').forEach((element) => {
    element.hidden = !model.shows({ status: element.dataset.status!, open: Number(element.dataset.open), name: element.dataset.name! });
    shown += element.hidden ? 0 : 1;
  });
  plane.querySelectorAll<HTMLElement>('[data-section]').forEach((element) => (element.hidden = !element.querySelector('.tk-board__card:not([hidden])')));
  // a space with nothing left to show goes while a filter is on
  plane.querySelectorAll<HTMLElement>('[data-space-block]').forEach((element) => (element.hidden = model.isFiltering() && !element.querySelector('.tk-board__card:not([hidden])')));
  const none = plane.querySelector<HTMLElement>('.tk-board__no-match');
  if (none) none.hidden = shown > 0;
}

function resetFilters(model: BoardViewModel, filters: HTMLElement) {
  model.resetFilters();
  document.querySelector<HTMLInputElement>('.tk-design-tree__input')!.value = '';
  document.querySelector('.tk-design-tree__input')!.dispatchEvent(new Event('input'));
  filters.querySelectorAll<HTMLElement>('.tk-chip').forEach((element) => element.setAttribute('aria-pressed', String(element.dataset.filter === model.filter)));
}

function listenToCards(model: BoardViewModel, { plane, filters }: BoardElements) {
  filters.addEventListener('click', (event) => {
    const choice = (event.target as Element).closest<HTMLElement>('[data-filter]');
    if (!choice) return;
    filters.querySelectorAll('.tk-chip').forEach((element) => element.setAttribute('aria-pressed', String(element === choice)));
    model.chooseFilter(choice.dataset.filter!);
  });
  plane.addEventListener('click', async (event) => {
    if ((event.target as Element).closest('[data-reset-filters]')) resetFilters(model, filters);
    if ((event.target as Element).closest('[data-copy-prompt]')) await navigator.clipboard?.writeText(tt('board.empty.prompt'));
    const move = (event.target as Element).closest<HTMLElement>('[data-move-space]');
    if (move) {
      const [kind, id, from] = move.dataset.moveSpace!.split('|') as [kind: EntryMove['kind'], id: string, from: string];
      void model.moveToSpace(kind, id, from);
    }
  });
  // the space shown
  document.querySelector('[data-board-space]')?.addEventListener('change', (event) => model.chooseSpace((event.target as HTMLSelectElement).value));
}

// the buttons zoom in steps from the centre, Fit shows everything; the wheel zooms at the pointer (Shift scrolls sideways)
function listenToZoom(model: BoardViewModel, { canvas, plane }: BoardElements) {
  find('.tk-board__zoom').addEventListener('click', (event) => {
    const step = (event.target as Element).closest<HTMLElement>('[data-zoom]');
    if (step) model.zoomButton(Number(step.dataset.zoom), sizeOfCanvas(canvas), sizeOfPlane(plane));
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const box = canvas.getBoundingClientRect();
    model.wheel(event.deltaY, event.shiftKey, event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
}

// drag anywhere (a card too) to move the canvas; a card opens only on a click that did not move
function listenToDrag(model: BoardViewModel, canvas: HTMLElement) {
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.target as Element).closest('button, input, select')) return;
    model.startDrag(event.clientX, event.clientY, event.pointerId);
  });
  addEventListener('pointermove', (event) => model.dragTo(event.clientX, event.clientY));
  const stop = () => model.endDrag();
  addEventListener('pointerup', stop);
  addEventListener('pointercancel', stop);
  // a drag that moved is not a click on the card under it
  canvas.addEventListener('click', (event) => {
    if (!model.takeDragClick()) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  canvas.addEventListener('dragstart', (event) => event.preventDefault());
}

function listenToKeys(model: BoardViewModel, { canvas, plane }: BoardElements) {
  canvas.addEventListener('keydown', (event) => {
    if (event.target !== canvas) return;
    if (Object.hasOwn(PAN_KEYS, event.key)) event.preventDefault();
    model.pressKey(event.key, sizeOfCanvas(canvas), sizeOfPlane(plane));
  });
}

function showViews(model: BoardViewModel, { canvas, plane }: BoardElements) {
  model.viewChanged.on(({ x, y, zoom }) => {
    plane.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    find('.tk-board__zoom-value').textContent = zoomLabel(zoom);
  });
  model.dragging.on((pointer) => {
    if (pointer === null) return void canvas.classList.remove('tk-board__canvas--dragging');
    canvas.setPointerCapture(pointer);
    canvas.classList.add('tk-board__canvas--dragging');
  });
}

export function startBoardScreen(): void {
  const elements: BoardElements = { plane: find('.tk-board__plane'), filters: find('.tk-board__filters'), canvas: find('.tk-board__canvas') };
  const model = createViewModel();
  if (model.hasSeveralSpaces()) find('.tk-board__title').insertAdjacentHTML('afterend', spacePickerHtml(session.spaces, model.space));
  elements.filters.innerHTML = filtersHtml(model.counts(), model.filter);
  find('.tk-board__zoom').innerHTML = zoomBarHtml();
  const renderPlane = planeRenderer(model, elements);
  renderPlane();
  model.filtered.on(() => filterCards(model, elements.plane));
  model.spaceChanged.on(() => {
    renderPlane();
    filterCards(model, elements.plane);
  });
  model.moved.on(() => location.reload());
  listenToCards(model, elements);
  showViews(model, elements);
  // the view this tab kept: when it cannot be read, the screen stops here, before the canvas listens
  model.restoreView();
  listenToZoom(model, elements);
  listenToDrag(model, elements.canvas);
  listenToKeys(model, elements);
  startShell(shellSource, { onFilter: (text) => model.search(text) });
  translateTooling();
  model.showView();
}
