// The floating toolbar over every page, component demo and spec page of the design (design: design/components/floating-toolbar,
// DC-001). Three groups: where am I (the page, its state) | what am I doing (Preview, Edit, Measure, Comment: exclusive) |
// actions (Frame, this page's comments, the View menu, collapse). In Edit mode the unsaved changes, Discard and Save sit here.
// Keys: P, E, M, C pick a mode, Esc back to Preview, "." collapses, "[" and "]" change the state, "?" lists the shortcuts.
// The mode is kept for the tab (sessionStorage) and shared with the dialogs opened over the page (overlays, ?embed=1).
// URL: ?mode=edit|measure|comment (also the older ?edit=1, ?measure=1, ?comment-mode=1); ?toolbar=collapsed starts collapsed,
// ?toolbar=none shows no toolbar (the themes page's preview).
// Moving it: drag its grip (or the round button when it is collapsed) anywhere in the window, or focus the grip and use the
// arrow keys (Shift: farther); Home or a double-click puts it back. The place is kept in this browser (design.toolbar-place).
// The `!`: an element or a data-* attribute read is the one of the markup of the toolbar, of its intro card, or of the
// selector just matched.
import { tt } from '../../dom/toolkit-i18n.js';
import { ui } from '../../dom/ui-host.js';
import { shortcutsTable } from '../../dom/toolbar-shortcuts.js';
import { ListCommentsUseCase } from '../../../app/comments/use-cases.js';
import { ToolbarViewModel } from '../../../app/toolbar/view-model.js';
import { steppedIndex } from '../../../core/toolbar-mode.js';
import type { Mode } from '../../../core/toolbar-mode.js';
import type { DesignConfig, Theme } from '../../../core/design-config.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpCommentRepository } from '../../http/http-comments.js';
import { BrowserPreferences } from '../../storage/browser-preferences.js';
import { BrowserTabMemory } from '../../storage/tab-memory.js';
import { coachHtml, toolbarHtml } from './toolbar-html.js';
import { startMoving } from './toolbar-moving.js';
import type { ToolbarMoving } from './toolbar-moving.js';

const params = new URLSearchParams(location.search);
// the switch of a mode, loaded when it is first asked; Preview has none
const MODULES: Partial<Record<Mode, () => Promise<(on: boolean) => unknown>>> = {
  edit: async () => (await import('../modes/edit-mode.js')).setEditing,
  measure: async () => (await import('../modes/measure-mode.js')).setMeasuring,
  comment: async () => (await import('../modes/comment-mode.js')).setCommenting,
};

const comments = new ListCommentsUseCase(new HttpCommentRepository(new HttpClient((url, init) => fetch(url, init))));
const model = new ToolbarViewModel(
  { path: location.pathname, topWindow: window === window.top, embedded: Boolean(document.documentElement.dataset.embed), collapsedAsked: params.get('toolbar') === 'collapsed' },
  { preferences: new BrowserPreferences(localStorage), tab: new BrowserTabMemory(sessionStorage), comments, tools: { load: (mode) => MODULES[mode]?.() ?? null } },
);
// none in a dialog opened over a page: only the modes run there
let toolbar: HTMLElement | null = null;

// read by the dialogs opened over this page (overlays)
model.chosen.on(() => {
  document.documentElement.dataset.tkMode = model.mode;
});
model.changed.on(({ share }) => {
  if (toolbar) {
    toolbar.querySelectorAll<HTMLElement>('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === model.mode)));
    toolbar.querySelector<HTMLElement>('.tk-floating-toolbar__save')!.hidden = model.mode !== 'edit';
  }
  const address = model.addressOf(location.href);
  if (address !== null) history.replaceState(history.state, '', address);
  if (share) document.querySelectorAll<HTMLIFrameElement>('iframe.design-overlay').forEach((frame) => frame.contentWindow?.postMessage({ designMode: model.mode }, location.origin));
});

// The mode: the previous one stops, the new one starts; the URL, the tab and the overlays follow
export const setMode = (next: string, options?: { share?: boolean }) => model.setMode(next, options);
export const currentMode = () => model.mode;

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
  const pagePath = location.pathname;
  const page = model.describePage(config);
  const name = page.nameKey ? tt(page.nameKey) : page.name;
  const open = await model.openComments();
  const top = model.atTop();
  const element = document.createElement('div');
  element.className = `tk-floating-toolbar${top ? ' tk-floating-toolbar--top' : ''}`;
  element.dataset.collapsed = String(model.collapsed);
  element.setAttribute('role', 'toolbar');
  element.setAttribute('aria-label', tt('toolbar.label'));
  element.innerHTML = toolbarHtml({ config, language, states, state, themes, shownTheme, pagePath, name, kindIcon: page.kind, open, top });
  ui.root.append(element);
  toolbar = element;
  const moving = startMoving(element, model, () => closeMenu(element));
  model.collapsedChanged.on(() => showCollapsed(element, moving));

  listenToClicks(element, moving);
  listenToChoices(element);
  // a click on the page closes the menu, even when a mode stops the click (capture)
  document.addEventListener('click', (event) => event.target !== ui.host && closeMenu(element), true);

  addEventListener('tk-unsaved', (event) => showUnsaved(element, (event as CustomEvent<{ count: number }>).detail.count));
  addEventListener('tk-close-mode', () => setMode('preview'));
  if (model.showsIntro()) showCoach(element);
  addEventListener('keydown', (event) => onKey(event, element));
  await model.start(params);
}

