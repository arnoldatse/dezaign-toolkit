// The toolkit's shared interface helpers (lib/): icons, buttons, dialogs, toasts and the appearance (dark or light).
// The design of these pieces is in design/ (components icon, button, dialog, toast; DC-001). Not part of any design.
//   icon('board')                         an SVG in currentColor
//   button({ label, icon, variant… })    the markup of a .tk-button
//   await confirmDialog({ … })            true or false, in the toolkit's own dialog (never confirm())
//   await promptDialog({ … })             the text typed, or null (never prompt())
//   toast(text, { tone, action })         a confirmation or an error under the top
//   setUiRoot(root)                       where dialogs and toasts go (a shadow root on the design's pages)
//   applyAppearance(element)              dark, light or the system's, from the preferences (localStorage)
// The `!`: an element read is in the markup the same function (or segmented) writes, a dialog has at least its close button,
// and the action button of a toast is there only with an action.
import { tt } from '/lib/toolkit-i18n.js';

export const ICONS: Record<string, string> = {
  board: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
  page: '<path d="M4 1.5h5.5L12 4v10.5H4z"/><path d="M9.5 1.5V4H12"/>',
  component: '<path d="M8 1.5 11 4.5 8 7.5 5 4.5z"/><path d="M8 8.5 11 11.5 8 14.5 5 11.5z"/><path d="M4.5 5 1.5 8l3 3"/><path d="M11.5 5l3 3-3 3"/>',
  spec: '<path d="M3 2.5h10v11H3z"/><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3"/>',
  diagram: '<rect x="1.5" y="2" width="5" height="4" rx="1"/><rect x="9.5" y="2" width="5" height="4" rx="1"/><rect x="5.5" y="10" width="5" height="4" rx="1"/><path d="M4 6v2h8V6M8 8v2"/>',
  document: '<path d="M4 1.5h5.5L12 4v10.5H4z"/><path d="M9.5 1.5V4H12M6 7.5h4M6 10h4"/>',
  folder: '<path d="M1.5 4.5V13h13V5.5H8L6.5 3.5h-5z"/>',
  wireframe: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke-dasharray="2 1.5"/><path d="M4 5.5h4.5M4 8.5h8M4 11h3"/>',
  themes: '<circle cx="8" cy="8" r="6"/><path d="M8 2a6 6 0 0 0 0 12z" fill="currentColor"/>',
  comment: '<path d="M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z"/>',
  settings: '<path d="M6.9 1.5h2.2l.4 1.8 1.2.6 1.6-.9 1.6 1.6-.9 1.6.5 1.2 1.9.5v2.2l-1.9.5-.5 1.2.9 1.6-1.6 1.6-1.6-.9-1.2.5-.4 1.9H6.9l-.4-1.9-1.2-.5-1.6.9-1.6-1.6.9-1.6-.5-1.2-1.9-.5V6.9l1.9-.5.5-1.2-.9-1.6 1.6-1.6 1.6.9 1.2-.6z"/><circle cx="8" cy="8" r="2"/>',
  pin: '<path d="M10 1.5 14.5 6l-2 .5-2.5 2.5.5 3-1.5 1.5-3-3-3.5 3.5M5 7.5l3-3L8.5 2z"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/>',
  edit: '<path d="M10.5 2.5 13.5 5.5 5.5 13.5H2.5V10.5z"/><path d="m9 4 3 3"/>',
  measure: '<path d="M1.5 10.5 10.5 1.5l4 4-9 9z"/><path d="m4.5 7.5 1.5 1.5M6.5 5.5l1.5 1.5M8.5 3.5 10 5"/>',
  cursor: '<path d="M3 2.5 12.5 7 8.5 8.5 7 12.5z"/>',
  frame: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.5"/><path d="M7 12.5h2"/>',
  phone: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.5"/><path d="M7 12.5h2"/>',
  tablet: '<rect x="2.5" y="1.5" width="11" height="13" rx="1.5"/><path d="M7 12.5h2"/>',
  desktop: '<rect x="1.5" y="2.5" width="13" height="9" rx="1"/><path d="M5.5 14h5M8 11.5V14"/>',
  window: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 5.5h13"/><circle cx="3.5" cy="4" r=".4"/><circle cx="5" cy="4" r=".4"/>',
  browser: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 5.5h13M6 4h6"/>',
  globe: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2 2.5 4 2.5 6s-.5 4-2.5 6c-2-2-2.5-4-2.5-6S6 4 8 2z"/>',
  layers: '<path d="M8 2 14 5 8 8 2 5z"/><path d="m2 8 6 3 6-3"/><path d="m2 11 6 3 6-3"/>',
  'chevron-down': '<path d="m4 6 4 4 4-4"/>',
  'chevron-right': '<path d="m6 4 4 4-4 4"/>',
  'chevron-left': '<path d="m10 4-4 4 4 4"/>',
  'chevron-up': '<path d="m4 10 4-4 4 4"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  fit: '<path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"/>',
  more: '<circle cx="3.5" cy="8" r=".8"/><circle cx="8" cy="8" r=".8"/><circle cx="12.5" cy="8" r=".8"/>',
  undo: '<path d="M5.5 4 2.5 7l3 3"/><path d="M2.5 7h7a4 4 0 0 1 0 8H7"/>',
  check: '<path d="m3 8.5 3 3 7-7"/>',
  rotate: '<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M13 2v3h-3"/>',
  eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  keyboard: '<rect x="1.5" y="4" width="13" height="8" rx="1.5"/><path d="M4 6.5h.01M6.5 6.5h.01M9 6.5h.01M11.5 6.5h.01M5 9.5h6"/>',
  collapse: '<path d="m4 6 4 4 4-4"/><path d="M3 13h10"/>',
  expand: '<path d="m4 10 4-4 4 4"/><path d="M3 3h10"/>',
  grip: '<circle cx="6" cy="4" r=".8"/><circle cx="10" cy="4" r=".8"/><circle cx="6" cy="8" r=".8"/><circle cx="10" cy="8" r=".8"/><circle cx="6" cy="12" r=".8"/><circle cx="10" cy="12" r=".8"/>',
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>',
  moon: '<path d="M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7z"/>',
  filter: '<path d="M2 3h12L9.5 8.5V13l-3-1.5v-3z"/>',
  external: '<path d="M9 2.5h4.5V7M13.5 2.5 7 9M11.5 9.5v4h-9v-9h4"/>',
  trash: '<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4"/>',
  reopen: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.5 2v3h3"/>',
  sidebar: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M5.5 2.5v11"/>',
  inspector: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M10.5 2.5v11"/>',
  copy: '<rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V2.5H2.5V11H5"/>',
  link: '<path d="M7 9a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8"/><path d="M9 7a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8"/>',
  warning: '<path d="M8 2 14.5 13.5h-13z"/><path d="M8 6.5v3M8 11.5h.01"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.5v3.5M8 5h.01"/>',
  dot: '<circle cx="8" cy="8" r="3" fill="currentColor"/>',
  logo: '<path d="M2.5 2.5h6a5.5 5.5 0 0 1 0 11h-6z"/><path d="M6 6.5h2.5a1.5 1.5 0 0 1 0 3H6z" fill="currentColor"/>',
};

