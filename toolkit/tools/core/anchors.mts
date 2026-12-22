// Pure rules of the anchors of the review comments, checked in the real pages: which comments are looked at, the address of the
// page of a comment, what a lost or changed element is, the error of a selector that matches nothing. No I/O, no browser
// (app/anchors drives it).
import { DesignError } from './errors.mjs';
import { pageUrl } from './page-url.mjs';
import type { AnchorProblem, Comment } from './comments.mjs';

/** The text of an element as the comparison sees it: trimmed, its runs of spaces made one. */
export const comparableText = (text: unknown) => String(text ?? '').trim().replace(/\s+/g, ' ');

/** The comments whose anchor is checked: every one not done. */
export const commentsToCheck = (comments: Comment[]) => comments.filter((item) => item.status !== 'done');

/** The address of the page of a comment, in its state and its language, without the toolbar (`origin` is the server's). */
export function anchorPageUrl(origin: string, comment: Pick<Comment, 'page' | 'state' | 'lang'>) {
  const url = pageUrl(origin, comment.page);
  url.searchParams.set('state', comment.state || 'default');
  url.searchParams.set('lang', comment.lang || '');
  url.searchParams.set('shot', '1');
  return url.href;
}

/**
 * The problem of an anchor, from what the page found at it: nothing found (lost), or an element whose text is not the one recorded
 * (changed), else none.
 */
export function anchorProblem(comment: Comment, found: { text: string } | null): AnchorProblem | null {
  if (!found) return { comment, problem: 'lost' };
  if (comment.anchor.text && comparableText(found.text) !== comparableText(comment.anchor.text)) return { comment, problem: 'changed', now: found.text };
  return null;
}

/** The error of a selector that matches no element on the page of a comment. */
export const noElementError = (comment: Pick<Comment, 'page' | 'state' | 'lang'>, selector: string) => new DesignError('anchor-no-element', `No element matches ${selector} on ${comment.page}?state=${comment.state}&lang=${comment.lang}`, { selector, page: comment.page, state: comment.state, lang: comment.lang });
