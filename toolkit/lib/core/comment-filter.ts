// The review comments the comments screen lists: those of a status and a search, the latest id first, grouped by page, and
// the address of the page each is on.
import { whereOf } from './review-comment.js';
import type { ReviewComment } from './review-comment.js';

/**
 * The comments of the status ('all': each) whose id, text, element or page title holds `query` (already trimmed and in
 * lower case), the last id first. The ids are compared as texts: today, C-1000 comes after C-999 in the list.
 */
export const shownComments = <Comment extends Pick<ReviewComment, 'id' | 'status' | 'body' | 'anchor' | 'page'>>(
  comments: readonly Comment[], status: string, query: string, titleOf: (page: string) => string,
): Comment[] =>
  comments
    .filter((comment) => (status === 'all' || comment.status === status) && `${comment.id} ${comment.body} ${whereOf(comment.anchor)} ${titleOf(comment.page)}`.toLowerCase().includes(query))
    .sort((a, b) => b.id.localeCompare(a.id));

/** The page a comment is on, in its state and language, opened on it in the Comment mode. */
export const commentLink = (comment: Pick<ReviewComment, 'id' | 'page' | 'state' | 'lang'>): string =>
  `${comment.page}?state=${encodeURIComponent(comment.state)}&lang=${encodeURIComponent(comment.lang)}&comment=${comment.id}&mode=comment`;

/** The comments by page, the pages in the order their first comment comes in. */
export const groupByPage = <Comment extends Pick<ReviewComment, 'page'>>(comments: readonly Comment[]): { page: string; comments: Comment[] }[] =>
  [...new Set(comments.map((comment) => comment.page))].map((page) => ({ page, comments: comments.filter((comment) => comment.page === page) }));
