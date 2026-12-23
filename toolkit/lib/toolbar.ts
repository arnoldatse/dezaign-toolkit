// The floating toolbar over every page, component demo and spec page of the design (design: design/components/floating-toolbar,
// DC-001). Three groups: where am I (the page, its state) | what am I doing (Preview, Edit, Measure, Comment: exclusive) |
// actions (Frame, this page's comments, the View menu, collapse). In Edit mode the unsaved changes, Discard and Save sit here.
// Keys: P, E, M, C pick a mode, Esc back to Preview, "." collapses, "[" and "]" change the state, "?" lists the shortcuts.
// The mode is kept for the tab (sessionStorage) and shared with the dialogs opened over the page (overlays, ?embed=1).
// URL: ?mode=edit|measure|comment (also the older ?edit=1, ?measure=1, ?comment-mode=1); ?toolbar=collapsed starts collapsed,
// ?toolbar=none shows no toolbar (the themes page's preview).
// Moving it: drag its grip (or the round button when it is collapsed) anywhere in the window, or focus the grip and use the
// arrow keys (Shift: farther); Home or a double-click puts it back. The place is kept in this browser (design.toolbar-place).
// The `!`: an element or a data-* attribute read is the one of the markup written here or of the selector just matched; the
// toolbar is there in all that runs once it is shown (startToolbar); MODULES[mode] was just tested; a match of an arrow key
// has both its steps.
import { tt, TOOLKIT_LANGUAGES, toolkitLanguage } from '/lib/toolkit-i18n.js';
import { esc, icon } from '/lib/ui.js';
import { stylesReady, ui } from '/lib/ui-host.js';
import { shortcutsTable } from '/lib/toolbar-shortcuts.js';
import { entryOfPath, spaceOfPath } from '/lib/spaces.js';
import type { DesignConfig, Theme } from '/lib/core/design-config.js';
import type { Comment } from '../tools/core/comments.mjs';

const params = new URLSearchParams(location.search);
const MODES = [
  { id: 'preview', label: 'mode.preview', icon: 'cursor', key: 'P' },
  { id: 'edit', label: 'mode.edit', icon: 'edit', key: 'E' },
  { id: 'measure', label: 'mode.measure', icon: 'measure', key: 'M' },
  { id: 'comment', label: 'mode.comment', icon: 'comment', key: 'C' },
] as const;
type Mode = (typeof MODES)[number]['id'];
const MODULES: Record<string, (() => Promise<(on: boolean) => unknown>) | undefined> = {
  edit: async () => (await import('/lib/editor.js')).setEditing,
  measure: async () => (await import('/lib/measure.js')).setMeasuring,
  comment: async () => (await import('/lib/comments.js')).setCommenting,
};

// a mode of the toolbar: the URL, the tab's storage and a message can name anything
const isMode = (value: string | null): value is Mode => MODES.some((mode) => mode.id === value);

function askedMode() {
  const named = params.get('mode');
  if (isMode(named)) return named;
  if (params.get('edit') === '1') return 'edit';
  if (params.get('measure') === '1') return 'measure';
  if (params.get('comment-mode') === '1' || params.get('comment')) return 'comment';
  // In the frame the page starts in Preview (its toolbar collapsed), whatever mode the tab was in
  if (params.get('toolbar') === 'collapsed') return 'preview';
  return sessionStorage.getItem('design.mode') ?? 'preview';
}

let mode = 'preview';
let toolbar: HTMLElement | null = null;

