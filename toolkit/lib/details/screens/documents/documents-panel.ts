// The documents of a screen (Documents: content/documents/; Architecture: content/architecture/docs/): the list in folders
// in the sidebar, a document read (rendered Markdown, its canvases shown live), written in the page itself (Visual:
// visual-editor.ts) or in its Markdown (the Markdown at the left, the same editable result at the right), its outline and
// its canvases in the inspector. What the person does is the view model's (lib/app/documents/); this composes it, draws what
// it says and listens.
//   const documents = await startDocuments({ root, list, main, bar, inspector, title, onOpen })
//   documents.open(path)   documents.close()   documents.isOpen()   documents.dirty()
// The `!`: an element read is in the markup written here (or is the one just matched), and its data-* attributes with it;
// the document is open where its own controls act; the Markdown field is there where it is used.
import type { DocumentAddress, DocumentQuestions } from '../../../app/documents/ports.js';
import { CreateDocumentUseCase, DeleteDocumentUseCase, ListCanvasChoicesUseCase, ListDocumentsUseCase, MoveDocumentUseCase, ReadDocumentUseCase, SaveDocumentUseCase } from '../../../app/documents/use-cases.js';
import { DocumentsViewModel } from '../../../app/documents/view-model.js';
import { areaOf, typedFolder } from '../../../core/document-path.js';
import type { DocumentsRoot } from '../../../core/document-path.js';
import { formatSelection, insertBlock } from '../../../core/markdown-edit.js';
import type { Edited, FormatName } from '../../../core/markdown-edit.js';
import { renderMarkdown } from '../../../core/markdown.js';
import type { RenderedMarkdown } from '../../../core/markdown.js';
import { startFolders } from '../../dom/folders.js';
import { notifier } from '../../dom/notifier.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog, esc } from '../../dom/ui.js';
import { HttpCanvasCatalog } from '../../http/http-canvas-catalog.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpDocumentRepository } from '../../http/http-documents.js';
import { confirmLeaving } from '../confirm-leaving.js';
import { createFoldersViewModel, listFoldersUseCase, preferences, session } from '../design-session.js';
import { barHtml, documentHtml, inspectorHtml, listHtml, newDocumentHtml } from './document-html.js';
import { hydrate } from './embed-viewer.js';
import { askCanvas } from './insert-canvas.js';
import { createVisualEditor } from './visual-editor.js';

export interface DocumentsOptions {
  root: DocumentsRoot;
  list: HTMLElement;
  main: HTMLElement;
  bar: HTMLElement;
  inspector: HTMLElement;
  title: string;
  /** asked before the first document is opened in the main area: false keeps what is there */
  onOpen?: () => Promise<boolean>;
}

type VisualEditor = ReturnType<typeof createVisualEditor>;

const address: DocumentAddress = {
  show: (path) => replaceAddress((query) => {
    ['diagram', 'id'].forEach((name) => query.delete(name));
    query.set('doc', path);
  }),
  follow: (path) => replaceAddress((query) => query.set('doc', path)),
  reload: () => location.reload(),
};

function replaceAddress(change: (query: URLSearchParams) => void) {
  const url = new URL(location.href);
  change(url.searchParams);
  history.replaceState(null, '', url);
}

async function askNew(folders: readonly string[], inFolder: string) {
  let name = '';
  let folder = inFolder;
  const track = (event: Event) => {
    if ((event.target as Element).matches?.('[data-new-title]')) name = (event.target as HTMLInputElement).value.trim();
    if ((event.target as Element).matches?.('[data-new-folder]')) folder = typedFolder((event.target as HTMLInputElement).value);
  };
  document.addEventListener('input', track, true);
  const sure = await confirmDialog({ heading: tt('docs.new'), body: newDocumentHtml(folders, inFolder), action: tt('wireframes.create'), tone: 'default' });
  document.removeEventListener('input', track, true);
  return sure ? { name, folder } : null;
}

const questions: DocumentQuestions = {
  confirmLeave: () => confirmLeaving('docs.leave.body'),
  confirmDelete: (path) => confirmDialog({ heading: tt('docs.delete.heading'), body: `<p>${esc(tt('docs.delete.body', { path }))}</p>`, action: tt('wireframes.delete.confirm'), tone: 'danger' }),
  askNew,
  askCanvas,
};

