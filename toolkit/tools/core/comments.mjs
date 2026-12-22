// Pure rules of the review comments (comments.json): building a comment, changing its status, anchor or text, finding the old
// done ones, describing one for an agent. The date and the owner come in as arguments; no I/O (app/comments reads and
// writes the file). The functions that change a comment change the list given, as 0.1.x did.
//
// A comment: { id: "C-001", status: "open" | "resolved" | "done", page: "/pages/dashboard/", state: "default", lang: "en",
//   anchor: { selector, marker, component, i18n, text, tag }, body, createdOn, history: [{ on, by, status, note }] }
import { DesignError } from './errors.mjs';

/** @typedef {{ selector: string, marker: string, component: string, i18n: string, text: string, tag: string }} Anchor */
/** @typedef {{ on: string, by: string, status: string, note: string }} HistoryEntry */
/** @typedef {{ id: string, status: 'open' | 'resolved' | 'done', page: string, state: string, lang: string, anchor: Anchor, origin?: Anchor & { on: string }, body: string, createdOn: string, history: HistoryEntry[] }} Comment */

export const STATUSES = Object.freeze(['open', 'resolved', 'done']);
const LIMITS = { body: 4000, note: 1000, field: 500 };
const ANCHOR_KEYS = ['selector', 'marker', 'component', 'i18n', 'text', 'tag'];
/** Days after which a done comment is old. */
export const CLEAN_AFTER_DAYS = 30;
/** From this many done comments an agent advises cleaning. */
export const DONE_MANY = 20;

const clip = (value, max) => String(value ?? '').slice(0, max);
const cleanAnchor = (anchor) => Object.fromEntries(ANCHOR_KEYS.map((key) => [key, clip(anchor?.[key], LIMITS.field)]));
/** The error of a comment that is not there. */
export const commentMissingError = (id) => new DesignError('comment-missing', `No comment ${id}`, { id });
const find = (comments, id) => {
  const comment = comments.find((item) => item.id === id);
  if (!comment) throw commentMissingError(id);
  return comment;
};

/** The text of a new comment, or an error (checked before the comments are read). */
export function checkCommentText(body) {
  const text = clip(body, LIMITS.body).trim();
  if (!text) throw new DesignError('comment-text', 'A comment needs a text');
  return text;
}

/** An error unless the page is a path (checked before the comments are read). */
export function checkCommentPage(page) {
  if (typeof page !== 'string' || !page.startsWith('/')) throw new DesignError('comment-page', 'A comment needs the page path');
}

/** An error unless the status is one of the statuses (checked before the comments are read). */
export function checkStatus(status) {
  if (!STATUSES.includes(status)) throw new DesignError('comment-status', `Status must be ${STATUSES.join(' or ')}`);
}

/**
 * A new comment, not yet added to the list.
 * @param {Comment[]} comments the existing comments (for the next id)
 * @param {{ body?: unknown, page?: unknown, state?: unknown, lang?: unknown, anchor?: object }} input
 * @param {{ today: string, owner: string }} context today as YYYY-MM-DD
 * @returns {Comment}
 */
export function newComment(comments, input, { today, owner }) {
  const body = checkCommentText(input.body);
  checkCommentPage(input.page);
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
  checkStatus(status);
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
  const text = checkCommentText(body);
  const comment = find(comments, id);
  if (comment.status !== 'open') throw new DesignError('comment-not-open', 'Only an open comment can be changed: reopen it first');
  comment.body = text;
  comment.history.push({ on: today, by: owner, status: 'open', note: 'text changed' });
  return comment;
}