// The mode: the previous one stops, the new one starts; the URL, the tab and the overlays follow
export async function setMode(next: string, { share = true } = {}) {
  if (next === mode || !isMode(next)) return;
  if (MODULES[mode]) (await MODULES[mode]!())(false);
  mode = next;
  document.documentElement.dataset.tkMode = mode; // read by the dialogs opened over this page (overlays)
  if (window === window.top) sessionStorage.setItem('design.mode', mode);
  if (MODULES[mode]) (await MODULES[mode]!())(true);
  if (toolbar) {
    toolbar.querySelectorAll<HTMLElement>('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    toolbar.querySelector<HTMLElement>('.tk-floating-toolbar__save')!.hidden = mode !== 'edit';
  }
  if (!document.documentElement.dataset.embed) {
    const url = new URL(location.href);
    ['edit', 'measure', 'comment-mode'].forEach((name) => url.searchParams.delete(name));
    if (mode === 'preview') url.searchParams.delete('mode');
    else url.searchParams.set('mode', mode);
    history.replaceState(history.state, '', url);
  }
  if (share) document.querySelectorAll<HTMLIFrameElement>('iframe.design-overlay').forEach((frame) => frame.contentWindow?.postMessage({ designMode: mode }, location.origin));
}
export const currentMode = () => mode;

// In a dialog opened over the page (an overlay) there is no toolbar: the mode follows the page under it
export async function startEmbedded() {
  // parsed, not checked: setMode ignores what is no mode
  addEventListener('message', (event: MessageEvent<{ designMode?: string } | null>) => event.origin === location.origin && event.data?.designMode && setMode(event.data.designMode, { share: false }));
  let underneath = 'preview';
  try {
    underneath = parent.document.documentElement.dataset.tkMode ?? 'preview';
  } catch {
    // not the same origin: Preview
  }
  await setMode(underneath, { share: false });
}

export interface ToolbarPage {
  config: DesignConfig;
  language: string;
  states: string[];
  /** the state shown; none when the page declares no state */
  state: string | undefined;
  themes: Theme[];
  shownTheme: string;
}

export async function startToolbar({ config, language, states, state, themes, shownTheme }: ToolbarPage) {
  const option = (value: string, label: string, selected: string | undefined) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
  const pagePath = location.pathname;
  const shown = entryOfPath(config, pagePath);
  const name = shown ? (shown.kind === 'page' ? shown.entry.title : shown.entry.id) : spaceOfPath(pagePath) !== null && /\/spec\//.test(pagePath) ? tt('board.spec-card') : pagePath;
  const comments: Comment[] = await fetch('/__comments').then((response) => (response.ok ? response.json() : []), () => []);
  const open = comments.filter((comment) => comment.page === pagePath && comment.status === 'open').length;
  const top = localStorage.getItem('design.toolbar-position') === 'top';
  const collapsed = params.get('toolbar') === 'collapsed' || localStorage.getItem('design.toolbar-collapsed') === '1';
  const element = document.createElement('div');
  element.className = `tk-floating-toolbar${top ? ' tk-floating-toolbar--top' : ''}`;
  element.dataset.collapsed = String(collapsed);
  element.setAttribute('role', 'toolbar');
  element.setAttribute('aria-label', tt('toolbar.label'));
  element.innerHTML = `
    <button type="button" class="tk-floating-toolbar__restore" data-toolbar-toggle aria-label="${esc(tt('toolbar.expand'))}" title="${esc(tt('toolbar.expand'))}">${icon('logo', 'lg')}</button>
    <div class="tk-floating-toolbar__body">
      <button type="button" class="tk-floating-toolbar__grip" data-toolbar-grip aria-label="${esc(tt('toolbar.move'))}" title="${esc(tt('toolbar.move'))}">${icon('grip', 'sm')}</button>
      <div class="tk-floating-toolbar__group tk-floating-toolbar__context">
        <a class="tk-floating-toolbar__page" href="/?lang=${esc(language)}" title="${esc(tt('toolbar.back-to-board'))}">${icon(shown?.kind === 'component' ? 'component' : 'page', 'sm')}<span>${esc(name)}</span></a>
        <label class="tk-floating-toolbar__state">${icon('layers', 'sm')}<span class="tk-visually-hidden">${esc(tt('toolbar.state'))}</span>
          <select class="tk-floating-toolbar__select" data-state-select>${states.map((value) => option(value, value, state)).join('')}</select>
        </label>
      </div>
      <span class="tk-floating-toolbar__divider"></span>
      <div class="tk-floating-toolbar__modes" role="group" aria-label="${esc(tt('toolbar.modes'))}">${MODES.map((item) => `<button type="button" class="tk-floating-toolbar__mode" data-mode="${item.id}" aria-pressed="${item.id === 'preview'}" title="${esc(tt(item.label))} (${item.key})">${icon(item.icon)}<span class="tk-floating-toolbar__mode-label">${esc(tt(item.label))}</span><kbd class="tk-floating-toolbar__key">${item.key}</kbd></button>`).join('')}</div>
      <span class="tk-floating-toolbar__divider tk-floating-toolbar__save-divider"></span>
      <div class="tk-floating-toolbar__group tk-floating-toolbar__save" data-unsaved="0" hidden>
        <span class="tk-floating-toolbar__pending">${esc(tt('toolbar.unsaved.other', { n: 0 }))}</span>
        <button type="button" class="tk-button tk-button--ghost tk-button--sm" data-toolbar-discard disabled><span>${esc(tt('common.discard'))}</span></button>
        <button type="button" class="tk-button tk-button--primary tk-button--sm" data-toolbar-save disabled>${icon('check', 'sm')}<span>${esc(tt('common.save'))}</span></button>
      </div>
      <span class="tk-floating-toolbar__divider"></span>
      <div class="tk-floating-toolbar__group">
        <a class="tk-floating-toolbar__icon" href="/frame/?page=${encodeURIComponent(pagePath)}" aria-label="${esc(tt('toolbar.frame'))}" title="${esc(tt('toolbar.frame'))}">${icon('frame')}</a>
        <button type="button" class="tk-floating-toolbar__icon" data-page-comments aria-label="${esc(tt('toolbar.page-comments', { n: open }))}" title="${esc(tt('toolbar.page-comments', { n: open }))}">${icon('comment')}${open ? `<span class="tk-floating-toolbar__badge">${open}</span>` : ''}</button>
        <div class="tk-floating-toolbar__menu-host">
          <button type="button" class="tk-floating-toolbar__icon" data-toolbar-menu aria-expanded="false" aria-haspopup="dialog" aria-label="${esc(tt('toolbar.view'))}" title="${esc(tt('toolbar.view'))}">${icon('settings')}</button>
          <div class="tk-floating-toolbar__menu" role="dialog" aria-label="${esc(tt('toolbar.view'))}" hidden>
            <p class="tk-eyebrow">${esc(tt('toolbar.view'))}</p>
            <label class="tk-floating-toolbar__menu-row">${icon('globe', 'sm')}<span>${esc(tt('toolbar.design-language'))}</span><select class="tk-floating-toolbar__select" data-design-lang>${config.languages.map((code) => option(code, languageName(code), language)).join('')}</select></label>
            ${themes.length > 1 ? `<label class="tk-floating-toolbar__menu-row">${icon('themes', 'sm')}<span>${esc(tt('toolbar.theme'))}</span><select class="tk-floating-toolbar__select" data-theme-preview>${themes.map((theme) => option(theme.id, theme.id === (config.theme ?? 'base') ? `${theme.title} · ${tt('toolbar.theme.app')}` : theme.title, shownTheme)).join('')}</select></label>` : ''}
            <label class="tk-floating-toolbar__menu-row">${icon('settings', 'sm')}<span>${esc(tt('toolbar.toolkit-language'))}</span><select class="tk-floating-toolbar__select" data-toolkit-lang-select>${Object.entries(TOOLKIT_LANGUAGES).map(([code, label]) => option(code, label, toolkitLanguage)).join('')}</select></label>
            <hr class="tk-floating-toolbar__rule">
            <a class="tk-floating-toolbar__menu-row tk-floating-toolbar__menu-link" href="/preferences/">${icon('settings', 'sm')}<span>${esc(tt('toolbar.preferences'))}</span></a>
            <button type="button" class="tk-floating-toolbar__menu-row tk-floating-toolbar__menu-link" data-shortcuts>${icon('keyboard', 'sm')}<span>${esc(tt('toolbar.shortcuts'))}</span><kbd class="tk-kbd">?</kbd></button>
          </div>
        </div>
        <button type="button" class="tk-floating-toolbar__icon" data-toolbar-toggle aria-label="${esc(tt('toolbar.collapse'))}" title="${esc(tt('toolbar.collapse'))} (.)">${icon(top ? 'expand' : 'collapse')}</button>
      </div>
    </div>`;
  ui.root.append(element);
  toolbar = element;
  startMoving(element);

  element.addEventListener('click', async (event) => {
    if ((event.target as Element).closest('[data-toolbar-grip]')) return;
    if ((event.target as Element).closest('[data-toolbar-toggle]')) {
      if (dragged) return (dragged = false);
      return toggleCollapsed();
    }
    const pick = (event.target as Element).closest<HTMLElement>('[data-mode]');
    if (pick) return setMode(pick.dataset.mode!);
    if ((event.target as Element).closest('[data-toolbar-save]')) return dispatchEvent(new Event('tk-save'));
    if ((event.target as Element).closest('[data-toolbar-discard]')) return dispatchEvent(new Event('tk-discard'));
    if ((event.target as Element).closest('[data-page-comments]')) {
      await setMode('comment');
      return (await import('/lib/comments.js')).showPageComments();
    }
    if ((event.target as Element).closest('[data-shortcuts]')) return showShortcuts();
    const menuButton = (event.target as Element).closest('[data-toolbar-menu]');
    const menu = element.querySelector<HTMLElement>('.tk-floating-toolbar__menu')!;
    if (menuButton) {
      menu.hidden = !menu.hidden;
      menuButton.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) fitInWindow(menu);
    } else if (!(event.target as Element).closest('.tk-floating-toolbar__menu')) closeMenu();
  });
  element.addEventListener('change', (event) => {
    const select = event.target as HTMLSelectElement; // the only fields of the toolbar are selects
    const url = new URL(location.href);
    if (select.matches('[data-state-select]')) url.searchParams.set('state', select.value);
    else if (select.matches('[data-design-lang]')) {
      localStorage.setItem('design.lang', select.value);
      url.searchParams.set('lang', select.value);
    } else if (select.matches('[data-theme-preview]')) {
      localStorage.setItem('design.theme', select.value); // a preview in this browser, never the theme of the application
      url.searchParams.delete('theme');
    } else if (select.matches('[data-toolkit-lang-select]')) {
      localStorage.setItem('design.toolkit-lang', select.value);
    } else return;
    location.href = url.href;
  });
  // a click on the page closes the menu, even when a mode stops the click (capture)
  document.addEventListener('click', (event) => event.target !== ui.host && closeMenu(), true);

  addEventListener('tk-unsaved', (event) => showUnsaved((event as CustomEvent<{ count: number }>).detail.count));
  addEventListener('tk-close-mode', () => setMode('preview'));
  if (!collapsed && window === window.top && !localStorage.getItem('design.toolbar-intro')) showCoach(element);
  addEventListener('keydown', onKey);
  await setMode(askedMode());
}

