// The frame (design: design/pages/frame, DC-001): a page of the design in a device, resizable, at any breakpoint.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or in index.html) or of the selector
// just matched; a device id is one of DEVICES (checked, or an option of the bar), and each axis has its two arrow names; the
// frame's window and document are read once it has loaded a page of the same origin. `repeat!` is for the type only:
// clearTimeout takes null. Not proven: breakpoints[0]! (design.json is not checked, "breakpoints": {} gives an empty list).
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { button, esc, icon, segmented, onSegmented } from '/lib/ui.js';
import { config, designLanguage, items, specs, startShell } from '/lib/shell.js';
import type { Platform } from '/lib/core/design-config.js';

type Axis = 'w' | 'h';

// Devices: the platform of design.json ("web", "desktop" or "mobile") picks the default one
const DEVICES: Record<string, { w: number; h: number; icon: string }> = {
  phone: { w: 390, h: 844, icon: 'phone' },
  tablet: { w: 820, h: 1180, icon: 'tablet' },
  window: { w: 1280, h: 800, icon: 'window' },
  browser: { w: 1440, h: 900, icon: 'browser' },
};
const DEFAULT: Record<Platform, string> = { mobile: 'phone', desktop: 'window', web: 'browser' };
// Breakpoints: those of design.json, else the usual ones (fhd 1920, qhd 2560, uhd 3840 for very large screens)
const BREAKPOINTS: Record<string, number> = { xs: 375, sm: 576, md: 768, lg: 1024, xl: 1280, xxl: 1536, fhd: 1920, qhd: 2560, uhd: 3840 };
const breakpoints = Object.entries(config.breakpoints ?? BREAKPOINTS).sort((a, b) => a[1] - b[1]);
const breakpointOf = (width: number) => breakpoints.filter(([, min]) => width >= min).at(-1)?.[0] ?? breakpoints[0]![0];

const params = new URLSearchParams(location.search);
const lang = designLanguage();
const targets = [...items.map((item) => item.path), ...specs.map((spec) => spec.path)];
const state = { path: params.get('page') ?? targets[0] ?? '/spec/', device: params.get('device') ?? DEFAULT[config.platform ?? 'web'], zoom: 1 } as { path: string; device: string; zoom: number; w: number; h: number }; // w and h are set just below
if (!Object.hasOwn(DEVICES, state.device)) state.device = 'browser';
state.w = Number(params.get('w')) || DEVICES[state.device]!.w;
state.h = Number(params.get('h')) || DEVICES[state.device]!.h;

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const device = $('.tk-frame__device');
const screen = $('.tk-frame__screen') as HTMLIFrameElement;
const canvas = $('.tk-tool-shell__main'); // the visible area the device must fit in

$('.tk-frame__bar').innerHTML = `
  ${segmented({ label: tt('frame.device'), value: state.device, iconOnly: true, attrs: 'data-devices', options: Object.entries(DEVICES).map(([id, item]) => ({ value: id, label: tt(`device.${id}`), icon: item.icon })) })}
  <span class="tk-divider"></span>
  <div class="tk-frame__breakpoints" role="group" aria-label="${esc(tt('frame.breakpoints'))}">${breakpoints.map(([name, min]) => `<button type="button" class="tk-frame__bp" data-width="${min}" aria-pressed="false">${esc(name)}<span>${min}</span></button>`).join('')}</div>
  <div class="tk-frame__size">
    ${stepper('w', tt('frame.width'))}
    <span class="tk-text-muted">×</span>
    ${stepper('h', tt('frame.height'))}
    ${button({ label: tt('frame.rotate'), icon: 'rotate', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-rotate' })}
  </div>
  <div class="tk-frame__zoom">
    ${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}
    <output class="tk-mono tk-text-secondary tk-frame__zoom-value"></output>
    ${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}
    ${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}
  </div>`;