function createViewModel(root: DocumentsRoot, onOpen: () => Promise<boolean>, flush: () => void) {
  const http = new HttpClient((url, init) => fetch(url, init));
  const repository = new HttpDocumentRepository(http);
  return new DocumentsViewModel({ root, pages: session.config.pages, onOpen }, {
    list: new ListDocumentsUseCase(repository),
    read: new ReadDocumentUseCase(repository),
    save: new SaveDocumentUseCase(repository),
    create: new CreateDocumentUseCase(repository),
    move: new MoveDocumentUseCase(repository),
    remove: new DeleteDocumentUseCase(repository),
    canvases: new ListCanvasChoicesUseCase(new HttpCanvasCatalog(http)),
    listFolders: listFoldersUseCase,
    questions,
    address,
    editor: { flush },
    notifier,
  });
}

// -- events (the screen's other parts handle theirs; these only act on the documents' own controls)
function listenToList(model: DocumentsViewModel, list: HTMLElement) {
  list.addEventListener('click', async (event) => {
    const item = (event.target as Element).closest<HTMLElement>('[data-doc]');
    if (item) {
      event.preventDefault();
      return void model.open(item.dataset.doc!);
    }
    if ((event.target as Element).closest('[data-doc-new]')) void model.create();
  });
}

function listenToBar(model: DocumentsViewModel, bar: HTMLElement, format: (name: string) => void, insertCanvas: () => Promise<void>) {
  bar.addEventListener('click', (event) => {
    if (!model.isOpen) return;
    const modeButton = (event.target as Element).closest<HTMLElement>('[data-doc-mode]');
    // `as`: the data-doc-mode of the markup is a mode
    if (modeButton) return model.setMode(modeButton.dataset.docMode as typeof model.mode);
    const formatButton = (event.target as Element).closest<HTMLElement>('[data-format]');
    if (formatButton) return format(formatButton.dataset.format!);
    if ((event.target as Element).closest('[data-doc-insert]')) return insertCanvas();
  });
  // the toolbar keeps the selection of the visual document (a click on a button does not take the focus)
  bar.addEventListener('mousedown', (event) => {
    if ((event.target as Element).closest('[data-format]')) event.preventDefault();
    if ((event.target as Element).closest('[data-doc-save]')) void model.save();
  });
}

// what is typed, ticked and focused in the document, then the visual editor's own events, then the links
function listenToMain(model: DocumentsViewModel, main: HTMLElement, visual: VisualEditor, changed: () => void) {
  main.addEventListener('input', (event) => {
    if (!model.isOpen) return;
    if ((event.target as Element).matches('.tk-docs__source')) return changed();
    if (visual.contains(event.target)) visual.changed();
  });
  main.addEventListener('change', (event) => model.isOpen && (event.target as Element).matches('.tk-docs__preview input[type="checkbox"]') && ((event.target as Element).toggleAttribute('checked', (event.target as HTMLInputElement).checked), visual.changed()));
  main.addEventListener('focusin', (event) => {
    if ((event.target as Element).matches?.('.tk-docs__source')) model.focused('source');
    else if (visual.contains(event.target)) model.focused('preview');
  });
  visual.listen();
  main.addEventListener('click', (event) => {
    // a link to another document of the design opens it here; in the visual editor a link is text to edit: Ctrl (⌘) + click
    // follows it
    const anchor = (event.target as Element).closest('.tk-md a[href]');
    if (anchor && model.followLink(anchor.getAttribute('href')!, event.ctrlKey || event.metaKey)) event.preventDefault();
  });
}