// A design language by its own name (fr: Français), else its code
function languageName(code: string) {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return name ? name[0]!.toUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

// The first visit: a card above the toolbar that introduces it, until "Got it"
function showCoach(toolbarElement: HTMLElement) {
  const card = document.createElement('aside');
  card.className = 'tk-coach';
  card.setAttribute('aria-label', tt('coach.title'));
  card.innerHTML = `<p class="tk-eyebrow">${esc(tt('coach.eyebrow'))}</p><h2>${esc(tt('coach.title'))}</h2>
    <ul class="tk-coach__list">
      <li><kbd class="tk-kbd">P</kbd><kbd class="tk-kbd">E</kbd><kbd class="tk-kbd">M</kbd><kbd class="tk-kbd">C</kbd><span>${esc(tt('coach.modes'))}</span></li>
      <li><kbd class="tk-kbd">.</kbd><span>${esc(tt('coach.collapse'))}</span></li>
      <li><kbd class="tk-kbd">?</kbd><span>${esc(tt('coach.shortcuts'))}</span></li>
    </ul>
    <button type="button" class="tk-button tk-button--primary tk-button--sm" data-coach-ok><span>${esc(tt('coach.ok'))}</span></button>`;
  toolbarElement.after(card);
  card.querySelector('[data-coach-ok]')!.addEventListener('click', () => {
    localStorage.setItem('design.toolbar-intro', 'seen');
    card.remove();
  });
}

const closeMenu = () => {
  const menu = toolbar?.querySelector<HTMLElement>('.tk-floating-toolbar__menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  toolbar!.querySelector('[data-toolbar-menu]')!.setAttribute('aria-expanded', 'false');
};

function toggleCollapsed() {
  const collapsed = toolbar!.dataset.collapsed !== 'true';
  toolbar!.dataset.collapsed = String(collapsed);
  keepInside();
  (collapsed ? toolbar!.querySelector<HTMLElement>('.tk-floating-toolbar__restore') : toolbar!.querySelector<HTMLElement>('[data-toolbar-toggle]:not(.tk-floating-toolbar__restore)'))?.focus();
}

// -- moving the toolbar: its top left corner is kept in this browser, and kept inside the window
const PLACE = 'design.toolbar-place';
let dragged = false;
let wanted: { x: number; y: number } | null = null; // where the owner put it: a narrower window pushes it inside, a wider one gives that place back

function startMoving(element: HTMLElement) {
  // parsed, not checked: what this browser kept (its two numbers are tested)
  const saved: { x: number; y: number } | null = JSON.parse(localStorage.getItem(PLACE) ?? 'null');
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    wanted = saved;
    // measured once its stylesheet is loaded (unstyled, its size is wrong); hidden until then so it does not jump
    element.style.visibility = 'hidden';
    stylesReady.then(() => {
      keepInside();
      element.style.visibility = '';
    });
  }
  // The pointer leaves the toolbar at once while dragging: its moves are followed on the window until it is released
  let start: { id: number; x: number; y: number; dx: number; dy: number; moving: boolean } | null = null;
  element.addEventListener('pointerdown', (event) => {
    const handle = (event.target as Element).closest('[data-toolbar-grip], .tk-floating-toolbar__restore');
    if (!handle || event.button !== 0) return;
    const box = element.getBoundingClientRect();
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: event.clientX - box.left, dy: event.clientY - box.top, moving: false };
    dragged = false;
    event.preventDefault(); // no text selection while dragging
    addEventListener('pointermove', follow, true);
    addEventListener('pointerup', stop, true);
    addEventListener('pointercancel', stop, true);
  });
  const follow = (event: PointerEvent) => {
    if (!start || event.pointerId !== start.id) return;
    if (!start.moving) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
      start.moving = true;
      element.classList.add('tk-floating-toolbar--moving');
      closeMenu();
    }
    event.preventDefault();
    place(event.clientX - start.dx, event.clientY - start.dy, true);
  };
  const stop = (event: PointerEvent) => {
    if (!start || event.pointerId !== start.id) return;
    if (start.moving) {
      dragged = true; // the click that follows a drag of the round button does not open the toolbar
      setTimeout(() => (dragged = false), 0);
      element.classList.remove('tk-floating-toolbar--moving');
    }
    start = null;
    removeEventListener('pointermove', follow, true);
    removeEventListener('pointerup', stop, true);
    removeEventListener('pointercancel', stop, true);
  };
  element.addEventListener('dblclick', (event) => (event.target as Element).closest('[data-toolbar-grip]') && resetPlace());
  element.addEventListener('keydown', (event) => {
    if (!(event.target as Element).closest('[data-toolbar-grip], .tk-floating-toolbar__restore')) return;
    if (event.key === 'Home') {
      event.preventDefault();
      return resetPlace();
    }
    const step = event.shiftKey ? 64 : 16;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!move) return;
    event.preventDefault();
    event.stopPropagation();
    const box = element.getBoundingClientRect();
    place(box.left + move[0]!, box.top + move[1]!, true);
  });
  addEventListener('resize', keepInside);
}

