// Documents (/documents/): the project's Markdown documents (content/documents/), read and edited in the toolkit
// (lib/documents-panel.js). Agents read and write the same files directly.
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { button, esc, icon } from '/lib/ui.js';
import { startShell } from '/lib/shell.js';
import { startDocuments } from '/lib/documents-panel.js';

const $ = (selector) => document.querySelector(selector);
const documents = await startDocuments({
  root: 'documents',
  list: $('.tk-docs__side'),
  main: $('.tk-docs__main'),
  bar: $('.tk-docs__bar-host'),
  inspector: $('.tk-docs__inspector'),
  title: tt('nav.documents'),
});

startShell();
translateTooling();
const asked = new URLSearchParams(location.search).get('doc');
const first = (await fetch('/__documents?root=documents').then((response) => (response.ok ? response.json() : []), () => []))[0]?.path;
if (asked || first) await documents.open(asked ?? first);
else $('.tk-docs__main').innerHTML = `<div class="tk-empty-state tk-docs__empty"><span class="tk-empty-state__icon">${icon('document', 'lg')}</span><h2>${esc(tt('docs.empty-title'))}</h2><p class="tk-text-secondary">${esc(tt('docs.empty-hint'))}</p>${button({ label: tt('docs.new'), icon: 'plus', variant: 'primary', attrs: 'data-doc-new-main' })}</div>`;
$('.tk-docs__main').addEventListener('click', (event) => event.target.closest('[data-doc-new-main]') && $('[data-doc-new]')?.click());
