// Documents (/documents/): the project's Markdown documents (content/documents/), read and edited in the toolkit
// (lib/documents-panel.ts). Agents read and write the same files directly.
// The `!`: an element asked for is in the markup of index.html (or in what was just written there).
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { button, esc, icon } from '/lib/ui.js';
import { startShell } from '/lib/shell.js';
import { startDocuments } from '/lib/documents-panel.js';
import type { DocumentRow } from '../tools/app/documents/use-cases.mjs';

const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const documents = await startDocuments({
  root: 'documents',
  list: $('.tk-docs__side')!,
  main: $('.tk-docs__main')!,
  bar: $('.tk-docs__bar-host')!,
  inspector: $('.tk-docs__inspector')!,
  title: tt('nav.documents'),
});

startShell();
translateTooling();
const asked = new URLSearchParams(location.search).get('doc');
const first = (await fetch('/__documents?root=documents').then((response): Promise<DocumentRow[]> | DocumentRow[] => (response.ok ? response.json() : []), (): DocumentRow[] => []))[0]?.path;
if (asked || first) await documents.open(asked ?? first!);
else $('.tk-docs__main')!.innerHTML = `<div class="tk-empty-state tk-docs__empty"><span class="tk-empty-state__icon">${icon('document', 'lg')}</span><h2>${esc(tt('docs.empty-title'))}</h2><p class="tk-text-secondary">${esc(tt('docs.empty-hint'))}</p>${button({ label: tt('docs.new'), icon: 'plus', variant: 'primary', attrs: 'data-doc-new-main' })}</div>`;
$('.tk-docs__main')!.addEventListener('click', (event) => (event.target as Element).closest('[data-doc-new-main]') && $('[data-doc-new]')?.click());
