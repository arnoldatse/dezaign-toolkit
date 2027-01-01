// The canvases shown in a document: a diagram or a wireframe as its image, zoomed with − Fit + (or Ctrl + wheel) and moved
// by dragging, with a link to its editor; a page of the design shown live in a frame.
// The `!`: an element read is in the markup written here, and its data-* attributes with it.
import { editorUrlOf, imageUrlOf, pageUrlOf } from '../../../core/document-path.js';
import { embedLine, embedOf } from '../../../core/markdown.js';
import { PAN_KEYS, ZOOM_KEYS, ZOOM_LIMITS, zoomAround } from '../../../core/view-zoom.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { button, esc, icon } from '../../dom/ui.js';
import { embedIcon } from './document-html.js';

/** Puts its canvas in the place of each embed of a rendered document; `language`: that of a page shown. */
export function hydrate(article: Element | null, language: () => string): void {
  article?.querySelectorAll<HTMLElement>('.tk-md-embed').forEach((slot) => {
    // renderMarkdown writes "<kind>/<id>?<query>"
    const embed = { ...embedOf(slot.dataset.embed!), alt: slot.dataset.alt! };
    const { kind, id, query } = embed;
    const figure = document.createElement('figure');
    figure.className = `tk-embed tk-embed--${kind}`;
    // in the visual editor a canvas is one block: kept as its Markdown line, never edited as text
    figure.contentEditable = 'false';
    figure.dataset.md = embedLine(embed, slot.dataset.src!);
    const head = `<figcaption class="tk-embed__bar"><span class="tk-embed__title">${embedIcon(kind)}<span>${esc(embed.alt || `${kind} ${id}`)}</span></span><span class="tk-embed__actions">${kind === 'page' ? '' : `${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-embed-zoom="-1"' })}${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-embed-zoom="0"' })}${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-embed-zoom="1"' })}`}<a class="tk-embed__open" href="${esc(editorUrlOf(embed))}">${icon('external', 'sm')}<span>${esc(tt('docs.open-canvas'))}</span></a></span></figcaption>`;
    if (kind === 'page') {
      const url = new URL(pageUrlOf(id), location.origin);
      new URLSearchParams(query).forEach((value, name) => url.searchParams.set(name, value));
      url.searchParams.set('toolbar', 'none');
      url.searchParams.set('lang', language());
      figure.innerHTML = `${head}<div class="tk-embed__frame"><iframe src="${esc(url.pathname + url.search)}" title="${esc(embed.alt || id)}" loading="lazy"></iframe></div>`;
    } else {
      figure.innerHTML = `${head}<div class="tk-embed__view" tabindex="0" aria-label="${esc(tt('docs.canvas-help'))}"><img src="${esc(imageUrlOf(kind, id))}?v=${Date.now()}" alt="${esc(embed.alt || id)}" draggable="false"></div>`;
      startViewer(figure);
    }
    slot.replaceWith(figure);
  });
}

// A read-only canvas: fitted at first, zoomed by the buttons or Ctrl + wheel, moved by dragging
function startViewer(figure: HTMLElement) {
  const view = figure.querySelector<HTMLElement>('.tk-embed__view')!;
  const image = view.querySelector('img')!;
  const state = { zoom: 1, x: 0, y: 0, fitted: true };
  const apply = () => (image.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.zoom})`);
  const fit = () => {
    if (!image.naturalWidth) return;
    state.zoom = Math.min(1, (view.clientWidth - 16) / image.naturalWidth, 560 / image.naturalHeight);
    state.x = (view.clientWidth - image.naturalWidth * state.zoom) / 2;
    state.y = 8;
    view.style.height = `${Math.round(Math.min(560, image.naturalHeight * state.zoom) + 16)}px`;
    state.fitted = true;
    apply();
  };
  image.addEventListener('load', fit);
  image.addEventListener('error', () => (view.innerHTML = `<p class="tk-text-muted tk-embed__missing">${esc(tt('docs.canvas-missing'))}</p>`));
  new ResizeObserver(() => state.fitted && fit()).observe(view);
  const zoomAt = (factor: number, cx = view.clientWidth / 2, cy = view.clientHeight / 2) => {
    Object.assign(state, zoomAround(state, state.zoom * factor, cx, cy, ZOOM_LIMITS));
    state.fitted = false;
    apply();
  };
  figure.addEventListener('click', (event) => {
    const zoom = (event.target as Element).closest<HTMLElement>('[data-embed-zoom]');
    if (!zoom) return;
    const direction = Number(zoom.dataset.embedZoom);
    if (direction === 0) fit();
    else zoomAt(direction > 0 ? 1.25 : 0.8);
  });
  view.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const box = view.getBoundingClientRect();
    zoomAt(event.deltaY < 0 ? 1.1 : 0.9, event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  let drag: { x: number; y: number } | null = null;
  view.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX - state.x, y: event.clientY - state.y };
    view.classList.add('tk-embed__view--dragging');
  });
  // today (DT-120): the listeners of the window stay when the canvas is drawn again
  addEventListener('pointermove', (event) => {
    if (!drag) return;
    state.x = event.clientX - drag.x;
    state.y = event.clientY - drag.y;
    state.fitted = false;
    apply();
  });
  // today (DT-183): the drag does not end on pointercancel
  addEventListener('pointerup', () => {
    drag = null;
    view.classList.remove('tk-embed__view--dragging');
  });
  view.addEventListener('keydown', (event) => {
    const move = Object.hasOwn(PAN_KEYS, event.key) ? PAN_KEYS[event.key] : undefined;
    const is = (keys: readonly string[]) => keys.includes(event.key);
    if (move) {
      event.preventDefault();
      state.x += move[0];
      state.y += move[1];
      state.fitted = false;
      apply();
    } else if (is(ZOOM_KEYS.in)) zoomAt(1.25);
    else if (is(ZOOM_KEYS.out)) zoomAt(0.8);
    else if (is(ZOOM_KEYS.fit)) fit();
  });
}