function listenToClicks(element: HTMLElement, moving: ToolbarMoving) {
  element.addEventListener('click', async (event) => {
    const target = event.target as Element;
    if (target.closest('[data-toolbar-grip]')) return;
    if (target.closest('[data-toolbar-toggle]')) {
      if (model.takeDragClick()) return;
      return model.toggleCollapsed();
    }
    const pick = target.closest<HTMLElement>('[data-mode]');
    if (pick) return setMode(pick.dataset.mode!);
    if (target.closest('[data-toolbar-save]')) return dispatchEvent(new Event('tk-save'));
    if (target.closest('[data-toolbar-discard]')) return dispatchEvent(new Event('tk-discard'));
    if (target.closest('[data-page-comments]')) {
      await setMode('comment');
      return (await import('../modes/comment-mode.js')).showPageComments();
    }
    if (target.closest('[data-shortcuts]')) return showShortcuts(element);
    const menuButton = target.closest('[data-toolbar-menu]');
    const menu = element.querySelector<HTMLElement>('.tk-floating-toolbar__menu')!;
    if (menuButton) {
      menu.hidden = !menu.hidden;
      menuButton.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) moving.fitInWindow(menu);
    } else if (!target.closest('.tk-floating-toolbar__menu')) closeMenu(element);
  });
}

// the only fields of the toolbar are selects; each choice loads the page again
function listenToChoices(element: HTMLElement) {
  element.addEventListener('change', (event) => {
    const select = event.target as HTMLSelectElement;
    if (select.matches('[data-state-select]')) location.href = model.chooseState(location.href, select.value);
    else if (select.matches('[data-design-lang]')) location.href = model.chooseDesignLanguage(location.href, select.value);
    // a preview in this browser, never the theme of the application
    else if (select.matches('[data-theme-preview]')) location.href = model.chooseTheme(location.href, select.value);
    else if (select.matches('[data-toolkit-lang-select]')) location.href = model.chooseToolkitLanguage(location.href, select.value);
  });
}

// The first visit: a card above the toolbar that introduces it, until "Got it"
function showCoach(toolbarElement: HTMLElement) {
  const card = document.createElement('aside');
  card.className = 'tk-coach';
  card.setAttribute('aria-label', tt('coach.title'));
  card.innerHTML = coachHtml();
  toolbarElement.after(card);
  card.querySelector('[data-coach-ok]')!.addEventListener('click', () => {
    model.dismissIntro();
    card.remove();
  });
}

function closeMenu(element: HTMLElement) {
  const menu = element.querySelector<HTMLElement>('.tk-floating-toolbar__menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  element.querySelector('[data-toolbar-menu]')!.setAttribute('aria-expanded', 'false');
}

function showCollapsed(element: HTMLElement, moving: ToolbarMoving) {
  element.dataset.collapsed = String(model.collapsed);
  moving.keepInside();
  element.querySelector<HTMLElement>(model.collapsed ? '.tk-floating-toolbar__restore' : '[data-toolbar-toggle]:not(.tk-floating-toolbar__restore)')?.focus();
}

function showUnsaved(element: HTMLElement, count: number) {
  const group = element.querySelector<HTMLElement>('.tk-floating-toolbar__save')!;
  group.dataset.unsaved = String(count);
  group.querySelector('.tk-floating-toolbar__pending')!.textContent = tt(count === 1 ? 'toolbar.unsaved.one' : 'toolbar.unsaved.other', { n: count });
  group.querySelectorAll('button').forEach((button) => (button.disabled = count === 0));
}

// Keys: never while typing, never with Ctrl/⌘/Alt (except Ctrl S and Ctrl Z, handled by the Edit mode), and only when the
// single-key shortcuts are on (preferences)
function onKey(event: KeyboardEvent, element: HTMLElement) {
  const typing = event.composedPath().some((node) => node instanceof HTMLElement && (node.matches('input, textarea, select') || node.isContentEditable));
  if (typing || event.ctrlKey || event.metaKey || event.altKey || ui.root.querySelector('.tk-dialog-backdrop')) return;
  const action = model.actionOf(event.key);
  if (action?.kind === 'mode') {
    event.preventDefault();
    return setMode(action.mode);
  }
  if (action?.kind === 'collapse') return model.toggleCollapsed();
  if (action?.kind === 'shortcuts') return showShortcuts(element);
  if (action?.kind === 'state') {
    const select = element.querySelector<HTMLSelectElement>('[data-state-select]')!;
    if (select.options.length < 2) return;
    select.selectedIndex = steppedIndex(select.selectedIndex, action.step, select.options.length);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

async function showShortcuts(element: HTMLElement) {
  closeMenu(element);
  const { infoDialog } = await import('../../dom/ui.js');
  await infoDialog({ heading: tt('shortcuts.heading'), body: shortcutsTable() });
}
