// The toolkit's keyboard shortcuts, as a table (the toolbar's "?" and the preferences). Design: design/components/shortcuts.
import { tt } from './toolkit-i18n.js';
import { esc } from './ui.js';
import { MODES } from '../../core/toolbar-mode.js';

type Shortcut = [label: string, keys: string[], otherKeys?: string[]];

export const SHORTCUTS: Shortcut[] = [
  // the letters of the modes are the toolbar's; Esc goes back to Preview too
  ...MODES.map(({ id, label, key }): Shortcut => (id === 'preview' ? [label, [key], ['Esc']] : [label, [key]])),
  ['shortcuts.collapse', ['.']],
  ['shortcuts.state', ['[', ']']],
  ['shortcuts.save', ['Ctrl', 'S']],
  ['shortcuts.undo', ['Ctrl', 'Z']],
  ['shortcuts.help', ['?']],
];
export const shortcutsTable = () => `<table class="tk-shortcuts"><tbody>${SHORTCUTS.map(([label, first, second]) => `<tr><th scope="row">${esc(tt(label))}</th><td>${first.map((key) => `<kbd class="tk-kbd">${esc(key)}</kbd>`).join(' ')}${second ? ` · ${second.map((key) => `<kbd class="tk-kbd">${esc(key)}</kbd>`).join(' ')}` : ''}</td></tr>`).join('')}</tbody></table>`;