export function icon(name: string, size = 'md') {
  return `<svg class="tk-icon tk-icon--${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] ?? ICONS.dot}</svg>`;
}

export const esc = (text: unknown): string => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c as '&' | '<' | '>' | '"' | "'"]);

export interface ButtonOptions {
  label: string;
  icon?: string;
  variant?: string;
  size?: string;
  iconOnly?: boolean;
  shortcut?: string;
  attrs?: string;
  href?: string;
}

// label: the text (already translated); iconOnly: the label becomes the name and the tooltip
export function button({ label, icon: iconName, variant = 'secondary', size = 'md', iconOnly = false, shortcut, attrs = '', href }: ButtonOptions) {
  const classes = `tk-button tk-button--${variant} tk-button--${size}${iconOnly ? ' tk-button--icon' : ''}`;
  const name = iconOnly ? ` aria-label="${esc(label)}" title="${esc(label)}"` : '';
  const inner = `${iconName ? icon(iconName) : ''}${iconOnly ? '' : `<span class="tk-button__label">${esc(label)}</span>`}${shortcut ? `<kbd class="tk-button__shortcut">${esc(shortcut)}</kbd>` : ''}`;
  return href ? `<a class="${classes}" href="${esc(href)}"${name} ${attrs}>${inner}</a>` : `<button type="button" class="${classes}"${name} ${attrs}>${inner}</button>`;
}

