// The Notifier port on the toolkit's toasts: the text of a notice is written here, in the toolkit's language.
import type { Notifier } from '../../app/shared/ports.js';
import { tt } from './toolkit-i18n.js';
import { toast } from './ui.js';

export const notifier: Notifier = {
  say: ({ key, params, tone, action }) => toast(tt(key, params), { tone, action: action && { label: tt(action.key), run: action.run } }),
};
