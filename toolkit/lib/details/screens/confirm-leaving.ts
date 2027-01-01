// The question asked before what has changes not saved is left: the canvases and the documents ask it alike.
import { tt } from '../dom/toolkit-i18n.js';
import { confirmDialog, esc } from '../dom/ui.js';

/** `body`: the key of the text that says what is left. */
export function confirmLeaving(body: string): Promise<boolean> {
  return confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt(body))}</p>`, action: tt('wireframes.leave.confirm') });
}