// A size field with its two arrows (more, less) at the right
function stepper(axis: Axis, label: string) {
  const arrow = (direction: number, name: string) => `<button type="button" class="tk-frame__step" data-step="${axis}:${direction}" tabindex="-1" aria-label="${esc(tt(`frame.${name}`))}" title="${esc(tt(`frame.${name}`))}">${icon(direction > 0 ? 'chevron-up' : 'chevron-down', 'sm')}</button>`;
  const names = axis === 'w' ? ['wider', 'narrower'] : ['taller', 'shorter'];
  return `<span class="tk-frame__stepper">
      <input class="tk-input tk-input--sm tk-frame__number tk-mono" data-${axis} inputmode="numeric" aria-label="${esc(label)}" title="${esc(tt('frame.size-keys'))}">
      <span class="tk-frame__steps">${arrow(1, names[0]!)}${arrow(-1, names[1]!)}</span>
    </span>`;
}

function render() {
  device.dataset.kind = state.device;
  screen.style.width = `${state.w}px`;
  screen.style.height = `${state.h}px`;
  device.style.zoom = state.zoom as unknown as string; // zoom (not transform) so the canvas takes the scaled size
  $('.tk-frame__caption').style.zoom = 1 / state.zoom as unknown as string; // the caption keeps a readable size
  ($('[data-w]') as HTMLInputElement).value = state.w as unknown as string;
  ($('[data-h]') as HTMLInputElement).value = state.h as unknown as string;
  const current = breakpointOf(state.w);
  document.querySelectorAll('.tk-frame__bp').forEach((element) => element.setAttribute('aria-pressed', String(element.firstChild!.textContent === current)));
  $('.tk-frame__caption').textContent = `${state.w} × ${state.h} · ${current}`;
  $('.tk-frame__zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  document.querySelectorAll<HTMLElement>('[data-devices] .tk-segmented__option').forEach((option) => option.setAttribute('aria-pressed', String(option.dataset.value === state.device)));
  const url = new URL(location.href);
  Object.entries({ page: state.path, device: state.device, w: state.w, h: state.h }).forEach(([key, value]) => url.searchParams.set(key, value as string));
  history.replaceState(null, '', url);
  document.querySelectorAll('.tk-design-tree__item').forEach((link) => (link.getAttribute('href')?.split('?')[0] === state.path ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current')));
}

// The page loads with its toolbar collapsed (a round button) so the device shows the page
function load(path: string) {
  state.path = path;
  const url = new URL(path, location.origin);
  url.searchParams.set('lang', lang);
  url.searchParams.set('toolbar', 'collapsed');
  screen.src = url.pathname + url.search;
  render();
}

// The address or title follows the navigation inside the frame (same origin)
screen.addEventListener('load', () => {
  const inner = screen.contentWindow!.location;
  state.path = inner.pathname;
  $('.tk-frame__address').textContent = state.device === 'window' ? `${config.name} · ${screen.contentDocument!.title.replace(/^(Page|Component): /, '')}` : `${location.host}${inner.pathname}`;
  render();
});

function fit() {
  const chrome = state.device === 'phone' || state.device === 'tablet' ? 64 : 56; // bezel or title bar
  state.zoom = Math.min(1, (canvas.clientWidth - 96) / (state.w + chrome), (canvas.clientHeight - 128) / (state.h + chrome));
  render();
}

onSegmented($('.tk-frame__bar'), (value) => {
  state.device = value;
  Object.assign(state, { w: DEVICES[value]!.w, h: DEVICES[value]!.h });
  fit();
});
$('.tk-frame__bar').addEventListener('click', (event) => {
  const bp = (event.target as Element).closest<HTMLElement>('.tk-frame__bp');
  if (bp) {
    state.w = Number(bp.dataset.width);
    return fit();
  }
  if ((event.target as Element).closest('[data-rotate]')) {
    [state.w, state.h] = [state.h, state.w];
    return fit();
  }
  const zoom = (event.target as Element).closest<HTMLElement>('[data-zoom]');
  if (!zoom) return;
  const step = Number(zoom.dataset.zoom);
  if (step === 0) return fit();
  state.zoom = Math.min(2, Math.max(0.1, state.zoom * (step > 0 ? 1.2 : 1 / 1.2)));
  render();
});
// Width and height: type a value (Enter or leaving the field applies it), or step it with the arrows at the right of the
// field or the keyboard: ↑ ↓ 1 px, Shift 10 px, Page Up / Page Down 100 px; a held arrow button repeats.
const LIMITS: Record<Axis, [min: number, max: number]> = { w: [240, 3840], h: [240, 2160] };
const setSize = (axis: Axis, value: number) => {
  const [min, max] = LIMITS[axis];
  state[axis] = Math.min(max, Math.max(min, Math.round(value)));
  render();
};
(['w', 'h'] as const).forEach((axis) => {
  const field = $(`[data-${axis}]`) as HTMLInputElement;
  field.addEventListener('change', () => setSize(axis, Number(field.value) || state[axis]));
  field.addEventListener('keydown', (event) => {
    const step = ({ ArrowUp: 1, ArrowDown: -1, PageUp: 100, PageDown: -100 } as Record<string, number>)[event.key];
    if (!step) return;
    event.preventDefault();
    const typed = Number(field.value);
    setSize(axis, (Number.isFinite(typed) && typed > 0 ? typed : state[axis]) + (event.shiftKey && Math.abs(step) === 1 ? step * 10 : step));
  });
});
let repeat: ReturnType<typeof setTimeout> | null = null;
const stopRepeat = () => {
  clearTimeout(repeat!);
  repeat = null;
};
document.querySelectorAll<HTMLElement>('[data-step]').forEach((stepButton) => {
  stepButton.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); // the field keeps the focus
    const [axis, direction] = stepButton.dataset.step!.split(':') as [Axis, string];
    const once = () => setSize(axis, state[axis] + Number(direction) * (event.shiftKey ? 10 : 1));
    once();
    const again = (delay: number): ReturnType<typeof setTimeout> => (repeat = setTimeout(() => (once(), again(50)), delay));
    again(400);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => stepButton.addEventListener(type, stopRepeat));
  // the keyboard (Enter, Space) and assistive tools click
  stepButton.addEventListener('click', (event) => {
    if (event.detail !== 0) return; // a pointer click was already counted on pointerdown
    const [axis, direction] = stepButton.dataset.step!.split(':') as [Axis, string];
    setSize(axis, state[axis] + Number(direction));
  });
});

// The sidebar opens a page in the frame
document.querySelector('.tk-tool-shell')!.addEventListener('click', (event) => {
  const link = (event.target as Element).closest('a.tk-design-tree__item');
  if (!link) return;
  event.preventDefault();
  load(link.getAttribute('href')!.split('?')[0]!);
});

// Drag the handle to resize the screen (the iframe ignores the pointer meanwhile)
let drag: { x: number; y: number; w: number; h: number } | null = null;
$('.tk-frame__handle').addEventListener('pointerdown', (event) => {
  event.preventDefault();
  drag = { x: event.clientX, y: event.clientY, w: state.w, h: state.h };
  screen.style.pointerEvents = 'none';
});
addEventListener('pointermove', (event) => {
  if (!drag) return;
  state.w = Math.min(LIMITS.w[1], Math.max(LIMITS.w[0], Math.round(drag.w + (event.clientX - drag.x) / state.zoom)));
  setSize('h', drag.h + (event.clientY - drag.y) / state.zoom);
});
addEventListener('pointerup', () => {
  drag = null;
  screen.style.pointerEvents = '';
});
$('.tk-frame__handle').addEventListener('keydown', (event) => {
  const delta = ({ ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowDown: [0, 10], ArrowUp: [0, -10] } as Record<string, [number, number]>)[event.key];
  if (!delta) return;
  event.preventDefault();
  state.w = Math.min(LIMITS.w[1], Math.max(LIMITS.w[0], state.w + delta[0]));
  setSize('h', state.h + delta[1]);
});
addEventListener('resize', fit);

startShell();
translateTooling();
load(state.path);
// once the shell has its final size (top bar, bar, sidebar), the device fits in what is visible
requestAnimationFrame(() => requestAnimationFrame(fit));
new ResizeObserver(() => fit()).observe(canvas);
