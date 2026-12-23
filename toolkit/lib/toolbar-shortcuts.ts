// The toolkit's keyboard shortcuts, as a table (the toolbar's "?" and the preferences). Design: design/components/shortcuts.
import { tt } from '/lib/toolkit-i18n.js';
import { esc } from '/lib/ui.js';

export const SHORTCUTS: [label: string, keys: string[], otherKeys?: string[]][] = [
  ['mode.preview', ['P'], ['Esc']],
  ['mode.edit', ['E']],
  ['mode.measure', ['M']],
  ['mode.comment', ['C']],
  ['shortcuts.collapse', ['.']],
  ['shortcuts.state', ['[', ']']],
  ['shortcuts.save', ['Ctrl', 'S']],
  ['shortcuts.undo', ['Ctrl', 'Z']],
  ['shortcuts.help', ['?']],
];
export const shortcutsTable = () => `<table class="tk-shortcuts"><tbody>${SHORTCUTS.map(([label, first, second]) => `<tr><th scope="row">${esc(tt(label))}</th><td>${first.map((key) => `<kbd class="tk-kbd">${esc(key)}</kbd>`).join(' ')}${second ? ` · ${second.map((key) => `<kbd class="tk-kbd">${esc(key)}</kbd>`).join(' ')}` : ''}</td></tr>`).join('')}</tbody></table>`;