// A status badge; tone by status: draft neutral, review warning, validated success; open warning, resolved info, done success
// TONE has no prototype: "constructor" is a status it does not have (the type says so, past what an object has)
export const TONE = { __proto__: null, draft: 'neutral', review: 'warning', validated: 'success', open: 'warning', resolved: 'info', done: 'success' } as object as { readonly constructor?: string; readonly [status: string]: string | undefined };
export function badge(text: unknown, tone = 'neutral', dot = false) {
  return `<span class="tk-badge tk-badge--${tone}">${dot ? '<span class="tk-badge__dot"></span>' : ''}<span>${esc(text)}</span></span>`;
}

let uiRoot: HTMLElement = document.body;
export function setUiRoot(root: HTMLElement) {
  uiRoot = root;
}

interface DialogAction extends ButtonOptions {
  value: string;
}

export interface InfoDialogOptions {
  heading: string;
  /** HTML */
  body?: string | undefined;
}

export interface ConfirmDialogOptions extends InfoDialogOptions {
  /** the label of the button that accepts */
  action: string;
  tone?: string;
}

export interface PromptDialogOptions extends InfoDialogOptions {
  label: string;
  value?: string;
  action: string;
  multiline?: boolean;
  hint?: string;
}

// -- dialogs: the focus goes in, stays in (Tab, Shift+Tab), Escape and the backdrop cancel, the focus returns to the opener
function openDialog({ heading, body = '', tone = 'default', actions }: InfoDialogOptions & { tone?: string; actions: DialogAction[] }): Promise<string | null> {
  const focusRoot = uiRoot.getRootNode() as Document | ShadowRoot; // the shadow root on a design page, the document on a toolkit screen
  const opener: (Element & { focus?: () => void }) | null = focusRoot.activeElement ?? document.activeElement;
  const backdrop: HTMLDivElement & { dialog?: HTMLElement } = document.createElement('div');
  backdrop.className = 'tk-dialog-backdrop';
  backdrop.innerHTML = `
    <section class="tk-dialog tk-dialog--${tone}" role="dialog" aria-modal="true" aria-label="${esc(heading)}">
      <header class="tk-dialog__header">
        ${tone === 'danger' || tone === 'warning' ? `<span class="tk-dialog__icon">${icon('warning')}</span>` : ''}
        <h2 class="tk-dialog__heading">${esc(heading)}</h2>
        <button type="button" class="tk-dialog__close" data-dialog-value="" aria-label="${esc(tt('common.close'))}" title="${esc(tt('common.close'))}">${icon('close')}</button>
      </header>
      <div class="tk-dialog__body">${body}</div>
      <footer class="tk-dialog__actions">${actions.map((action) => button({ ...action, attrs: `data-dialog-value="${esc(action.value)}"` })).join('')}</footer>
    </section>`;
  uiRoot.append(backdrop);
  const dialog = backdrop.querySelector<HTMLElement>('.tk-dialog')!;
  const focusables = () => [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input, select, textarea')];
  (dialog.querySelector<HTMLElement>('input, textarea, select') ?? dialog.querySelector<HTMLElement>('.tk-button--primary, .tk-button--danger') ?? focusables()[0])?.focus();
  return new Promise((done) => {
    const close = (value: string | null) => {
      backdrop.remove();
      opener?.focus?.();
      done(value);
    };
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) return close(null);
      const choice = (event.target as Element).closest<HTMLElement>('[data-dialog-value]');
      if (choice) close(choice.dataset.dialogValue || null);
    });
    backdrop.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') return close(null);
      if (event.key === 'Enter' && (event.target as Element).matches('input')) {
        // the Enter that validates must not also click the opener the focus returns to (it would open the dialog again)
        event.preventDefault();
        return close(dialog.querySelector<HTMLElement>('.tk-button--primary')?.dataset.dialogValue ?? null);
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      const [first, last] = [items[0], items.at(-1)];
      const active = focusRoot.activeElement ?? document.activeElement;
      if (event.shiftKey && active === first) (event.preventDefault(), last!.focus());
      else if (!event.shiftKey && active === last) (event.preventDefault(), first!.focus());
    });
    backdrop.dialog = dialog;
  });
}

