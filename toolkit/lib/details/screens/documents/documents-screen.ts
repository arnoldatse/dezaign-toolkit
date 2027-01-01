// The Documents screen: the documents panel over content/documents/, and the document it opens when it arrives.
// The `!`: an element asked for is in the markup of index.html (or in what was just written there).
import { FindFirstDocumentUseCase } from '../../../app/documents/use-cases.js';
import { startShell } from '../../dom/shell.js';
import { shellSource } from '../design-session.js';
import { translateTooling, tt } from '../../dom/toolkit-i18n.js';
import { button, esc, icon } from '../../dom/ui.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpDocumentRepository } from '../../http/http-documents.js';
import { startDocuments } from './documents-panel.js';

const $ = (selector: string) => document.querySelector<HTMLElement>(selector);

const emptyHtml = () => `<div class="tk-empty-state tk-docs__empty"><span class="tk-empty-state__icon">${icon('document', 'lg')}</span><h2>${esc(tt('docs.empty-title'))}</h2><p class="tk-text-secondary">${esc(tt('docs.empty-hint'))}</p>${button({ label: tt('docs.new'), icon: 'plus', variant: 'primary', attrs: 'data-doc-new-main' })}</div>`;

export async function startDocumentsScreen(): Promise<void> {
  const documents = await startDocuments({
    root: 'documents',
    list: $('.tk-docs__side')!,
    main: $('.tk-docs__main')!,
    bar: $('.tk-docs__bar-host')!,
    inspector: $('.tk-docs__inspector')!,
    title: tt('nav.documents'),
  });

  startShell(shellSource);
  translateTooling();
  const findFirst = new FindFirstDocumentUseCase(new HttpDocumentRepository(new HttpClient((url, init) => fetch(url, init))));
  const first = await findFirst.execute('documents', new URLSearchParams(location.search).get('doc'));
  if (first !== null) await documents.open(first);
  else $('.tk-docs__main')!.innerHTML = emptyHtml();
  $('.tk-docs__main')!.addEventListener('click', (event) => (event.target as Element).closest('[data-doc-new-main]') && $('[data-doc-new]')?.click());
}
