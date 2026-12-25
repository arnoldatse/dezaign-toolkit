// DOM helpers for the pages and components of a design, typed without a cast in their code:
// `import { element, copy } from '/lib/dom.js'`.

/** The element that matches; throws, naming the selector, when there is none or when it is not of `kind`. */
export function element(selector: string, root?: ParentNode): HTMLElement;
export function element<Kind extends Element>(selector: string, root: ParentNode, kind: new () => Kind): Kind;
export function element(selector: string, root: ParentNode = document, kind: new () => Element = HTMLElement): Element {
  const found = root.querySelector(selector);
  if (!found) throw new Error(`No element matches "${selector}"`);
  if (!(found instanceof kind)) throw new Error(`The element that matches "${selector}" is not of the expected type ${kind.name}`);
  return found;
}

/** A copy of a node, of the same type; `deep` (default true) copies what it holds. */
export function copy<Kind extends Node>(source: Kind, deep = true): Kind {
  // a clone is of the class of what is cloned, which the type of cloneNode (Node) does not say
  return source.cloneNode(deep) as Kind;
}