// What will change, said in the body; tone "warning" for a change that spreads, "danger" for a deletion
export async function confirmDialog({ heading, body, action, tone = 'warning' }: ConfirmDialogOptions): Promise<boolean> {
  const value = await openDialog({ heading, body, tone, actions: [{ label: tt('common.cancel'), value: '' }, { label: action, variant: tone === 'danger' ? 'danger' : 'primary', value: 'ok' }] });
  return value === 'ok';
}

// Information only (the shortcuts): one Close button
export async function infoDialog({ heading, body }: InfoDialogOptions) {
  await openDialog({ heading, body, tone: 'default', actions: [{ label: tt('common.close'), variant: 'primary', value: 'ok' }] });
}

// A text to type (a theme's name, a comment's text); null when cancelled
export async function promptDialog({ heading, body = '', label, value = '', action, multiline = false, hint = '' }: PromptDialogOptions): Promise<string | null> {
  let typed = value;
  const field = multiline
    ? `<textarea class="tk-input tk-dialog__textarea" rows="4" data-dialog-field>${esc(value)}</textarea>`
    : `<input class="tk-input" data-dialog-field value="${esc(value)}">`;
  const pending = openDialog({
    heading,
    tone: 'default',
    body: `${body}<label class="tk-field"><span class="tk-field__label">${esc(label)}</span>${field}</label>${hint ? `<span class="tk-text-muted tk-mono" data-dialog-hint>${esc(hint)}</span>` : ''}`,
    actions: [{ label: tt('common.cancel'), value: '' }, { label: action, variant: 'primary', value: 'ok' }],
  });
  const input = uiRoot.querySelector<HTMLInputElement | HTMLTextAreaElement>('.tk-dialog-backdrop:last-child [data-dialog-field]');
  input?.addEventListener('input', () => (typed = input.value));
  return (await pending) === 'ok' && typed.trim() ? typed.trim() : null;
}

// The dialog's hint can follow what is typed (the file a new theme will be written to)
export function dialogField() {
  return uiRoot.querySelector<HTMLInputElement | HTMLTextAreaElement>('.tk-dialog-backdrop:last-child [data-dialog-field]');
}

export type ToastTone = 'success' | 'info' | 'danger';

export interface ToastOptions {
  tone?: ToastTone;
  action?: { label: string; run: () => void } | undefined;
}

