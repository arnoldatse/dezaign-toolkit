// The markup of the documents panel: its list, its bar, the document in its three modes, what the inspector says of it and
// the question of a new document.
import { placeOf, editorUrlOf } from '../../../core/document-path.js';
import type { DocumentsRoot } from '../../../core/document-path.js';
import type { RenderedMarkdown } from '../../../core/markdown.js';
import type { DocumentRow } from '../../../app/documents/ports.js';
import type { DocumentMode } from '../../../app/documents/view-model.js';
import { folderHeadHtml, folderTreeHtml } from '../../dom/folders.js';
import type { FolderTreeOptions } from '../../dom/folders.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { button, esc, icon } from '../../dom/ui.js';

// what the + of a block (or / in an empty line) adds after it
const ADD = ['text', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'task', 'quote', 'codeblock', 'table', 'rule', 'canvas'];
const ADD_ICON: Record<string, string> = { text: '¶', h1: 'H1', h2: 'H2', h3: 'H3', bullet: '•', numbered: '1.', task: '☐', quote: '❝', codeblock: '{ }', table: '▦', rule: '—', canvas: '◫' };
const MODES = { read: 'eye', visual: 'edit', edit: 'spec' };
/** The icon of a canvas by its kind. */
export const embedIcon = (kind: string): string => icon(kind === 'page' ? 'page' : kind === 'diagram' ? 'diagram' : 'wireframe', 'sm');
const TOOLBAR = [['h1', 'H1'], ['h2', 'H2'], ['h3', 'H3'], ['bold', 'B'], ['italic', 'I'], ['strike', 'S'], ['code', '</>'], ['link', 'link'], ['bullet', '•'], ['numbered', '1.'], ['task', '☐'], ['quote', '❝'], ['codeblock', '{ }'], ['table', '▦'], ['rule', '—']];

interface ListState {
  area: string;
  title: string;
  rows: readonly DocumentRow[];
  folders: readonly string[];
  /** the path of the open document */
  open: string | null;
  /** where the closed folders are kept */
  preferences: FolderTreeOptions<DocumentRow>['preferences'];
}

export function listHtml({ area, title, rows, folders, open, preferences }: ListState): string {
  const row = (item: DocumentRow) => `<li><a class="tk-docs__item" href="?doc=${encodeURIComponent(item.path)}" data-doc="${esc(item.path)}"${item.path === open ? ' aria-current="true"' : ''}>${icon('document', 'sm')}<span class="tk-docs__item-name">${esc(item.title)}</span></a></li>`;
  return `
      ${folderHeadHtml({ area, title, newItem: tt('docs.new') })}
      ${rows.length || folders.length ? folderTreeHtml({ area, items: [...rows], folders: [...folders], folderOf: (item) => item.folder, idOf: (item) => item.path, row, listClass: 'tk-docs__list', newItem: tt('docs.new'), preferences }) : `<p class="tk-text-muted tk-docs__none">${esc(tt('docs.none'))}</p>`}
      ${button({ label: tt('docs.new'), icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-doc-new' })}`;
}

export function barHtml(mode: DocumentMode, dirty: boolean): string {
  return `<div class="tk-docs__bar">
      <div class="tk-segmented tk-segmented--sm" role="group" aria-label="${esc(tt('docs.mode'))}">${Object.keys(MODES).map((name) => `<button type="button" class="tk-segmented__option" data-doc-mode="${name}" aria-pressed="${mode === name}" title="${esc(tt(`docs.mode.${name}.hint`))}">${icon(MODES[name as keyof typeof MODES])}<span>${esc(tt(`docs.mode.${name}`))}</span></button>`).join('')}</div>
      ${mode !== 'read' ? `<div class="tk-docs__format" role="toolbar" aria-label="${esc(tt('docs.format'))}">${TOOLBAR.map(([name, label]) => `<button type="button" class="tk-docs__format-button" data-format="${name}" title="${esc(tt(`docs.format.${name}`))}" aria-label="${esc(tt(`docs.format.${name}`))}">${name === 'link' ? icon('link', 'sm') : `<span>${esc(label)}</span>`}</button>`).join('')}
        ${button({ label: tt('docs.insert'), icon: 'diagram', variant: 'ghost', size: 'sm', attrs: 'data-doc-insert' })}</div>` : ''}
      <div class="tk-docs__actions">
        ${dirty ? `<span class="tk-text-muted tk-docs__state">${esc(tt('wireframes.unsaved'))}</span>` : ''}
        ${mode !== 'read' || dirty ? button({ label: tt('common.save'), icon: 'check', variant: 'primary', size: 'sm', shortcut: 'Ctrl S', attrs: `data-doc-save${dirty ? '' : ' disabled'}` }) : ''}
      </div>
    </div>`;
}

