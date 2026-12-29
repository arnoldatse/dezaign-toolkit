// The ✕ of a mode's panel (back to Preview: lib/details/screens/toolbar/ listens to tk-close-mode) and the listener of its click: whoever
// shows the button loads the listener.
import { tt } from './toolkit-i18n.js';
import { button } from './ui-html.js';

export const closeModeButton = () => button({ label: tt('mode.close'), icon: 'close', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-close-mode' });
document.addEventListener('click', (event) => (event.composedPath() as Partial<HTMLElement>[]).some((node) => node.dataset && 'closeMode' in node.dataset) && dispatchEvent(new Event('tk-close-mode')));
