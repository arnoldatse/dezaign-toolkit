// The toolkit's own dialogs (design: design/components/dialog; DC-001): never confirm() nor prompt().
//   await confirmDialog({ … })            true or false
//   await promptDialog({ … })             the text typed, or null
// The `!`: a dialog has at least its close button.
import { tt } from './toolkit-i18n.js';
import { button, esc, icon } from './ui-html.js';
import type { ButtonOptions } from './ui-html.js';
import { uiRoot } from './ui-root.js';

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