// Puts the toolbar's top left corner at (x, y), inside the window; the menu opens below it in the upper half
function place(x: number, y: number, persist: boolean) {
  toolbar!.classList.add('tk-floating-toolbar--placed');
  // measured at the window's left edge, at its natural width (near the right edge it would be squeezed and wrap)
  Object.assign(toolbar!.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto', transform: 'none' }); // above every docked or narrow layout rule
  const box = toolbar!.getBoundingClientRect();
  const margin = 8;
  const left = Math.round(Math.min(Math.max(margin, x), Math.max(margin, innerWidth - box.width - margin)));
  const top = Math.round(Math.min(Math.max(margin, y), Math.max(margin, innerHeight - box.height - margin)));
  toolbar!.style.left = `${left}px`;
  toolbar!.style.top = `${top}px`;
  toolbar!.classList.toggle('tk-floating-toolbar--upper', top + box.height / 2 < innerHeight / 2);
  if (persist) save();
}

function save() {
  wanted = { x: parseFloat(toolbar!.style.left), y: parseFloat(toolbar!.style.top) };
  localStorage.setItem(PLACE, JSON.stringify(wanted));
}

function keepInside() {
  if (wanted) place(wanted.x, wanted.y, false);
}

// A menu of a moved toolbar stays inside the window (on a phone it would leave it by the left)
function fitInWindow(menu: HTMLElement) {
  menu.style.translate = '';
  if (!toolbar!.classList.contains('tk-floating-toolbar--placed')) return;
  const box = menu.getBoundingClientRect();
  const margin = 8;
  const shift = Math.max(0, margin - box.left) - Math.max(0, box.right - (innerWidth - margin));
  if (shift) menu.style.translate = `${Math.round(shift)}px 0`;
}

function resetPlace() {
  wanted = null;
  localStorage.removeItem(PLACE);
  toolbar!.classList.remove('tk-floating-toolbar--placed', 'tk-floating-toolbar--upper');
  (['left', 'top', 'right', 'bottom', 'transform'] as const).forEach((property) => (toolbar!.style[property] = ''));
}

function showUnsaved(count: number) {
  const group = toolbar!.querySelector<HTMLElement>('.tk-floating-toolbar__save')!;
  group.dataset.unsaved = String(count);
  group.querySelector('.tk-floating-toolbar__pending')!.textContent = tt(count === 1 ? 'toolbar.unsaved.one' : 'toolbar.unsaved.other', { n: count });
  group.querySelectorAll('button').forEach((button) => (button.disabled = count === 0));
}

// Keys: never while typing, never with Ctrl/⌘/Alt (except Ctrl S and Ctrl Z, handled by the Edit mode), and only when the
// single-key shortcuts are on (preferences)
function onKey(event: KeyboardEvent) {
  const typing = event.composedPath().some((node) => node instanceof HTMLElement && (node.matches('input, textarea, select') || node.isContentEditable));
  if (typing || event.ctrlKey || event.metaKey || event.altKey || ui.root.querySelector('.tk-dialog-backdrop')) return;
  if (localStorage.getItem('design.toolbar-keys') === 'off') return;
  const key = event.key.toLowerCase();
  const target = { p: 'preview', e: 'edit', m: 'measure', c: 'comment', escape: 'preview' }[key];
  if (target && !(key === 'escape' && mode === 'preview')) {
    event.preventDefault();
    return setMode(target);
  }
  if (key === '.') return toggleCollapsed();
  if (key === '?') return showShortcuts();
  if (key === '[' || key === ']') {
    const select = toolbar!.querySelector<HTMLSelectElement>('[data-state-select]')!;
    if (select.options.length < 2) return;
    select.selectedIndex = (select.selectedIndex + (key === ']' ? 1 : select.options.length - 1)) % select.options.length;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

async function showShortcuts() {
  closeMenu();
  const { infoDialog } = await import('/lib/ui.js');
  await infoDialog({ heading: tt('shortcuts.heading'), body: shortcutsTable() });
}
