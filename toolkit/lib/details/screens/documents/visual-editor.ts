// The visual editor of a document: the rendered document, editable. What is typed goes back to the Markdown 200 ms later
// (markdown-dom.ts); the toolbar formats the selection; the + at the left of a block, or / in an empty line, adds a block.
// The `!`: the page has a selection (getSelection()) where it is used; a drop or a paste has its data; a data-* attribute
// read is the one of the selector just matched. The visual document is there (preview()!) where the caret is put in it or a
// block added to it: the toolbar and the + act on a rendered document.
import { renderMarkdown } from '../../../core/markdown.js';
import type { DocumentsViewModel } from '../../../app/documents/view-model.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { esc, promptDialog } from '../../dom/ui.js';
import { blockHtml } from './document-html.js';
import { htmlToMarkdown } from './markdown-dom.js';

interface VisualEditorContext {
  main: HTMLElement;
  model: DocumentsViewModel;
  /** puts their canvases in the embeds of the rendered document */
  hydrate(article: HTMLElement): void;
  /** asks a canvas and adds it after this block, or at the caret */
  insertCanvas(after: Element | null): void;
}

export function createVisualEditor({ main, model, hydrate, insertCanvas }: VisualEditorContext) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let adderBlock: Element | null = null;
  const preview = () => main.querySelector<HTMLElement>('.tk-docs__preview');
  const visualHost = () => main.querySelector<HTMLElement>('.tk-docs__visual-host');
  const contains = (node: EventTarget | null) => preview()?.contains(node as Node);

  // the task boxes can be ticked; a canvas is one block
  function prepare(article: HTMLElement | null) {
    if (!article) return;
    article.querySelectorAll('input[type="checkbox"]').forEach((box) => box.removeAttribute('disabled'));
    article.querySelectorAll<HTMLElement>('.tk-embed').forEach((figure) => (figure.contentEditable = 'false'));
  }
  function changed() {
    clearTimeout(timer!);
    timer = setTimeout(sync, 200);
  }
  function sync() {
    clearTimeout(timer!);
    timer = null;
    const article = preview();
    if (!article || !model.isOpen) return;
    model.readVisual(htmlToMarkdown(article));
  }
  const flush = () => {
    if (timer) sync();
  };

  // the block of the visual document that holds the caret (a direct child of the document)
  function blockOf(node: Node | null | undefined) {
    const article = preview();
    let current = node?.nodeType === 3 ? node.parentNode : node;
    while (current && current.parentNode !== article) current = current.parentNode;
    // a child of the document that is no text: an element
    return current && article?.contains(current) ? current as HTMLElement : null;
  }
  const currentBlock = () => blockOf(getSelection()!.anchorNode);
  const savedRange = () => {
    const selection = getSelection()!;
    return selection.rangeCount && preview()?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
  };
  function restoreRange(range: Range | null) {
    const article = preview();
    if (!article) return;
    if (!article.contains(document.activeElement)) article.focus({ preventScroll: true });
    if (!range) return;
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  }
  // the caret at the end of the document when it is elsewhere (a click on the toolbar before any in the document)
  function ensureCaret() {
    const article = preview()!;
    if (article.contains(getSelection()!.anchorNode)) return;
    article.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(article.lastElementChild ?? article);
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

  // Adds a block after another one (an empty paragraph is replaced), its text selected
  function insertBlock(html: string, after: Element | null) {
    const article = preview()!;
    if (!article.contains(document.activeElement)) article.focus({ preventScroll: true });
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    const nodes = [...template.content.childNodes];
    if (after && after.parentNode === article) after.after(...nodes);
    else article.append(...nodes);
    if (after && after.parentNode === article && after.matches('p') && !after.textContent.trim() && !after.querySelector('img')) after.remove();
    hydrate(article);
    prepare(article);
    let first = [...article.children].find((child) => nodes.includes(child)) ?? article.querySelector('.tk-embed:not([data-placed])');
    // `!`: a block was just added
    if (!first) first = article.lastElementChild!;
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
    changed();
  }

  function format(name: string) {
    if (name === 'link') return void link();
    ensureCaret();
    document.execCommand('defaultParagraphSeparator', false, 'p');
    const block = currentBlock();
    const tags: Record<string, string> = { h1: 'H1', h2: 'H2', h3: 'H3', quote: 'BLOCKQUOTE' };
    if (tags[name]) document.execCommand('formatBlock', false, block?.tagName === tags[name] ? 'p' : tags[name].toLowerCase());
    else if (name === 'bold') document.execCommand('bold');
    else if (name === 'italic') document.execCommand('italic');
    else if (name === 'strike') document.execCommand('strikeThrough');
    else if (name === 'code') document.execCommand('insertHTML', false, `<code>${esc(getSelection()!.toString() || 'code')}</code>`);
    else if (name === 'bullet') document.execCommand('insertUnorderedList');
    else if (name === 'numbered') document.execCommand('insertOrderedList');
    // `!`: the toolbar's other names are blocks
    else return void insertBlock(blockHtml(name)!, block);
    changed();
  }

  async function link() {
    const range = savedRange();
    const url = await promptDialog({ heading: tt('docs.format.link'), label: tt('docs.link-url'), value: 'https://', action: tt('docs.insert-action') });
    restoreRange(range);
    if (!url) return;
    if (getSelection()!.toString()) document.execCommand('createLink', false, url);
    else document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>`);
    changed();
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
    insertBlock(blockHtml(name)!, after);
  }

  // a paste in the visual document is plain text (no styles from elsewhere); a drop from elsewhere is plain text too, at
  // the point of the drop; what is dragged inside the editor (the document or its Markdown) is left to the browser, which
  // moves it with its formatting
  function listenToTransfers() {
    main.addEventListener('paste', (event) => {
      if (!contains(event.target)) return;
      event.preventDefault();
      document.execCommand('insertText', false, event.clipboardData!.getData('text/plain'));
    });
    let dragsOwn = false;
    const dragOver = () => (dragsOwn = false);
    main.addEventListener('dragstart', (event) => {
      if (!contains(event.target) && event.target !== main.querySelector('.tk-docs__source')) return;
      dragsOwn = true;
      // on what is dragged too: an element taken out of the page no longer reaches the document
      event.target!.addEventListener('dragend', dragOver, { once: true });
    });
    // Chrome may end the drag of a text on an element around it, not on the text node
    document.addEventListener('dragend', dragOver, true);
    main.addEventListener('drop', (event) => {
      const own = dragsOwn;
      dragsOwn = false;
      if (own || !contains(event.target)) return;
      event.preventDefault();
      const range = rangeAt(event.clientX, event.clientY);
      const text = event.dataTransfer!.getData('text/plain');
      if (!range || !text) return;
      preview()!.focus({ preventScroll: true });
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      document.execCommand('insertText', false, text);
    });
  }

  function listenToAdder() {
    main.addEventListener('mousemove', (event) => {
      if (!model.isOpen || model.mode === 'read' || !main.querySelector<HTMLElement>('.tk-docs__adder-menu')?.hidden) return;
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
          return preview()?.focus();
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          return items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
        }
        return;
      }
      // / in an empty line opens the menu of blocks
      if (event.key === '/' && contains(event.target)) {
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
  }

  return {
    preview,
    contains,
    prepare,
    changed,
    flush,
    savedRange,
    restoreRange,
    selectIn,
    format,
    /** Adds the Markdown line of a canvas, rendered, after this block or after the one of the caret. */
    insertLine: (line: string, after: Element | null) => insertBlock(renderMarkdown(line).html, after ?? currentBlock()),
    listen() {
      listenToTransfers();
      listenToAdder();
    },
  };
}
