// The ports of the anchors check beyond the shared ones (app/ports.mts): the pages of the design, opened in the browser,
// that answer about the elements the review comments are anchored on. Types only.
import type { Anchor } from '../../core/comments.mjs';
import type { Browser, BrowserSession } from '../ports.mjs';

/** What the element of an anchor reads: its text (trimmed, runs of spaces made one, cut at 120 characters) and whether it is displayed. */
export interface FoundElement {
  text: string;
  visible: boolean;
}

/** A page of the design opened in the browser, with its comments anchors to look at. */
export interface AnchorPage {
  /** the element the anchor of a comment finds on the page (`elementOf` of lib/details/dom/anchor.ts), or null when it finds none */
  elementAt: (anchor: Anchor) => Promise<FoundElement | null>;
  /** the full anchor of the first element the CSS selector matches (`anchorOf` of lib/details/dom/anchor.ts), or null when it matches none */
  anchorOf: (selector: string) => Promise<Anchor | null>;
  close: () => Promise<void>;
}

export interface AnchorSession extends BrowserSession {
  /**
   * opens the address and resolves once the page says it is ready (its `html[data-ready="true"]`, within 15 seconds), else it
   * rejects and closes the page it opened (the caller has no page to close then)
   */
  openPage: (url: string) => Promise<AnchorPage>;
}

/** The browser of the anchors check. */
export type AnchorBrowser = Browser<AnchorSession>;