// -- toasts: success and info leave after 4 s, an error stays until closed
const TOAST_ICON = { success: 'check', info: 'info', danger: 'warning' };
export function toast(text: string, { tone = 'success', action }: ToastOptions = {}) {
  uiRoot.querySelector('.tk-toast')?.remove();
  const element = document.createElement('div');
  element.className = `tk-toast tk-toast--${tone}`;
  element.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  element.innerHTML = `<span class="tk-toast__icon">${icon(TOAST_ICON[tone])}</span><span class="tk-toast__message">${esc(text)}</span>${action ? `<button type="button" class="tk-toast__action">${esc(action.label)}</button>` : ''}${tone === 'danger' ? `<button type="button" class="tk-toast__action" data-toast-close aria-label="${esc(tt('common.close'))}">${icon('close', 'sm')}</button>` : ''}`;
  uiRoot.append(element);
  element.querySelector('.tk-toast__action:not([data-toast-close])')?.addEventListener('click', () => {
    element.remove();
    action!.run();
  });
  element.querySelector('[data-toast-close]')?.addEventListener('click', () => element.remove());
  if (tone !== 'danger') setTimeout(() => element.remove(), 4000);
}

// The ✕ of a mode's panel: back to Preview (lib/toolbar.ts listens)
export const closeModeButton = () => button({ label: tt('mode.close'), icon: 'close', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-close-mode' });
document.addEventListener('click', (event) => (event.composedPath() as Partial<HTMLElement>[]).some((node) => node.dataset && 'closeMode' in node.dataset) && dispatchEvent(new Event('tk-close-mode')));

export interface SegmentedOption {
  value: string;
  label: string;
  icon?: string;
  shortcut?: string;
}

export interface SegmentedOptions {
  label: string;
  /** the value of the option that is picked */
  value: string;
  options: SegmentedOption[];
  size?: string;
  iconOnly?: boolean;
  attrs?: string;
}

// -- segmented choices: <div class="tk-segmented">…<button class="tk-segmented__option" data-value aria-pressed>; a click picks
export function segmented({ label, value, options, size = 'md', iconOnly = false, attrs = '' }: SegmentedOptions) {
  return `<div class="tk-segmented tk-segmented--${size}${iconOnly ? ' tk-segmented--icons' : ''}" role="group" aria-label="${esc(label)}" ${attrs}>${options
    .map((option) => `<button type="button" class="tk-segmented__option" data-value="${esc(option.value)}" aria-pressed="${option.value === value}"${iconOnly ? ` aria-label="${esc(option.label)}" title="${esc(option.label)}"` : ''}>${option.icon ? icon(option.icon) : ''}${iconOnly ? '' : `<span>${esc(option.label)}</span>`}${option.shortcut && !iconOnly ? `<kbd class="tk-segmented__key">${esc(option.shortcut)}</kbd>` : ''}</button>`)
    .join('')}</div>`;
}

export function onSegmented(root: Node, handler: (value: string, group: HTMLElement) => void) {
  root.addEventListener('click', (event) => {
    const option = (event.target as Element).closest?.<HTMLElement>('.tk-segmented__option');
    if (!option) return;
    option.closest('.tk-segmented')!.querySelectorAll('.tk-segmented__option').forEach((other) => other.setAttribute('aria-pressed', String(other === option)));
    handler(option.dataset.value!, option.closest<HTMLElement>('.tk-segmented')!);
  });
}

// -- appearance of the toolkit: dark (default), light, or the system's; kept in this browser
export const appearance = () => localStorage.getItem('design.toolkit-appearance') ?? 'dark';
export function applyAppearance(element: HTMLElement = document.documentElement) {
  const chosen = appearance();
  const light = chosen === 'light' || (chosen === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  if (light) element.dataset.tkAppearance = 'light';
  else delete element.dataset.tkAppearance;
}

// -- dates written in ISO (comments' history), shown in the toolkit's language; a day without a time stays that day
export function formatDate(value: string | null | undefined, language = document.documentElement.dataset.toolkitLang ?? 'en') {
  if (!value) return '';
  const withTime = value.includes('T');
  const options: Intl.DateTimeFormatOptions = withTime ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(language, options).format(date);
}
