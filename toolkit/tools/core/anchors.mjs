// Pure rules of the anchors of the review comments, checked in the real pages: which comments are looked at, the address of the
// page of a comment, what a lost or changed element is, the error of a selector that matches nothing. No I/O, no browser
// (app/anchors drives it).
import { DesignError } from './errors.mjs';

/**
 * The anchor of a review comment (`anchorOf` of lib/anchor.js): what finds its element again on a page.
 * @typedef {object} Anchor
 * @property {string} selector the CSS path from the nearest id
 * @property {string} marker the section marker before the element
 * @property {string} component the nearest component around it ('' when none)
 * @property {string} i18n the text key of the nearest element that has one ('' when none)
 * @property {string} text its text, trimmed, runs of spaces made one, cut at 120 characters
 * @property {string} tag its tag name, in lower case
 */

/** The text of an element as the comparison sees it: trimmed, its runs of spaces made one. */
export const comparableText = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');

/** The comments whose anchor is checked: every one not done. */
export const commentsToCheck = (comments) => comments.filter((item) => item.status !== 'done');

/** The address of the page of a comment, in its state and its language, without the toolbar (`origin` is the server's). */
export function anchorPageUrl(origin, comment) {
  const url = new URL(comment.page, origin);
  url.searchParams.set('state', comment.state || 'default');
  url.searchParams.set('lang', comment.lang || '');
  url.searchParams.set('shot', '1');
  return url.href;
}

/**
 * The problem of an anchor, from what the page found at it: nothing found (lost), or an element whose text is not the one recorded
 * (changed), else none.
 * @param {{ anchor: { text?: string } }} comment
 * @param {{ text: string } | null} found
 * @returns {{ comment: object, problem: 'lost' } | { comment: object, problem: 'changed', now: string } | null}
 */
export function anchorProblem(comment, found) {
  if (!found) return { comment, problem: 'lost' };
  if (comment.anchor.text && comparableText(found.text) !== comparableText(comment.anchor.text)) return { comment, problem: 'changed', now: found.text };
  return null;
}

/** The error of a selector that matches no element on the page of a comment. */
export const noElementError = (comment, selector) => new DesignError('anchor-no-element', `No element matches ${selector} on ${comment.page}?state=${comment.state}&lang=${comment.lang}`, { selector, page: comment.page, state: comment.state, lang: comment.lang });
