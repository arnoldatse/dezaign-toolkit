// The ports of the anchors check beyond the shared ones (app/ports.mjs): the pages of the design, opened in the browser,
// that answer about the elements the review comments are anchored on. Types only (JSDoc).

/**
 * A page of the design opened in the browser, with its comments anchors to look at.
 *
 * @typedef {import('../../core/anchors.mjs').Anchor} Anchor
 *
 * @typedef {object} AnchorPage
 * @property {(anchor: Anchor) => Promise<{ text: string, visible: boolean } | null>} elementAt the element the anchor of a comment
 *   finds on the page (`elementOf` of lib/anchor.js): its text (trimmed, runs of spaces made one, cut at 120 characters) and
 *   whether it is displayed, or null when it finds none
 * @property {(selector: string) => Promise<Anchor | null>} anchorOf the full anchor of the first element the CSS selector matches
 *   (`anchorOf` of lib/anchor.js), or null when it matches none
 * @property {() => Promise<void>} close
 */

/**
 * The browser of the anchors check.
 *
 * @typedef {import('../ports.mjs').BrowserSession & { openPage: (url: string) => Promise<AnchorPage> }} AnchorSession
 *   `openPage` opens the address and resolves once the page says it is ready (its `html[data-ready="true"]`, within 15 seconds),
 *   else it rejects and closes the page it opened (the caller has no page to close then)
 * @typedef {import('../ports.mjs').Browser<AnchorSession>} AnchorBrowser
 */

export {};
