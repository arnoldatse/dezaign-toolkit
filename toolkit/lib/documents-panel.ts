// The documents of a screen (Documents: content/documents/; Architecture: content/architecture/docs/): the list in folders
// in the sidebar, a document read (rendered Markdown, its canvases shown live), written in the page itself (Visual: the
// rendered document is editable, the toolbar formats the selection, the + at the left of a block or / in an empty line
// adds a heading, a list, a table, a canvas… after it) or in its Markdown (the Markdown at the left, the same editable
// result at the right), its outline and its canvases in the inspector. Saved through /__documents; what is typed in the
// visual side is written back as Markdown (lib/markdown-dom.ts).
//   const documents = await startDocuments({ root, list, main, bar, inspector, title, onOpen })
//   documents.open(path)   documents.close()   documents.isOpen()   documents.dirty()
// Embeds (lib/markdown.ts): a diagram or a wireframe is shown as its image, zoomed with − Fit + (or Ctrl + wheel) and moved
// by dragging, with a link to its editor; a page of the design is shown live in a frame.
// The `!`: an element read is in the markup written here (or is the one just matched), and its data-* attributes with it;
// the document is open where its own controls act (their callbacks lose what was tested before); the page has a selection
// (getSelection()) and the Markdown field is there where they are used; a drop or a paste has its data.
import { tt } from '/lib/toolkit-i18n.js';
import { button, confirmDialog, dialogField, esc, icon, promptDialog, toast } from '/lib/ui.js';
import { htmlToMarkdown } from '/lib/markdown-dom.js';
import { config } from '/lib/shell.js';
import { EMBED_FILES, embedSyntax, renderMarkdown, slugOf } from '/lib/markdown.js';
import { folderHeadHtml, folderTreeHtml, listFolders, startFolders } from '/lib/folders.js';
import { refOf, spaceOf } from '/lib/spaces.js';
import type { Embed, EmbedKind, RenderedMarkdown } from '/lib/core/markdown.js';
import type { DiagramRow } from '../tools/app/diagrams/use-cases.mjs';
import type { DocumentPath, DocumentRow, DocumentText, MoveDocumentInput, WriteDocumentInput } from '../tools/app/documents/use-cases.mjs';
import type { WireframeRow } from '../tools/app/wireframes/use-cases.mjs';

export interface DocumentsOptions {
  /** 'documents' or 'architecture/docs' */
  root: string;
  list: HTMLElement;
  main: HTMLElement;
  bar: HTMLElement;
  inspector: HTMLElement;
  title: string;
  /** asked before the first document is opened in the main area: false keeps what is there */
  onOpen?: () => Promise<boolean>;
}
// a page's reference holds its space (client/web/home): its URL
const pageUrlOf = (ref: string) => `/${EMBED_FILES.page(ref).replace(/^ui\//, '').replace(/index\.html$/, '')}`;

const BLOCKS: Record<string, [mark: string, kind: 'line' | 'wrap']> = {
  h1: ['# ', 'line'], h2: ['## ', 'line'], h3: ['### ', 'line'],
  bold: ['**', 'wrap'], italic: ['*', 'wrap'], code: ['`', 'wrap'], strike: ['~~', 'wrap'],
  bullet: ['- ', 'line'], numbered: ['1. ', 'line'], task: ['- [ ] ', 'line'], quote: ['> ', 'line'],
};
// what the + of a block (or / in an empty line) adds after it
const ADD = ['text', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'task', 'quote', 'codeblock', 'table', 'rule', 'canvas'];
const ADD_ICON: Record<string, string> = { text: '¶', h1: 'H1', h2: 'H2', h3: 'H3', bullet: '•', numbered: '1.', task: '☐', quote: '❝', codeblock: '{ }', table: '▦', rule: '—', canvas: '◫' };
const MODES = { read: 'eye', visual: 'edit', edit: 'spec' };
const TOOLBAR = [['h1', 'H1'], ['h2', 'H2'], ['h3', 'H3'], ['bold', 'B'], ['italic', 'I'], ['strike', 'S'], ['code', '</>'], ['link', 'link'], ['bullet', '•'], ['numbered', '1.'], ['task', '☐'], ['quote', '❝'], ['codeblock', '{ }'], ['table', '▦'], ['rule', '—']];

