// The window that asks which canvas or page a document shows (and the state of a page): a list to filter as you type (name
// or id), grouped by kind; the arrows move the choice, Enter inserts it.
// The `!`: an element or a data-* attribute read is the one of the markup written here; the choices are not empty.
import type { AskedEmbed, EmbedChoice } from '../../../app/documents/ports.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog, dialogField, esc, icon } from '../../dom/ui.js';
import { embedIcon } from './document-html.js';

function bodyHtml(choices: readonly EmbedChoice[], chosen: EmbedChoice): string {
  const groups = ['diagram', 'wireframe', 'page'].filter((kind) => choices.some((candidate) => candidate.kind === kind));
  return `<div class="tk-field"><span class="tk-field__label">${esc(tt('docs.insert-what'))}</span>
      <div class="tk-docs__pick"><div class="tk-search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input" type="search" data-dialog-field data-insert-filter placeholder="${esc(tt('docs.insert-filter'))}" aria-label="${esc(tt('docs.insert-filter'))}" role="combobox" aria-expanded="true" aria-controls="tk-docs-pick-list" autocomplete="off"></div>
      <div class="tk-docs__pick-list" id="tk-docs-pick-list" role="listbox" aria-label="${esc(tt('docs.insert-what'))}">${groups.map((kind) => `<div class="tk-docs__pick-group" role="group" aria-label="${esc(tt(`docs.kind.${kind}`))}"><p class="tk-docs__pick-heading">${esc(tt(`docs.kind.${kind}`))}</p>${choices.filter((candidate) => candidate.kind === kind).map(({ id, name }) => `<button type="button" class="tk-docs__pick-option" role="option" tabindex="-1" data-insert-option="${kind}|${esc(id)}" data-name="${esc(`${name} ${id}`.toLowerCase())}" aria-selected="${chosen.kind === kind && chosen.id === id}">${embedIcon(kind)}<span class="tk-docs__pick-name">${esc(name)}</span><span class="tk-docs__pick-id tk-mono">${esc(id)}</span></button>`).join('')}</div>`).join('')}
      <p class="tk-text-muted tk-docs__pick-none" hidden>${esc(tt('docs.insert-none-match'))}</p></div></div></div>
      <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.insert-state'))}</span><input class="tk-input" data-insert-state placeholder="default"><span class="tk-text-muted">${esc(tt('docs.insert-state-hint'))}</span></label>`;
}

export async function askCanvas(choices: readonly EmbedChoice[]): Promise<AskedEmbed | null> {
  let choice = choices[0]!;
  let state = '';
  const pending = confirmDialog({ heading: tt('docs.insert'), body: bodyHtml(choices, choice), action: tt('docs.insert-action'), tone: 'default' });
  const filter = dialogField();
  const dialog = filter?.closest('.tk-dialog') ?? filter?.parentElement?.parentElement;
  const shown = () => [...dialog!.querySelectorAll<HTMLElement>('[data-insert-option]:not([hidden])')];
  const select = (option: HTMLElement | null | undefined) => {
    if (!option) return;
    dialog!.querySelectorAll('[data-insert-option]').forEach((item) => item.setAttribute('aria-selected', String(item === option)));
    const [kind, id] = option.dataset.insertOption!.split('|');
    choice = choices.find((candidate) => candidate.kind === kind && candidate.id === id)!;
    option.scrollIntoView({ block: 'nearest' });
  };
  filter?.addEventListener('input', () => {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
    dialog!.querySelectorAll<HTMLElement>('[data-insert-option]').forEach((option) => (option.hidden = !words.every((word) => option.dataset.name!.includes(word))));
    dialog!.querySelectorAll<HTMLElement>('.tk-docs__pick-group').forEach((group) => (group.hidden = !group.querySelector('[data-insert-option]:not([hidden])')));
    dialog!.querySelector<HTMLElement>('.tk-docs__pick-none')!.hidden = shown().length > 0;
    // today (DT-193): when nothing matches, the choice stays, hidden, and Insert inserts it
    if (!shown().some((option) => option.getAttribute('aria-selected') === 'true')) select(shown()[0]);
  });
  filter?.addEventListener('keydown', (event) => {
    const list = shown();
    const index = list.findIndex((option) => option.getAttribute('aria-selected') === 'true');
    // `as`: a keydown's event, which the two field types together do not tell
    if ((event as KeyboardEvent).key === 'ArrowDown' || (event as KeyboardEvent).key === 'ArrowUp') {
      event.preventDefault();
      select(list[(index + ((event as KeyboardEvent).key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]);
    }
  });
  dialog?.addEventListener('click', (event) => select((event.target as Element).closest<HTMLElement>('[data-insert-option]')));
  dialog?.addEventListener('dblclick', (event) => (event.target as Element).closest('[data-insert-option]') && dialog.querySelector<HTMLElement>('.tk-button--primary')?.click());
  dialog?.querySelector('[data-insert-state]')?.addEventListener('input', (event) => (state = (event.target as HTMLInputElement).value.trim()));
  filter?.focus();
  return (await pending) ? { choice, state } : null;
}