/** Removes a comment from the list and returns it. */
export function removeComment(comments, id) {
  const index = comments.findIndex((item) => item.id === id);
  if (index < 0) throw commentMissingError(id);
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

/**
 * The owner of the design from the text of design.json: its "owner" trimmed, at most 80 characters, else "owner"; "owner" too when
 * there is no design.json (null). Anything else that goes wrong is thrown, as in 0.1.x: a design.json that is not JSON (SyntaxError)
 * or is `null` (TypeError) stops the server and the comments command at start, only a file that cannot be read gives "owner".
 * @param {string | null} configText
 */
export function ownerOf(configText) {
  if (configText === null) return 'owner';
  return String(JSON.parse(configText).owner ?? '').trim().slice(0, 80) || 'owner';
}

/** One line an agent can act on: where the comment is and what it says. */
export function describe(comment) {
  const where = [comment.anchor.marker && `section ${comment.anchor.marker}`, comment.anchor.component && `component ${comment.anchor.component}`, comment.anchor.i18n && `text key ${comment.anchor.i18n}`]
    .filter(Boolean)
    .join(', ');
  const origin = comment.origin && (comment.origin.selector !== comment.anchor.selector || comment.origin.text !== comment.anchor.text) ? `\n  first pinned on: ${comment.origin.selector}${comment.origin.text ? ` ("${comment.origin.text.slice(0, 60)}")` : ''}` : '';
  return `${comment.id} [${comment.status}] ${comment.page}?state=${comment.state}&lang=${comment.lang}\n  element: ${comment.anchor.selector}${where ? `\n  ${where}` : ''}${comment.anchor.text ? `\n  text: "${comment.anchor.text}"` : ''}${origin}\n  comment: ${comment.body}`;
}

/** The comments of the comments.json object `file` with their page path rewritten; whether any changed. */
export function rewriteCommentPages(file, rewritePath) {
  let changed = false;
  for (const comment of file.comments ?? []) {
    const next = rewritePath(comment.page);
    if (next !== comment.page) {
      comment.page = next;
      changed = true;
    }
  }
  return changed;
}

/** The refusal of the command `comments done`: only the owner marks a comment done, in the browser. */
export const doneRefusedError = () => new DesignError('comment-done-refused', 'Only the design owner marks a comment done (in the browser). An agent marks it resolved: npm run comments -- resolve C-001 "note"');

/** What `comments resolve` and `comments reopen` do: the status, and who did it (undefined: the design owner). */
export const statusChangeOf = (command) => (command === 'resolve' ? { status: 'resolved', by: 'agent' } : { status: 'open', by: undefined });

/** The age asked of `comments clean [days]`, in days. */
export const cleanDaysOf = (word) => Number(word) || CLEAN_AFTER_DAYS;

/** The comments `comments` lists: every one (`all`), else the ones of the status asked. */
export const commentsShown = (comments, which) => comments.filter((comment) => which === 'all' || comment.status === which);

// -- what `npm run comments` says (the texts of 0.1.x, one string per line written)

export const statusLine = (comment) => `${comment.id} is now ${comment.status}`;

// The lists are generators: the command writes each line before the next one is made, so that a damaged comment keeps the
// lines before it, as 0.1.x did.

/** `shown` are the comments listed, `which` the word asked. */
export function* listLines(shown, which) {
  yield `${shown.length} ${which === 'all' ? '' : `${which} `}comment(s)`;
  for (const comment of shown) yield `\n${describe(comment)}`;
}

/** The cleaning advice under the list (nothing when there is none). */
export function* adviceLines(advice) {
  if (advice) yield `\n${advice}`;
}

/** The problems are the ones of `anchorProblem` (core/anchors.mjs). */
export function* anchorProblemLines(problems) {
  yield problems.length ? `${problems.length} comment(s) to re-anchor (npm run comments -- anchor C-00x "<css selector>"):` : 'Every comment still points at its element.';
  for (const { comment, problem, now } of problems) yield `\n${describe(comment)}\n  ${problem === 'lost' ? 'LOST: no element at this place any more' : `CHANGED: the element there now reads "${now}"`}`;
}

export const movedLine = (moved) => `${moved.id} now points at ${moved.anchor.selector}${moved.anchor.text ? ` ("${moved.anchor.text.slice(0, 60)}")` : ''}`;

export const deletedLine = (removed, days) => `${removed.length} comment(s) done more than ${days} days ago deleted${removed.length ? `: ${removed.map((comment) => comment.id).join(', ')}` : ''}`;

export function* oldDoneLines(old, days) {
  yield `${old.length} comment(s) done more than ${days} days ago${old.length ? ' (add --yes to delete them, only after the design owner said yes)' : ''}`;
  for (const comment of old) yield `  ${comment.id} · done ${doneOn(comment)} · ${comment.page} · ${comment.body.slice(0, 80)}`;
}
