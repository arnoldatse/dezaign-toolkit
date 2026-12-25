// The toolkit's toasts: a confirmation or an error under the top (design: design/components/toast; DC-001).
//   toast(text, { tone, action })
// The `!`: the action button of a toast is there only with an action.
import { tt } from './toolkit-i18n.js';
import { esc, icon } from './ui-html.js';
import { uiRoot } from './ui-root.js';

export type ToastTone = 'success' | 'info' | 'danger';

export interface ToastOptions {
  tone?: ToastTone | undefined;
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
