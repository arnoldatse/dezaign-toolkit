// What the functions run in the pages of the design (details/browser/playwright.mts) use from those pages. Types only, for the
// build project: the pages are not converted yet (toolkit/lib is DT-19b's).

// The module toolkit/lib/anchor.js, imported in the page by its public address. An ambient module cannot be named by a path that
// starts with "/", so this is a pattern; its star is at the end, so that it matches only the public address.
declare module '/lib/anchor.js*' {
  type Anchor = import('../toolkit/tools/core/comments.mjs').Anchor;
  export function anchorOf(element: Element): Anchor;
  export function elementOf(comment: { anchor: Anchor }): Element | null;
}

// the measure overlay of toolkit/lib/measure.js, when the page has it
interface Window {
  designMeasure?: (selector: string) => unknown;
}