function listenToInspector(model: DocumentsViewModel, main: HTMLElement, inspector: HTMLElement) {
  inspector.addEventListener('click', (event) => {
    if (!model.isOpen) return;
    const heading = (event.target as Element).closest<HTMLElement>('[data-heading]');
    if (heading) {
      event.preventDefault();
      return main.querySelector(`#${CSS.escape(heading.dataset.heading!)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if ((event.target as Element).closest('[data-doc-move]')) return model.move(inspector.querySelector<HTMLInputElement>('[data-doc-place]')!.value);
    if ((event.target as Element).closest('[data-doc-delete]')) return model.delete();
  });
}

function listenToKeys(model: DocumentsViewModel, visual: VisualEditor, format: (name: string) => void) {
  addEventListener('keydown', (event) => {
    if (!model.isOpen || document.querySelector('.tk-dialog-backdrop')) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (command && key === 's') {
      event.preventDefault();
      return void model.saveChanges();
    }
    if (command && key === 'k' && visual.contains(event.target)) {
      event.preventDefault();
      return format('link');
    }
    if (model.mode !== 'edit' || !(event.target as Element).matches?.('.tk-docs__source') || !command) return;
    const shortcut = { b: 'bold', i: 'italic', k: 'link' }[key];
    if (shortcut) {
      event.preventDefault();
      format(shortcut);
    }
  });
}

export async function startDocuments({ root, list, main, bar, inspector, title, onOpen = async () => true }: DocumentsOptions) {
  const area = areaOf(root);
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  const model = createViewModel(root, onOpen, () => visual.flush());
  const showCanvases = (article: Element | null) => hydrate(article, () => preferences.designLanguage() ?? session.config.defaultLanguage);
  const visual = createVisualEditor({ main, model, hydrate: showCanvases, insertCanvas: (after) => void insertCanvas(after) });
  const source = () => main.querySelector<HTMLTextAreaElement>('.tk-docs__source');

  function renderList() {
    list.innerHTML = listHtml({ area, title, rows: model.rows, folders: model.folders, open: model.path, preferences });
  }

  function renderBar() {
    if (model.isOpen) bar.innerHTML = barHtml(model.mode, model.dirty);
  }

  function renderInspector(rendered: RenderedMarkdown = renderMarkdown(model.text!)) {
    inspector.innerHTML = inspectorHtml(root, model.path!, rendered);
  }

  function render() {
    if (!model.isOpen) return;
    main.classList.add('tk-docs__host');
    renderBar();
    const rendered = renderMarkdown(model.text!);
    main.innerHTML = documentHtml(model.mode, model.text!, rendered);
    showCanvases(main.querySelector('.tk-md'));
    if (model.mode !== 'read') visual.prepare(visual.preview());
    renderInspector(rendered);
    document.title = `${rendered.headings[0]?.text ?? model.path} · ${title}`;
  }

  model.redraw.on((part) => {
    if (part === 'list') renderList();
    else if (part === 'document') render();
    else if (part === 'bar') renderBar();
    else renderInspector();
  });
  model.closed.on(() => main.classList.remove('tk-docs__host'));
  model.rewritten.on(() => {
    const field = source();
    if (field && document.activeElement !== field) field.value = model.text!;
    renderBar();
    renderInspector();
  });
  model.created.on(() => visual.selectIn(visual.preview()?.querySelector('h1')));

  startFolders(list, {
    createModel: createFoldersViewModel,
    area,
    onNew: (folder) => model.create(folder),
    beforeMove: (path) => model.beforeItemMove(path),
    inTurn: (move) => model.whileMoving(move),
    onChanged: (change) => model.followFolders(change),
  });

  // -- editing: the toolbar works on the selection of the Markdown, or of the rendered document
  // the field takes the Markdown edited, then the preview follows 250 ms after the last change
  function write(transform: (text: string, start: number, end: number) => Edited) {
    const field = source()!;
    const { text, selection } = transform(field.value, field.selectionStart, field.selectionEnd);
    field.value = text;
    field.focus();
    field.setSelectionRange(...selection);
    changed();
  }
  function format(name: string) {
    if (model.writesRendered) return visual.format(name);
    const words = { link: tt('docs.link-text'), text: tt('docs.text'), column: tt('docs.column') };
    // `as`: the toolbar's names
    write((text, start, end) => formatSelection(name as FormatName, text, start, end, words));
  }
  function changed() {
    model.type(source()!.value);
    clearTimeout(previewTimer!);
    previewTimer = setTimeout(() => {
      const preview = visual.preview();
      if (!preview) return;
      const scroll = preview.scrollTop;
      const rendered = renderMarkdown(model.text);
      preview.innerHTML = rendered.html || '<p><br></p>';
      showCanvases(preview);
      visual.prepare(preview);
      preview.scrollTop = scroll;
      renderInspector(rendered);
    }, 250);
  }

  // Insert a canvas: a diagram, a wireframe or a page of the design (with a state), at the caret
  async function insertCanvas(after: Element | null = null) {
    // the selection is taken before the window opens
    const range = visual.savedRange();
    const inserted = await model.chooseEmbed();
    if (!inserted) return;
    if (inserted.rendered) {
      visual.restoreRange(range);
      return void visual.insertLine(inserted.line, after);
    }
    write((text, start) => insertBlock(inserted.line, 0, text, start));
  }

  listenToList(model, list);
  listenToBar(model, bar, format, insertCanvas);
  listenToMain(model, main, visual, changed);
  listenToInspector(model, main, inspector);
  listenToKeys(model, visual, format);

  await model.load();
  return { open: (path: string) => model.open(path), close: () => model.close(), isOpen: () => model.isOpen, dirty: () => model.dirty };
}