export function documentHtml(mode: DocumentMode, text: string, rendered: RenderedMarkdown): string {
  const visualHtml = `<div class="tk-docs__visual-host${mode === 'visual' ? ' tk-docs__visual-host--alone' : ''}"><article class="tk-md tk-docs__preview" contenteditable="true" spellcheck="true" aria-label="${esc(tt('docs.visual'))}">${rendered.html || '<p><br></p>'}</article>
      <button type="button" class="tk-docs__adder" data-doc-adder hidden title="${esc(tt('docs.add'))}" aria-label="${esc(tt('docs.add'))}" aria-haspopup="menu">${icon('plus', 'sm')}</button>
      <div class="tk-docs__adder-menu" role="menu" aria-label="${esc(tt('docs.add'))}" hidden>${ADD.map((name) => `<button type="button" role="menuitem" class="tk-docs__adder-item" data-doc-add="${name}"><span class="tk-docs__adder-mark">${esc(ADD_ICON[name])}</span><span>${esc(tt(`docs.add.${name}`))}</span></button>`).join('')}</div></div>`;
  return mode === 'edit'
    ? `<div class="tk-docs__split"><textarea class="tk-docs__source tk-mono" spellcheck="true" aria-label="${esc(tt('docs.source'))}">${esc(text)}</textarea>${visualHtml}</div>`
    : mode === 'visual' ? visualHtml
    : `<article class="tk-md tk-docs__read">${rendered.html || `<p class="tk-text-muted">${esc(tt('docs.empty'))}</p>`}</article>`;
}

/** What a block added by the + or by the toolbar holds at first; undefined for 'canvas', which is chosen. */
export function blockHtml(name: string): string | undefined {
  const text = esc(tt('docs.text'));
  return {
    text: '<p><br></p>',
    h1: `<h1>${esc(tt('docs.format.h1'))}</h1>`,
    h2: `<h2>${esc(tt('docs.format.h2'))}</h2>`,
    h3: `<h3>${esc(tt('docs.format.h3'))}</h3>`,
    bullet: `<ul><li>${text}</li></ul>`,
    numbered: `<ol><li>${text}</li></ol>`,
    task: `<ul class="tk-md-tasks"><li><input type="checkbox"> ${text}</li></ul>`,
    quote: `<blockquote><p>${text}</p></blockquote>`,
    codeblock: '<pre><code>code</code></pre>',
    table: `<div class="tk-md-table"><table><thead><tr><th>${esc(tt('docs.column'))}</th><th>${esc(tt('docs.column'))}</th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table></div>`,
    rule: '<hr><p><br></p>',
  }[name];
}

export function inspectorHtml(root: DocumentsRoot, path: string, rendered: RenderedMarkdown): string {
  const folder = placeOf(root, path);
  return `<section class="tk-panel" aria-label="${esc(tt('docs.about'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('docs.about'))}</p><h2 class="tk-panel__heading">${esc(rendered.headings[0]?.text ?? path.split('/').pop())}</h2></div></header>
      <div class="tk-panel__body tk-docs__about">
        <p class="tk-mono tk-docs__path">content/${esc(path)}</p>
        ${rendered.headings.length > 1 ? `<nav class="tk-docs__outline" aria-label="${esc(tt('docs.outline'))}"><p class="tk-eyebrow">${esc(tt('docs.outline'))}</p>${rendered.headings.map((heading) => `<a href="#${heading.id}" data-heading="${heading.id}" class="tk-docs__outline-item tk-docs__outline-item--h${Math.min(heading.level, 4)}">${esc(heading.text)}</a>`).join('')}</nav>` : ''}
        ${rendered.embeds.length ? `<div class="tk-docs__embeds"><p class="tk-eyebrow">${esc(tt('docs.shows'))}</p>${rendered.embeds.map((embed) => `<a class="tk-docs__embed-link" href="${esc(editorUrlOf(embed))}">${embedIcon(embed.kind)}<span>${esc(embed.alt || `${embed.kind} ${embed.id}`)}</span></a>`).join('')}</div>` : ''}
        <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.place'))}</span><input class="tk-input tk-input--sm tk-mono" data-doc-place value="${esc(folder)}"><span class="tk-text-muted tk-docs__hint">${esc(tt('docs.place-hint'))}</span></label>
        <div class="tk-docs__row">${button({ label: tt('docs.move'), icon: 'folder', variant: 'ghost', size: 'sm', attrs: 'data-doc-move' })}${button({ label: tt('docs.delete'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-doc-delete' })}</div>
      </div></section>`;
}

export function newDocumentHtml(folders: readonly string[], folder: string): string {
  return `<label class="tk-field"><span class="tk-field__label">${esc(tt('docs.new-title'))}</span><input class="tk-input" data-new-title></label>
      <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.new-folder'))}</span><input class="tk-input tk-mono" data-new-folder list="tk-docs-folders" value="${esc(folder)}" placeholder="${esc(tt('docs.new-folder-placeholder'))}"><datalist id="tk-docs-folders">${folders.map((item) => `<option value="${esc(item)}">`).join('')}</datalist></label>`;
}
