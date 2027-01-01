// The frame (design: design/pages/frame, DC-001): a page of the design in a device, resizable, at any breakpoint.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or in index.html) or of the selector
// just matched; the frame's window and document are read once it has loaded a page of the same origin. `repeat!` is for the
// type only: clearTimeout takes null.
import { translateTooling } from '../../dom/toolkit-i18n.js';
import { onSegmented } from '../../dom/ui.js';
import { startShell } from '../../dom/shell.js';
import { FrameViewModel } from '../../../app/frame/view-model.js';
import { FIELD_KEYS, HANDLE_KEYS } from '../../../core/frame-size.js';
import type { Axis } from '../../../core/frame-size.js';
import { zoomLabel } from '../../../core/view-zoom.js';
import type { Size } from '../../../core/view-zoom.js';
import { designLanguage, session, shellSource } from '../design-session.js';
import { frameBarHtml } from './frame-html.js';

interface FrameElements {
  device: HTMLElement;
  screen: HTMLIFrameElement;
  /** the visible area the device must fit in */
  canvas: HTMLElement;
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const areaOf = ({ canvas }: FrameElements): Size => ({ width: canvas.clientWidth, height: canvas.clientHeight });

function createViewModel(): FrameViewModel {
  const params = new URLSearchParams(location.search);
  return new FrameViewModel({ session, params: { page: params.get('page'), device: params.get('device'), w: params.get('w'), h: params.get('h') } });
}

function render(model: FrameViewModel, { device, screen }: FrameElements) {
  const { path, device: kind, w, h, zoom, address } = model.state;
  // first: what a loaded page says is shown even when the breakpoint cannot be told (DT-133)
  find('.tk-frame__address').textContent = address;
  device.dataset.kind = kind;
  screen.style.width = `${w}px`;
  screen.style.height = `${h}px`;
  device.style.zoom = zoom as unknown as string; // zoom (not transform) so the canvas takes the scaled size
  find('.tk-frame__caption').style.zoom = 1 / zoom as unknown as string; // the caption keeps a readable size
  (find('[data-w]') as HTMLInputElement).value = w as unknown as string;
  (find('[data-h]') as HTMLInputElement).value = h as unknown as string;
  const current = model.breakpoint();
  document.querySelectorAll('.tk-frame__bp').forEach((element) => element.setAttribute('aria-pressed', String(element.firstChild!.textContent === current)));
  find('.tk-frame__caption').textContent = `${w} × ${h} · ${current}`;
  find('.tk-frame__zoom-value').textContent = zoomLabel(zoom);
  document.querySelectorAll<HTMLElement>('[data-devices] .tk-segmented__option').forEach((option) => option.setAttribute('aria-pressed', String(option.dataset.value === kind)));
  showInAddress({ page: path, device: kind, w, h });
  document.querySelectorAll('.tk-design-tree__item').forEach((link) => (link.getAttribute('href')?.split('?')[0] === path ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current')));
}

function showInAddress(shown: Record<string, string | number>) {
  const url = new URL(location.href);
  Object.entries(shown).forEach(([key, value]) => url.searchParams.set(key, value as string));
  history.replaceState(null, '', url);
}

// The page loads with its toolbar collapsed (a round button) so the device shows the page
function showPages(model: FrameViewModel, { screen }: FrameElements) {
  const lang = designLanguage();
  model.opened.on((path) => {
    const url = new URL(path, location.origin);
    url.searchParams.set('lang', lang);
    url.searchParams.set('toolbar', 'collapsed');
    screen.src = url.pathname + url.search;
  });
  // the address or title follows the navigation inside the frame (same origin)
  screen.addEventListener('load', () => {
    const inner = screen.contentWindow!.location;
    model.frameLoaded({ host: location.host, path: inner.pathname, title: screen.contentDocument!.title });
  });
}

function listenToBar(model: FrameViewModel, elements: FrameElements) {
  const bar = find('.tk-frame__bar');
  onSegmented(bar, (value) => model.chooseDevice(value, areaOf(elements)));
  bar.addEventListener('click', (event) => {
    const bp = (event.target as Element).closest<HTMLElement>('.tk-frame__bp');
    if (bp) return model.chooseWidth(Number(bp.dataset.width), areaOf(elements));
    if ((event.target as Element).closest('[data-rotate]')) return model.rotate(areaOf(elements));
    const zoom = (event.target as Element).closest<HTMLElement>('[data-zoom]');
    if (zoom) model.zoomButton(Number(zoom.dataset.zoom), areaOf(elements));
  });
}

// Type a value (Enter or leaving the field applies it), or step it with the keyboard: ↑ ↓ 1 px, Shift 10 px, Page Up /
// Page Down 100 px
function listenToFields(model: FrameViewModel) {
  (['w', 'h'] as const).forEach((axis) => {
    const field = find(`[data-${axis}]`) as HTMLInputElement;
    field.addEventListener('change', () => model.typeSize(axis, Number(field.value)));
    field.addEventListener('keydown', (event) => {
      if (!Object.hasOwn(FIELD_KEYS, event.key)) return;
      event.preventDefault();
      model.stepKey(axis, event.key, Number(field.value), event.shiftKey);
    });
  });
}

// the arrows at the right of a field; a held arrow button repeats
function listenToArrows(model: FrameViewModel) {
  let repeat: ReturnType<typeof setTimeout> | null = null;
  const stopRepeat = () => {
    clearTimeout(repeat!);
    repeat = null;
  };
  const arrowOf = (button: HTMLElement) => {
    const [axis, direction] = button.dataset.step!.split(':') as [Axis, string];
    return { axis, direction: Number(direction) };
  };
  document.querySelectorAll<HTMLElement>('[data-step]').forEach((stepButton) => {
    stepButton.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault(); // the field keeps the focus
      const { axis, direction } = arrowOf(stepButton);
      const once = () => model.pressArrow(axis, direction, event.shiftKey);
      once();
      const again = (delay: number): ReturnType<typeof setTimeout> => (repeat = setTimeout(() => (once(), again(50)), delay));
      again(400);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => stepButton.addEventListener(type, stopRepeat));
    // the keyboard (Enter, Space) and assistive tools click
    stepButton.addEventListener('click', (event) => {
      if (event.detail !== 0) return; // a pointer click was already counted on pointerdown
      const { axis, direction } = arrowOf(stepButton);
      model.clickArrow(axis, direction);
    });
  });
}

// The sidebar opens a page in the frame
function listenToSidebar(model: FrameViewModel) {
  find('.tk-tool-shell').addEventListener('click', (event) => {
    const link = (event.target as Element).closest('a.tk-design-tree__item');
    if (!link) return;
    event.preventDefault();
    model.load(link.getAttribute('href')!.split('?')[0]!);
  });
}

// Drag the handle to resize the screen (the iframe ignores the pointer meanwhile)
function listenToHandle(model: FrameViewModel, { screen }: FrameElements) {
  find('.tk-frame__handle').addEventListener('pointerdown', (event) => {
    event.preventDefault();
    model.startResize(event.clientX, event.clientY);
    screen.style.pointerEvents = 'none';
  });
  addEventListener('pointermove', (event) => model.resizeTo(event.clientX, event.clientY));
  // today (DT-183): the resize does not end on pointercancel
  addEventListener('pointerup', () => {
    model.endResize();
    screen.style.pointerEvents = '';
  });
  find('.tk-frame__handle').addEventListener('keydown', (event) => {
    if (!Object.hasOwn(HANDLE_KEYS, event.key)) return;
    event.preventDefault();
    model.handleKey(event.key);
  });
}

export function startFrameScreen(): void {
  const model = createViewModel();
  const elements: FrameElements = { device: find('.tk-frame__device'), screen: find('.tk-frame__screen') as HTMLIFrameElement, canvas: find('.tk-tool-shell__main') };
  find('.tk-frame__bar').innerHTML = frameBarHtml(model.state.device, model.breakpoints);
  const fit = () => model.fit(areaOf(elements));
  model.changed.on(() => render(model, elements));
  showPages(model, elements);
  listenToBar(model, elements);
  listenToFields(model);
  listenToArrows(model);
  listenToSidebar(model);
  listenToHandle(model, elements);
  addEventListener('resize', fit);

  startShell(shellSource);
  translateTooling();
  model.load(model.state.path);
  // once the shell has its final size (top bar, bar, sidebar), the device fits in what is visible
  requestAnimationFrame(() => requestAnimationFrame(fit));
  new ResizeObserver(() => fit()).observe(elements.canvas);
}
