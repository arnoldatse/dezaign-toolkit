// Where a review comment is pinned (the Comment mode, and tools/anchors.mts for the agents): a CSS path from the nearest id,
// plus what helps a person or an agent find it again (the section marker, the component, the text key, the text, the tag).
// Loaded in the design's pages; never part of an application.
// The `!`: a node walked up to below body has a parent, a comment node has a text, and a match of the pattern has its group.
import type { Anchor } from '../../core/review-comment.js';

// -- where a comment is: a CSS path from the nearest id, plus what helps a person or an agent find it
export function anchorOf(element: Element): Anchor {
  const host = element.closest('[id]');
  const parts = [];
  for (let node: Element | null = element; node && node !== host && node !== document.body; node = node.parentElement) {
    const siblings = [...node.parentElement!.children].filter((child) => child.tagName === node.tagName);
    parts.unshift(siblings.length > 1 ? `${node.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(node) + 1})` : node.tagName.toLowerCase());
  }
  const root = host && host !== document.body ? `#${CSS.escape(host.id)}` : 'body';
  return {
    selector: [root, ...parts].join(' > '),
    marker: markerBefore(element),
    component: componentOf(element),
    i18n: element.closest<HTMLElement>('[data-i18n]')?.dataset.i18n ?? '',
    text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120),
    tag: element.tagName.toLowerCase(),
  };
}

// The nearest component around the element; a layout component that holds the whole page (the shell) does not count.
export function componentOf(element: Element) {
  for (let node: Element | null | undefined = element.closest('[data-rendered]'); node; node = node.parentElement?.closest('[data-rendered]')) {
    if (!node.querySelector('main')) return node.tagName.toLowerCase();
  }
  return '';
}

// The section marker of the page (<!-- [page.section] -->) that comes last before the element.
export function markerBefore(element: Element) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
  let found = '';
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) {
      const match = node.nodeValue!.match(/\[([\w.-]+)\]/);
      if (match) found = match[1]!;
    } else break;
  }
  return found;
}

// The element a comment points at: its CSS path, else the element with its text key; null when it is not found
export function elementOf(comment: { anchor: Pick<Anchor, 'selector' | 'i18n'> }): Element | null {
  try {
    const found = comment.anchor.selector ? document.querySelector(comment.anchor.selector) : null;
    if (found) return found;
  } catch {
    // an old selector that no longer parses: look for the text key
  }
  return comment.anchor.i18n ? document.querySelector(`[data-i18n="${CSS.escape(comment.anchor.i18n)}"]`) : null;
}
