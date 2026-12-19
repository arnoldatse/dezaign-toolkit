// Pure rules of the review comments (comments.json): building a comment, changing its status, anchor or text, finding the old
// done ones, describing one for an agent. The date and the owner come in as arguments; no I/O (comments-store.mjs reads and
// writes the file). The functions that change a comment change the list given, as 0.1.x did.
//
// A comment: { id: "C-001", status: "open" | "resolved" | "done", page: "/pages/dashboard/", state: "default", lang: "en",
//   anchor: { selector, marker, component, i18n, text, tag }, body, createdOn, history: [{ on, by, status, note }] }
import { DesignError } from './errors.mjs';

export const STATUSES = ['open', 'resolved', 'done'];
const LIMITS = { body: 4000, note: 1000, field: 500 };
const ANCHOR_KEYS = ['selector', 'marker', 'component', 'i18n', 'text', 'tag'];
/** Days after which a done comment is old. */
export const CLEAN_AFTER_DAYS = 30;
/** From this many done comments an agent advises cleaning. */
export const DONE_MANY = 20;

const clip = (value, max) => String(value ?? '').slice(0, max);
const cleanAnchor = (anchor) => Object.fromEntries(ANCHOR_KEYS.map((key) => [key, clip(anchor?.[key], LIMITS.field)]));
const missing = (id) => new DesignError('comment-missing', `No comment ${id}`, { id });
const find = (comments, id) => {
  const comment = comments.find((item) => item.id === id);
  if (!comment) throw missing(id);
  return comment;
};

/**
 * A new comment, not yet added to the list.
 * @param {object[]} comments the existing comments (for the next id)
 * @param {{ body?: unknown, page?: unknown, state?: unknown, lang?: unknown, anchor?: object }} input
 * @param {{ today: string, owner: string }} context today as YYYY-MM-DD
 */
export function newComment(comments, input, { today, owner }) {
  const body = clip(input.body, LIMITS.body).trim();
  if (!body) throw new DesignError('comment-text', 'A comment needs a text');
  if (typeof input.page !== 'string' || !input.page.startsWith('/')) throw new DesignError('comment-page', 'A comment needs the page path');
  const last = comments.reduce((max, comment) => Math.max(max, Number(comment.id.slice(2)) || 0), 0);
  return {
    id: `C-${String(last + 1).padStart(3, '0')}`,
    status: 'open',
    page: clip(input.page, LIMITS.field),
    state: clip(input.state || 'default', LIMITS.field),
    lang: clip(input.lang, 10),
    anchor: cleanAnchor(input.anchor),
    body,
    createdOn: today,
    history: [{ on: today, by: owner, status: 'open', note: '' }],
  };
}

/** Sets the status of a comment of the list and adds it to the history. */
export function applyStatus(comments, id, status, { by, note = '' }, today) {
  if (!STATUSES.includes(status)) throw new DesignError('comment-status', `Status must be ${STATUSES.join(' or ')}`);
  const comment = find(comments, id);
  comment.status = status;
  comment.history.push({ on: today, by: clip(by, 50), status, note: clip(note, LIMITS.note) });
  return comment;
}

/** Moves a comment onto another element: the first anchor is kept as `origin`, the history says where it moved. */
export function applyAnchor(comments, id, anchor, note, today) {
  const comment = find(comments, id);
  const clean = cleanAnchor(anchor);
  if (!clean.selector) throw new DesignError('comment-anchor', 'An anchor needs a selector');
  comment.origin ??= { ...comment.anchor, on: comment.createdOn };
  const moved = `anchor moved: ${comment.anchor.selector}${comment.anchor.text ? ` ("${comment.anchor.text.slice(0, 40)}")` : ''} -> ${clean.selector}${clean.text ? ` ("${clean.text.slice(0, 40)}")` : ''}`;
  comment.anchor = clean;
  comment.history.push({ on: today, by: 'agent', status: comment.status, note: clip(note ? `${moved}; ${note}` : moved, LIMITS.note) });
  return comment;
}

/** Changes the text of an open comment. */
export function applyEdit(comments, id, body, { today, owner }) {
  const text = clip(body, LIMITS.body).trim();
  if (!text) throw new DesignError('comment-text', 'A comment needs a text');
  const comment = find(comments, id);
  if (comment.status !== 'open') throw new DesignError('comment-not-open', 'Only an open comment can be changed: reopen it first');
  comment.body = text;
  comment.history.push({ on: today, by: owner, status: 'open', note: 'text changed' });
  return comment;
}

/** Removes a comment from the list and returns it. */
export function removeComment(comments, id) {
  const index = comments.findIndex((item) => item.id === id);
  if (index < 0) throw missing(id);
  return comments.splice(index, 1)[0];
}

const daysSince = (date, now) => Math.floor((now - new Date(`${date}T00:00:00Z`).getTime()) / 86400000);
/** The date a comment was marked done (its creation date when the history has none). */
export const doneOn = (comment) => [...comment.history].reverse().find((entry) => entry.status === 'done')?.on ?? comment.createdOn;
/** The comments done more than `days` days before `now` (milliseconds). */
export function oldDone(comments, days, now) {
  return comments.filter((comment) => comment.status === 'done' && daysSince(doneOn(comment), now) > days);
}
/** What an agent says to the owner when the done comments pile up ('' when nothing to say). */
export function cleaningAdvice(comments, now) {
  const done = comments.filter((comment) => comment.status === 'done').length;
  const old = oldDone(comments, CLEAN_AFTER_DAYS, now).length;
  if (done < DONE_MANY && !old) return '';
  return `${done} comment(s) done, ${old} done more than ${CLEAN_AFTER_DAYS} days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner's OK).`;
}

/** One line an agent can act on: where the comment is and what it says. */
export function describe(comment) {
  const where = [comment.anchor.marker && `section ${comment.anchor.marker}`, comment.anchor.component && `component ${comment.anchor.component}`, comment.anchor.i18n && `text key ${comment.anchor.i18n}`]
    .filter(Boolean)
    .join(', ');
  const origin = comment.origin && (comment.origin.selector !== comment.anchor.selector || comment.origin.text !== comment.anchor.text) ? `\n  first pinned on: ${comment.origin.selector}${comment.origin.text ? ` ("${comment.origin.text.slice(0, 60)}")` : ''}` : '';
  return `${comment.id} [${comment.status}] ${comment.page}?state=${comment.state}&lang=${comment.lang}\n  element: ${comment.anchor.selector}${where ? `\n  ${where}` : ''}${comment.anchor.text ? `\n  text: "${comment.anchor.text}"` : ''}${origin}\n  comment: ${comment.body}`;
}