export async function startDocuments({ root, list, main, bar, inspector, title, onOpen = async () => true }: DocumentsOptions) {
  let documents: DocumentRow[] = [];
  let folders: string[] = [];
  const area = root === 'documents' ? 'documents' : 'architecture-docs';
  let doc: { path: string; text: string; saved: string } | null = null;
  let mode = 'read';
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  const isOpen = () => Boolean(doc);
  const dirty = () => Boolean(doc) && doc!.text !== doc!.saved;

  async function refresh() {
    [documents, folders] = await Promise.all([fetch(`/__documents?root=${encodeURIComponent(root)}`).then((response): Promise<DocumentRow[]> | DocumentRow[] => (response.ok ? response.json() : []), (): DocumentRow[] => []), listFolders(area)]);
    renderList();
  }

  // -- the list: the folders (made, renamed, deleted here; a document or a folder dragged onto one moves there), the documents
  function renderList() {
    const row = (item: DocumentRow) => `<li><a class="tk-docs__item" href="?doc=${encodeURIComponent(item.path)}" data-doc="${esc(item.path)}"${item.path === doc?.path ? ' aria-current="true"' : ''}>${icon('document', 'sm')}<span class="tk-docs__item-name">${esc(item.title)}</span></a></li>`;
    list.innerHTML = `
      ${folderHeadHtml({ area, title, newItem: tt('docs.new') })}
      ${documents.length || folders.length ? folderTreeHtml({ area, items: documents, folders, folderOf: (item) => item.folder, idOf: (item) => item.path, row, listClass: 'tk-docs__list', newItem: tt('docs.new') }) : `<p class="tk-text-muted tk-docs__none">${esc(tt('docs.none'))}</p>`}
      ${button({ label: tt('docs.new'), icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-doc-new' })}`;
  }
  startFolders(list, {
    area,
    onNew: (folder) => create(folder),
    beforeMove: async (path) => path === doc?.path && dirty() && save(),
    onChanged: async ({ from, to, folder }) => {
      await refresh();
      if (!doc || !from) return;
      const [fromPath, toPath] = folder ? [`${root}/${from}/`, `${root}/${to}/`] : [from, to];
      // `!`: a move has both its ends
      if (folder ? doc.path.startsWith(fromPath) : doc.path === fromPath) {
        doc.path = folder ? toPath + doc.path.slice(fromPath.length) : toPath!;
        const url = new URL(location.href);
        url.searchParams.set('doc', doc.path);
        history.replaceState(null, '', url);
        renderList();
        renderInspector();
      }
    },
  });


  async function open(path: string) {
    if (dirty() && !(await confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt('docs.leave.body'))}</p>`, action: tt('wireframes.leave.confirm') }))) return false;
    if (!doc && !(await onOpen())) return false;
    const response = await fetch(`/__documents?path=${encodeURIComponent(path)}`);
    if (!response.ok) {
      toast(tt('docs.missing', { path }), { tone: 'danger' });
      return false;
    }
    const { text }: DocumentText = await response.json();
    doc = { path, text, saved: text };
    mode = 'read';
    const url = new URL(location.href);
    ['diagram', 'id'].forEach((name) => url.searchParams.delete(name));
    url.searchParams.set('doc', path);
    history.replaceState(null, '', url);
    renderList();
    render();
    return true;
  }

  function close() {
    doc = null;
    main.classList.remove('tk-docs__host');
    renderList();
  }

  async function save() {
    if (!doc) return;
    if (visualTimer) syncVisual();
    const response = await fetch('/__documents', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: doc.path, text: doc.text } satisfies WriteDocumentInput) });
    if (!response.ok) return toast(tt('docs.not-saved', { error: await response.text() }), { tone: 'danger' });
    doc.saved = doc.text;
    await refresh();
    renderBar();
    toast(tt('docs.saved', { path: doc.path }));
  }

  // -- the bar: Read | Edit, the Markdown toolbar while editing, Insert, Save
  function renderBar() {
    if (!doc) return;
    bar.innerHTML = `<div class="tk-docs__bar">
      <div class="tk-segmented tk-segmented--sm" role="group" aria-label="${esc(tt('docs.mode'))}">${Object.keys(MODES).map((name) => `<button type="button" class="tk-segmented__option" data-doc-mode="${name}" aria-pressed="${mode === name}" title="${esc(tt(`docs.mode.${name}.hint`))}">${icon(MODES[name as keyof typeof MODES])}<span>${esc(tt(`docs.mode.${name}`))}</span></button>`).join('')}</div>
      ${mode !== 'read' ? `<div class="tk-docs__format" role="toolbar" aria-label="${esc(tt('docs.format'))}">${TOOLBAR.map(([name, label]) => `<button type="button" class="tk-docs__format-button" data-format="${name}" title="${esc(tt(`docs.format.${name}`))}" aria-label="${esc(tt(`docs.format.${name}`))}">${name === 'link' ? icon('link', 'sm') : `<span>${esc(label)}</span>`}</button>`).join('')}
        ${button({ label: tt('docs.insert'), icon: 'diagram', variant: 'ghost', size: 'sm', attrs: 'data-doc-insert' })}</div>` : ''}
      <div class="tk-docs__actions">
        ${dirty() ? `<span class="tk-text-muted tk-docs__state">${esc(tt('wireframes.unsaved'))}</span>` : ''}
        ${mode !== 'read' || dirty() ? button({ label: tt('common.save'), icon: 'check', variant: 'primary', size: 'sm', shortcut: 'Ctrl S', attrs: `data-doc-save${dirty() ? '' : ' disabled'}` }) : ''}
      </div>
    </div>`;
  }

  function render() {
    if (!doc) return;
    main.classList.add('tk-docs__host');
    renderBar();
    const rendered = renderMarkdown(doc.text);
    const visualHtml = `<div class="tk-docs__visual-host${mode === 'visual' ? ' tk-docs__visual-host--alone' : ''}"><article class="tk-md tk-docs__preview" contenteditable="true" spellcheck="true" aria-label="${esc(tt('docs.visual'))}">${rendered.html || '<p><br></p>'}</article>
      <button type="button" class="tk-docs__adder" data-doc-adder hidden title="${esc(tt('docs.add'))}" aria-label="${esc(tt('docs.add'))}" aria-haspopup="menu">${icon('plus', 'sm')}</button>
      <div class="tk-docs__adder-menu" role="menu" aria-label="${esc(tt('docs.add'))}" hidden>${ADD.map((name) => `<button type="button" role="menuitem" class="tk-docs__adder-item" data-doc-add="${name}"><span class="tk-docs__adder-mark">${esc(ADD_ICON[name])}</span><span>${esc(tt(`docs.add.${name}`))}</span></button>`).join('')}</div></div>`;
    main.innerHTML = mode === 'edit'
      ? `<div class="tk-docs__split"><textarea class="tk-docs__source tk-mono" spellcheck="true" aria-label="${esc(tt('docs.source'))}">${esc(doc.text)}</textarea>${visualHtml}</div>`
      : mode === 'visual' ? visualHtml
      : `<article class="tk-md tk-docs__read">${rendered.html || `<p class="tk-text-muted">${esc(tt('docs.empty'))}</p>`}</article>`;
    hydrate(main.querySelector('.tk-md'));
    if (mode !== 'read') prepareVisual(visual());
    lastSide = mode === 'edit' ? 'source' : 'preview';
    renderInspector(rendered);
    document.title = `${rendered.headings[0]?.text ?? doc.path} · ${title}`;
  }

  function renderInspector(rendered: RenderedMarkdown = renderMarkdown(doc!.text)) {
    const folder = doc!.path.slice(root.length + 1);
    inspector.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('docs.about'))}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('docs.about'))}</p><h2 class="tk-panel__heading">${esc(rendered.headings[0]?.text ?? doc!.path.split('/').pop())}</h2></div></header>
      <div class="tk-panel__body tk-docs__about">
        <p class="tk-mono tk-docs__path">content/${esc(doc!.path)}</p>
        ${rendered.headings.length > 1 ? `<nav class="tk-docs__outline" aria-label="${esc(tt('docs.outline'))}"><p class="tk-eyebrow">${esc(tt('docs.outline'))}</p>${rendered.headings.map((heading) => `<a href="#${heading.id}" data-heading="${heading.id}" class="tk-docs__outline-item tk-docs__outline-item--h${Math.min(heading.level, 4)}">${esc(heading.text)}</a>`).join('')}</nav>` : ''}
        ${rendered.embeds.length ? `<div class="tk-docs__embeds"><p class="tk-eyebrow">${esc(tt('docs.shows'))}</p>${rendered.embeds.map((embed) => `<a class="tk-docs__embed-link" href="${esc(editorOf(embed))}">${icon(embed.kind === 'page' ? 'page' : embed.kind === 'diagram' ? 'diagram' : 'wireframe', 'sm')}<span>${esc(embed.alt || `${embed.kind} ${embed.id}`)}</span></a>`).join('')}</div>` : ''}
        <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.place'))}</span><input class="tk-input tk-input--sm tk-mono" data-doc-place value="${esc(folder)}"><span class="tk-text-muted tk-docs__hint">${esc(tt('docs.place-hint'))}</span></label>
        <div class="tk-docs__row">${button({ label: tt('docs.move'), icon: 'folder', variant: 'ghost', size: 'sm', attrs: 'data-doc-move' })}${button({ label: tt('docs.delete'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-doc-delete' })}</div>
      </div></section>`;
  }

  const editorOf = (embed: Embed) => (embed.kind === 'diagram' ? `/architecture/?diagram=${encodeURIComponent(embed.id)}` : embed.kind === 'wireframe' ? `/wireframes/?id=${encodeURIComponent(embed.id)}` : `${pageUrlOf(embed.id)}${embed.query}`);

  // -- the canvases shown in a document
  function hydrate(article: Element | null) {
    article?.querySelectorAll<HTMLElement>('.tk-md-embed').forEach((slot) => {
      // renderMarkdown writes "<kind>/<id>?<query>"
      const [kind, ...rest] = slot.dataset.embed!.split('/') as [EmbedKind, ...string[]];
      const [id, query = ''] = rest.join('/').split('?') as [string, string?];
      const embed = { kind, id, query: query ? `?${query}` : '', alt: slot.dataset.alt! };
      const figure = document.createElement('figure');
      figure.className = `tk-embed tk-embed--${kind}`;
      // in the visual editor a canvas is one block: kept as its Markdown line, never edited as text
      figure.contentEditable = 'false';
      figure.dataset.md = kind === 'page' ? `[${slot.dataset.alt}](${slot.dataset.src} "dezaign:page/${id}${embed.query}")` : `![${slot.dataset.alt}](${slot.dataset.src} "dezaign:${kind}/${id}")`;
      const head = `<figcaption class="tk-embed__bar"><span class="tk-embed__title">${icon(kind === 'page' ? 'page' : kind === 'diagram' ? 'diagram' : 'wireframe', 'sm')}<span>${esc(embed.alt || `${kind} ${id}`)}</span></span><span class="tk-embed__actions">${kind === 'page' ? '' : `${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-embed-zoom="-1"' })}${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-embed-zoom="0"' })}${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-embed-zoom="1"' })}`}<a class="tk-embed__open" href="${esc(editorOf(embed))}">${icon('external', 'sm')}<span>${esc(tt('docs.open-canvas'))}</span></a></span></figcaption>`;
      if (kind === 'page') {
        const url = new URL(pageUrlOf(id), location.origin);
        new URLSearchParams(query).forEach((value, name) => url.searchParams.set(name, value));
        url.searchParams.set('toolbar', 'none');
        url.searchParams.set('lang', localStorage.getItem('design.lang') ?? config.defaultLanguage);
        figure.innerHTML = `${head}<div class="tk-embed__frame"><iframe src="${esc(url.pathname + url.search)}" title="${esc(embed.alt || id)}" loading="lazy"></iframe></div>`;
      } else {
        figure.innerHTML = `${head}<div class="tk-embed__view" tabindex="0" aria-label="${esc(tt('docs.canvas-help'))}"><img src="/${esc(EMBED_FILES[kind](id).replace(/^ui\//, ''))}?v=${Date.now()}" alt="${esc(embed.alt || id)}" draggable="false"></div>`;
        startViewer(figure);
      }
      slot.replaceWith(figure);
    });
  }

  // A read-only canvas: fitted at first, zoomed by the buttons or Ctrl + wheel, moved by dragging
  function startViewer(figure: HTMLElement) {
    const view = figure.querySelector<HTMLElement>('.tk-embed__view')!;
    const image = view.querySelector('img')!;
    const state = { zoom: 1, x: 0, y: 0, fitted: true };
    const apply = () => (image.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.zoom})`);
    const fit = () => {
      if (!image.naturalWidth) return;
      state.zoom = Math.min(1, (view.clientWidth - 16) / image.naturalWidth, 560 / image.naturalHeight);
      state.x = (view.clientWidth - image.naturalWidth * state.zoom) / 2;
      state.y = 8;
      view.style.height = `${Math.round(Math.min(560, image.naturalHeight * state.zoom) + 16)}px`;
      state.fitted = true;
      apply();
    };
    image.addEventListener('load', fit);
    image.addEventListener('error', () => (view.innerHTML = `<p class="tk-text-muted tk-embed__missing">${esc(tt('docs.canvas-missing'))}</p>`));
    new ResizeObserver(() => state.fitted && fit()).observe(view);
    const zoomAt = (factor: number, cx = view.clientWidth / 2, cy = view.clientHeight / 2) => {
      const next = Math.min(4, Math.max(0.1, state.zoom * factor));
      state.x = cx - ((cx - state.x) * next) / state.zoom;
      state.y = cy - ((cy - state.y) * next) / state.zoom;
      state.zoom = next;
      state.fitted = false;
      apply();
    };
    figure.addEventListener('click', (event) => {
      const zoom = (event.target as Element).closest<HTMLElement>('[data-embed-zoom]');
      if (!zoom) return;
      const direction = Number(zoom.dataset.embedZoom);
      if (direction === 0) fit();
      else zoomAt(direction > 0 ? 1.25 : 0.8);
    });
    view.addEventListener('wheel', (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = view.getBoundingClientRect();
      zoomAt(event.deltaY < 0 ? 1.1 : 0.9, event.clientX - box.left, event.clientY - box.top);
    }, { passive: false });
    let drag: { x: number; y: number } | null = null;
    view.addEventListener('pointerdown', (event) => {
      drag = { x: event.clientX - state.x, y: event.clientY - state.y };
      view.classList.add('tk-embed__view--dragging');
    });
    addEventListener('pointermove', (event) => {
      if (!drag) return;
      state.x = event.clientX - drag.x;
      state.y = event.clientY - drag.y;
      state.fitted = false;
      apply();
    });
    addEventListener('pointerup', () => {
      drag = null;
      view.classList.remove('tk-embed__view--dragging');
    });
    view.addEventListener('keydown', (event) => {
      // another key gives none
      const move = ({ ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] } as Record<string, [number, number] | undefined>)[event.key];
      if (move) {
        event.preventDefault();
        state.x += move[0];
        state.y += move[1];
        state.fitted = false;
        apply();
      } else if (event.key === '+' || event.key === '=') zoomAt(1.25);
      else if (event.key === '-') zoomAt(0.8);
      else if (event.key === '0') fit();
    });
  }

  // -- editing: the toolbar works on the selection of the Markdown
  const source = () => main.querySelector<HTMLTextAreaElement>('.tk-docs__source');
  function edit(transform: (text: string, start: number, end: number) => { text: string; selection: [number, number] }) {
    const field = source()!;
    const [start, end] = [field.selectionStart, field.selectionEnd];
    const { text, selection } = transform(field.value, start, end);
    field.value = text;
    field.focus();
    field.setSelectionRange(...selection);
    changed();
  }
  function format(name: string) {
    if (lastSide === 'preview' || !source()) return formatVisual(name);
    if (name === 'link') return edit((text, start, end) => {
      const label = text.slice(start, end) || tt('docs.link-text');
      const inserted = `[${label}](https://)`;
      return { text: text.slice(0, start) + inserted + text.slice(end), selection: [start + label.length + 3, start + inserted.length - 1] };
    });
    if (name === 'codeblock') return insertBlock('```\n\n```', 4);
    if (name === 'table') return insertBlock(`| ${tt('docs.column')} | ${tt('docs.column')} |\n| --- | --- |\n|  |  |`, 2);
    if (name === 'rule') return insertBlock('---', 3);
    // `!`: the toolbar's other names are the marks
    const [mark, kind] = BLOCKS[name]!;
    if (kind === 'wrap') return edit((text, start, end) => {
      const inner = text.slice(start, end) || tt('docs.text');
      return { text: `${text.slice(0, start)}${mark}${inner}${mark}${text.slice(end)}`, selection: [start + mark.length, start + mark.length + inner.length] };
    });
    // a line mark: on every line of the selection, replacing another heading or list mark
    return edit((text, start, end) => {
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      const lineEnd = text.indexOf('\n', end) === -1 ? text.length : text.indexOf('\n', end);
      const lines = text.slice(lineStart, lineEnd).split('\n').map((line) => mark + line.replace(/^(#{1,6}\s|[-*+]\s\[[ xX]\]\s|[-*+]\s|\d+[.)]\s|>\s?)/, ''));
      const block = lines.join('\n');
      return { text: text.slice(0, lineStart) + block + text.slice(lineEnd), selection: [lineStart + block.length, lineStart + block.length] };
    });
  }
  function insertBlock(block: string, caret: number) {
    edit((text, start) => {
      const before = text.slice(0, start);
      const lead = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
      const inserted = `${lead}${block}\n`;
      return { text: before + inserted + text.slice(start), selection: [start + lead.length + caret, start + lead.length + caret] };
    });
  }
  function changed() {
    doc!.text = source()!.value;
    renderBar();
    clearTimeout(previewTimer!);
    previewTimer = setTimeout(() => {
      const preview = main.querySelector<HTMLElement>('.tk-docs__preview');
      if (!preview) return;
      const scroll = preview.scrollTop;
      const rendered = renderMarkdown(doc!.text);
      preview.innerHTML = rendered.html || '<p><br></p>';
      hydrate(preview);
      prepareVisual(preview);
      preview.scrollTop = scroll;
      renderInspector(rendered);
    }, 250);
  }

  // Insert a canvas: a diagram, a wireframe or a page of the design (with a state), at the caret
  async function insertCanvas(after: Element | null = null) {
    const range = savedRange();
    const [diagrams, wireframes]: [DiagramRow[], WireframeRow[]] = await Promise.all([fetch('/__diagrams').then((response) => (response.ok ? response.json() : [])), fetch('/__wireframes').then((response) => (response.ok ? response.json() : []))]);
    const options: [kind: EmbedKind, id: string, name: string][] = [
      ...diagrams.map((item): [EmbedKind, string, string] => ['diagram', item.id, item.title]),
      ...wireframes.map((item): [EmbedKind, string, string] => ['wireframe', item.id, item.title]),
      // a page of a valid design has a title (not checked here)
      ...config.pages.map((item): [EmbedKind, string, string] => ['page', refOf(item), spaceOf(item) ? `${item.title} (${spaceOf(item)})` : item.title!]),
    ];
    if (!options.length) return toast(tt('docs.insert-none'), { tone: 'info' });
    let choice = options[0]!;
    let state = '';
    // a list to filter as you type (name or id), grouped by kind; arrows move the choice, Enter inserts it
    const groups = ['diagram', 'wireframe', 'page'].filter((kind) => options.some(([candidate]) => candidate === kind));
    const body = `<div class="tk-field"><span class="tk-field__label">${esc(tt('docs.insert-what'))}</span>
      <div class="tk-docs__pick"><div class="tk-search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input" type="search" data-dialog-field data-insert-filter placeholder="${esc(tt('docs.insert-filter'))}" aria-label="${esc(tt('docs.insert-filter'))}" role="combobox" aria-expanded="true" aria-controls="tk-docs-pick-list" autocomplete="off"></div>
      <div class="tk-docs__pick-list" id="tk-docs-pick-list" role="listbox" aria-label="${esc(tt('docs.insert-what'))}">${groups.map((kind) => `<div class="tk-docs__pick-group" role="group" aria-label="${esc(tt(`docs.kind.${kind}`))}"><p class="tk-docs__pick-heading">${esc(tt(`docs.kind.${kind}`))}</p>${options.filter(([candidate]) => candidate === kind).map(([, id, name]) => `<button type="button" class="tk-docs__pick-option" role="option" tabindex="-1" data-insert-option="${kind}|${esc(id)}" data-name="${esc(`${name} ${id}`.toLowerCase())}" aria-selected="${choice[0] === kind && choice[1] === id}">${icon(kind === 'page' ? 'page' : kind === 'diagram' ? 'diagram' : 'wireframe', 'sm')}<span class="tk-docs__pick-name">${esc(name)}</span><span class="tk-docs__pick-id tk-mono">${esc(id)}</span></button>`).join('')}</div>`).join('')}
      <p class="tk-text-muted tk-docs__pick-none" hidden>${esc(tt('docs.insert-none-match'))}</p></div></div></div>
      <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.insert-state'))}</span><input class="tk-input" data-insert-state placeholder="default"><span class="tk-text-muted">${esc(tt('docs.insert-state-hint'))}</span></label>`;
    const pending = confirmDialog({ heading: tt('docs.insert'), body, action: tt('docs.insert-action'), tone: 'default' });
    const filter = dialogField();
    const dialog = filter?.closest('.tk-dialog') ?? filter?.parentElement?.parentElement;
    const choices = () => [...dialog!.querySelectorAll<HTMLElement>('[data-insert-option]:not([hidden])')];
    const select = (option: HTMLElement | null | undefined) => {
      if (!option) return;
      dialog!.querySelectorAll('[data-insert-option]').forEach((item) => item.setAttribute('aria-selected', String(item === option)));
      const [kind, id] = option.dataset.insertOption!.split('|');
      choice = options.find(([candidate, candidateId]) => candidate === kind && candidateId === id)!;
      option.scrollIntoView({ block: 'nearest' });
    };
    filter?.addEventListener('input', () => {
      const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
      dialog!.querySelectorAll<HTMLElement>('[data-insert-option]').forEach((option) => (option.hidden = !words.every((word) => option.dataset.name!.includes(word))));
      dialog!.querySelectorAll<HTMLElement>('.tk-docs__pick-group').forEach((group) => (group.hidden = !group.querySelector('[data-insert-option]:not([hidden])')));
      dialog!.querySelector<HTMLElement>('.tk-docs__pick-none')!.hidden = choices().length > 0;
      if (!choices().some((option) => option.getAttribute('aria-selected') === 'true')) select(choices()[0]);
    });
    filter?.addEventListener('keydown', (event) => {
      const list = choices();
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
    const sure = await pending;
    if (!sure || !choice) return;
    const [kind, id, name] = choice;
    const folder = doc!.path.split('/').slice(0, -1).join('/');
    const line = embedSyntax(kind, id, name, folder, kind === 'page' && state ? `?state=${encodeURIComponent(state)}` : '');
    if (lastSide === 'preview' || !source()) {
      restoreRange(range);
      return insertVisualBlock(renderMarkdown(line).html, after ?? currentBlock());
    }
    insertBlock(line, 0);
  }

  // -- the visual editor: the rendered document, editable; what is typed goes back to the Markdown (lib/markdown-dom.ts)
  let lastSide = 'source';
  let visualTimer: ReturnType<typeof setTimeout> | null = null;
  let adderBlock: Element | null = null;
  const visual = () => main.querySelector<HTMLElement>('.tk-docs__preview');
  const visualHost = () => main.querySelector<HTMLElement>('.tk-docs__visual-host');

  // the task boxes can be ticked; a canvas is one block
  function prepareVisual(preview: HTMLElement | null) {
    if (!preview) return;
    preview.querySelectorAll('input[type="checkbox"]').forEach((box) => box.removeAttribute('disabled'));
    preview.querySelectorAll<HTMLElement>('.tk-embed').forEach((figure) => (figure.contentEditable = 'false'));
  }
  function visualChanged() {
    clearTimeout(visualTimer!);
    visualTimer = setTimeout(syncVisual, 200);
  }
  function syncVisual() {
    clearTimeout(visualTimer!);
    visualTimer = null;
    const preview = visual();
    if (!preview || !doc) return;
    doc.text = htmlToMarkdown(preview);
    const field = source();
    if (field && document.activeElement !== field) field.value = doc.text;
    renderBar();
    renderInspector(renderMarkdown(doc.text));
  }

  // the block of the visual document that holds the caret (a direct child of the document)
  function blockOf(node: Node | null | undefined) {
    const preview = visual();
    let current = node?.nodeType === 3 ? node.parentNode : node;
    while (current && current.parentNode !== preview) current = current.parentNode;
    // a child of the document that is no text: an element
    return current && preview?.contains(current) ? current as HTMLElement : null;
  }
  const currentBlock = () => blockOf(getSelection()!.anchorNode);
  const savedRange = () => {
    const selection = getSelection()!;
    return selection.rangeCount && visual()?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
  };
  function restoreRange(range: Range | null) {
    const preview = visual();
    if (!preview) return;
    if (!preview.contains(document.activeElement)) preview.focus({ preventScroll: true });
    if (!range) return;
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  }
  // the caret at the end of the document when it is elsewhere (a click on the toolbar before any in the document)
  function ensureCaret() {
    const preview = visual()!;
    if (preview.contains(getSelection()!.anchorNode)) return;
    preview.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(preview.lastElementChild ?? preview);
    range.collapse(false);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  }
  // a new block's text selected, so that typing replaces it
  function selectIn(element: Element | null | undefined) {
    if (!element) return;
    const target = element.matches('ul, ol, table, .tk-md-table, blockquote, pre') ? element.querySelector('th, li, p, code') ?? element : element;
    const range = document.createRange();
    const box = target.querySelector(':scope > input[type="checkbox"]');
    if (box) {
      range.setStartAfter(box);
      range.setEnd(target, target.childNodes.length);
    } else range.selectNodeContents(target);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  }

  const blockHtml = (name: string) => {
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
  };

  // Adds a block after another one (an empty paragraph is replaced), its text selected
  function insertVisualBlock(html: string, after: Element | null) {
    const preview = visual()!;
    if (!preview.contains(document.activeElement)) preview.focus({ preventScroll: true });
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    const nodes = [...template.content.childNodes];
    if (after && after.parentNode === preview) after.after(...nodes);
    else preview.append(...nodes);
    if (after && after.parentNode === preview && after.matches('p') && !after.textContent.trim() && !after.querySelector('img')) after.remove();
    hydrate(preview);
    prepareVisual(preview);
    let first = [...preview.children].find((child) => nodes.includes(child)) ?? preview.querySelector('.tk-embed:not([data-placed])');
    // `!`: a block was just added
    if (!first) first = preview.lastElementChild!;
    // a canvas or a rule: the caret goes to the paragraph after it
    if (first.matches('.tk-embed, hr')) {
      (first as HTMLElement).dataset.placed = '';
      let next = first.nextElementSibling;
      if (!next || !next.matches('p')) {
        next = document.createElement('p');
        next.innerHTML = '<br>';
        first.after(next);
      }
      first = next;
    }
    selectIn(first);
    first.scrollIntoView({ block: 'nearest' });
    visualChanged();
    return first;
  }

  function formatVisual(name: string, after: Element | null = null) {
    if (name === 'link') return void linkVisual();
    ensureCaret();
    document.execCommand('defaultParagraphSeparator', false, 'p');
    const block = after ?? currentBlock();
    const tags: Record<string, string> = { h1: 'H1', h2: 'H2', h3: 'H3', quote: 'BLOCKQUOTE' };
    if (tags[name]) document.execCommand('formatBlock', false, block?.tagName === tags[name] ? 'p' : tags[name].toLowerCase());
    else if (name === 'bold') document.execCommand('bold');
    else if (name === 'italic') document.execCommand('italic');
    else if (name === 'strike') document.execCommand('strikeThrough');
    else if (name === 'code') document.execCommand('insertHTML', false, `<code>${esc(getSelection()!.toString() || 'code')}</code>`);
    else if (name === 'bullet') document.execCommand('insertUnorderedList');
    else if (name === 'numbered') document.execCommand('insertOrderedList');
    else return void insertVisualBlock(blockHtml(name)!, block);
    visualChanged();
  }

  async function linkVisual() {
    const range = savedRange();
    const url = await promptDialog({ heading: tt('docs.format.link'), label: tt('docs.link-url'), value: 'https://', action: tt('docs.insert-action') });
    restoreRange(range);
    if (!url) return;
    if (getSelection()!.toString()) document.execCommand('createLink', false, url);
    else document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>`);
    visualChanged();
  }

  // the caret at a point of the window
  function rangeAt(x: number, y: number) {
    if (!document.caretPositionFromPoint) return document.caretRangeFromPoint(x, y);
    const position = document.caretPositionFromPoint(x, y);
    if (!position) return null;
    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    return range;
  }

  // the + at the left of the block under the pointer, and its menu
  function showAdder(block: Element | null) {
    const adder = main.querySelector<HTMLElement>('[data-doc-adder]');
    const host = visualHost();
    if (!adder || !host || !block) return;
    adderBlock = block;
    const [hostBox, blockBox] = [host.getBoundingClientRect(), block.getBoundingClientRect()];
    adder.style.top = `${blockBox.top - hostBox.top + host.scrollTop + Math.min(blockBox.height, 28) / 2 - 12}px`;
    adder.style.left = `${Math.max(2, blockBox.left - hostBox.left + host.scrollLeft - 30)}px`;
    adder.hidden = false;
  }
  function openAdderMenu(block: Element | null) {
    const menu = main.querySelector<HTMLElement>('.tk-docs__adder-menu');
    // `!` below: the adder is written with its menu
    const adder = main.querySelector('[data-doc-adder]');
    if (!menu || !block) return;
    showAdder(block);
    // the menu floats over the page (fixed): under the +, or above it when there is no room below; it scrolls inside
    menu.hidden = false;
    const box = adder!.getBoundingClientRect();
    const gap = 6;
    const below = innerHeight - box.bottom - gap * 2;
    const above = box.top - gap * 2;
    const down = below >= Math.min(menu.scrollHeight, 320) || below >= above;
    menu.style.maxHeight = `${Math.max(160, Math.min(down ? below : above, 420))}px`;
    const height = menu.getBoundingClientRect().height;
    menu.style.top = `${down ? box.bottom + gap : Math.max(gap, box.top - gap - height)}px`;
    menu.style.left = `${Math.min(box.left, innerWidth - menu.offsetWidth - gap)}px`;
    menu.scrollTop = 0;
    adder!.setAttribute('aria-expanded', 'true');
    menu.querySelector<HTMLElement>('[data-doc-add]')?.focus();
  }
  function closeAdderMenu() {
    const menu = main.querySelector<HTMLElement>('.tk-docs__adder-menu');
    if (menu) menu.hidden = true;
    main.querySelector('[data-doc-adder]')?.setAttribute('aria-expanded', 'false');
  }
  function addBlock(name: string) {
    closeAdderMenu();
    const after = adderBlock?.isConnected ? adderBlock : null;
    if (name === 'canvas') return void insertCanvas(after);
    // `!`: the menu's other names are blocks
    insertVisualBlock(blockHtml(name)!, after);
  }

  async function create(inFolder?: string) {
    let name = '';
    let folder = inFolder ?? (doc?.path.startsWith(`${root}/`) ? doc.path.slice(root.length + 1).split('/').slice(0, -1).join('/') : '');
    const body = `<label class="tk-field"><span class="tk-field__label">${esc(tt('docs.new-title'))}</span><input class="tk-input" data-new-title></label>
      <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.new-folder'))}</span><input class="tk-input tk-mono" data-new-folder list="tk-docs-folders" value="${esc(folder)}" placeholder="${esc(tt('docs.new-folder-placeholder'))}"><datalist id="tk-docs-folders">${folders.map((item) => `<option value="${esc(item)}">`).join('')}</datalist></label>`;
    const track = (event: Event) => {
      if ((event.target as Element).matches?.('[data-new-title]')) name = (event.target as HTMLInputElement).value.trim();
      if ((event.target as Element).matches?.('[data-new-folder]')) folder = (event.target as HTMLInputElement).value.trim().replace(/^\/+|\/+$/g, '');
    };
    document.addEventListener('input', track, true);
    const sure = await confirmDialog({ heading: tt('docs.new'), body, action: tt('wireframes.create'), tone: 'default' });
    document.removeEventListener('input', track, true);
    if (!sure || !name) return;
    const path = `${root}/${folder ? `${folder.split('/').map((part) => slugOf(part)).join('/')}/` : ''}${slugOf(name)}.md`;
    const response = await fetch('/__documents', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, text: `# ${name}\n\n`, create: true } satisfies WriteDocumentInput) });
    if (!response.ok) return toast(tt('docs.not-saved', { error: await response.text() }), { tone: 'danger' });
    await refresh();
    if (await open(path)) {
      mode = 'visual';
      render();
      selectIn(visual()?.querySelector('h1'));
    }
  }

  async function move() {
    const place = inspector.querySelector<HTMLInputElement>('[data-doc-place]')!.value.trim().replace(/^\/+/, '');
    const target = `${root}/${place.endsWith('.md') ? place : `${place}.md`}`;
    if (target === doc!.path) return;
    if (dirty()) await save();
    const response = await fetch('/__documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: doc!.path, to: target } satisfies MoveDocumentInput) });
    if (!response.ok) return toast(tt('docs.not-saved', { error: await response.text() }), { tone: 'danger' });
    doc!.path = target;
    await refresh();
    const url = new URL(location.href);
    url.searchParams.set('doc', target);
    history.replaceState(null, '', url);
    renderInspector();
    toast(tt('docs.moved', { path: target }), { tone: 'info' });
  }

  async function remove() {
    if (!(await confirmDialog({ heading: tt('docs.delete.heading'), body: `<p>${esc(tt('docs.delete.body', { path: doc!.path }))}</p>`, action: tt('wireframes.delete.confirm'), tone: 'danger' }))) return;
    await fetch('/__documents', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: doc!.path } satisfies DocumentPath) });
    doc!.saved = doc!.text;
    await refresh();
    toast(tt('docs.deleted'), { tone: 'info' });
    const next = documents[0]?.path;
    doc = null;
    if (next) await open(next);
    else location.reload();
  }

  // -- events (the screen's other parts handle theirs; these only act on the documents' own controls)
  list.addEventListener('click', async (event) => {
    const item = (event.target as Element).closest<HTMLElement>('[data-doc]');
    if (item) {
      event.preventDefault();
      return void open(item.dataset.doc!);
    }
    if ((event.target as Element).closest('[data-doc-new]')) void create();
  });
  bar.addEventListener('click', (event) => {
    if (!doc) return;
    const modeButton = (event.target as Element).closest<HTMLElement>('[data-doc-mode]');
    if (modeButton) {
      if (visualTimer) syncVisual();
      mode = modeButton.dataset.docMode!;
      return render();
    }
    const formatButton = (event.target as Element).closest<HTMLElement>('[data-format]');
    if (formatButton) return format(formatButton.dataset.format!);
    if ((event.target as Element).closest('[data-doc-insert]')) return insertCanvas();
  });
  // the toolbar keeps the selection of the visual document (a click on a button does not take the focus)
  bar.addEventListener('mousedown', (event) => {
    if ((event.target as Element).closest('[data-format]')) event.preventDefault();
    if ((event.target as Element).closest('[data-doc-save]')) void save();
  });
  main.addEventListener('input', (event) => {
    if (!doc) return;
    if ((event.target as Element).matches('.tk-docs__source')) return changed();
    if (visual()?.contains(event.target as Node)) visualChanged();
  });
  main.addEventListener('change', (event) => doc && (event.target as Element).matches('.tk-docs__preview input[type="checkbox"]') && ((event.target as Element).toggleAttribute('checked', (event.target as HTMLInputElement).checked), visualChanged()));
  main.addEventListener('focusin', (event) => {
    if ((event.target as Element).matches?.('.tk-docs__source')) lastSide = 'source';
    else if (visual()?.contains(event.target as Node)) lastSide = 'preview';
  });
  // a paste in the visual document is plain text (no styles from elsewhere)
  main.addEventListener('paste', (event) => {
    if (!visual()?.contains(event.target as Node)) return;
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData!.getData('text/plain'));
  });
  // a drop from elsewhere is plain text too, at the point of the drop; what is dragged inside the editor (the document or
  // its Markdown) is left to the browser, which moves it with its formatting
  let dragsOwn = false;
  const dragOver = () => (dragsOwn = false);
  main.addEventListener('dragstart', (event) => {
    if (!visual()?.contains(event.target as Node) && event.target !== source()) return;
    dragsOwn = true;
    // on what is dragged too: an element taken out of the page no longer reaches the document
    event.target!.addEventListener('dragend', dragOver, { once: true });
  });
  // Chrome may end the drag of a text on an element around it, not on the text node
  document.addEventListener('dragend', dragOver, true);
  main.addEventListener('drop', (event) => {
    const own = dragsOwn;
    dragsOwn = false;
    if (own || !visual()?.contains(event.target as Node)) return;
    event.preventDefault();
    const range = rangeAt(event.clientX, event.clientY);
    const text = event.dataTransfer!.getData('text/plain');
    if (!range || !text) return;
    visual()!.focus({ preventScroll: true });
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    document.execCommand('insertText', false, text);
  });
  main.addEventListener('mousemove', (event) => {
    if (!doc || mode === 'read' || !main.querySelector<HTMLElement>('.tk-docs__adder-menu')?.hidden) return;
    if ((event.target as Element).closest?.('[data-doc-adder]')) return;
    const block = blockOf(event.target as Node);
    if (block) showAdder(block);
  });
  // the page scrolled: the menu (fixed) would stay behind; its own list scrolling keeps it open
  // (the page scrolls in the shell, above this panel: every scroll of the document is watched)
  document.addEventListener('scroll', (event) => {
    // the document itself, when it is what scrolls, has no closest
    if (!(event.target as Element).closest?.('.tk-docs__adder-menu')) closeAdderMenu();
  }, true);
  addEventListener('resize', () => closeAdderMenu());
  main.addEventListener('keydown', (event) => {
    const menu = main.querySelector<HTMLElement>('.tk-docs__adder-menu');
    if (menu && !menu.hidden) {
      const items = [...menu.querySelectorAll<HTMLElement>('[data-doc-add]')];
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAdderMenu();
        return visual()?.focus();
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        return items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
      }
      return;
    }
    // / in an empty line opens the menu of blocks
    if (event.key === '/' && visual()?.contains(event.target as Node)) {
      const block = currentBlock();
      if (block?.matches('p') && !block.textContent.trim()) {
        event.preventDefault();
        openAdderMenu(block);
      }
    }
  });
  main.addEventListener('click', (event) => {
    if ((event.target as Element).closest('[data-doc-adder]')) {
      event.preventDefault();
      const menu = main.querySelector<HTMLElement>('.tk-docs__adder-menu')!;
      return menu.hidden ? openAdderMenu(adderBlock) : closeAdderMenu();
    }
    const add = (event.target as Element).closest<HTMLElement>('[data-doc-add]');
    if (add) return addBlock(add.dataset.docAdd!);
    if (!(event.target as Element).closest('.tk-docs__adder-menu')) closeAdderMenu();
  });
  main.addEventListener('click', (event) => {
    // a link to another document of the design opens it here
    const anchor = doc && (event.target as Element).closest('.tk-md a[href]');
    // in the visual editor a link is text to edit: Ctrl (⌘) + click follows it
    if (anchor && mode !== 'read' && !(event.ctrlKey || event.metaKey)) return event.preventDefault();
    if (!anchor || /^(https?:|#)/.test(anchor.getAttribute('href')!)) return;
    const target = new URL(anchor.getAttribute('href')!, `http://x/${doc!.path}`).pathname.slice(1);
    if (target.endsWith('.md') && (target.startsWith('documents/') || target.startsWith('architecture/docs/'))) {
      event.preventDefault();
      open(target);
    }
  });
  inspector.addEventListener('click', (event) => {
    if (!doc) return;
    const heading = (event.target as Element).closest<HTMLElement>('[data-heading]');
    if (heading) {
      event.preventDefault();
      return main.querySelector(`#${CSS.escape(heading.dataset.heading!)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if ((event.target as Element).closest('[data-doc-move]')) return move();
    if ((event.target as Element).closest('[data-doc-delete]')) return remove();
  });
  addEventListener('keydown', (event) => {
    if (!doc || document.querySelector('.tk-dialog-backdrop')) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (command && key === 's') {
      event.preventDefault();
      return dirty() && save();
    }
    if (command && key === 'k' && visual()?.contains(event.target as Node)) {
      event.preventDefault();
      return format('link');
    }
    if (mode !== 'edit' || !(event.target as Element).matches?.('.tk-docs__source') || !command) return;
    const shortcut = { b: 'bold', i: 'italic', k: 'link' }[key];
    if (shortcut) {
      event.preventDefault();
      format(shortcut);
    }
  });

  await refresh();
  return { open, close, isOpen, dirty };
}
