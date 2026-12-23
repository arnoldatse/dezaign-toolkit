// Pure rules of the review comments (comments.json): building a comment, changing its status, anchor or text, finding the old
// done ones, describing one for an agent. The date and the owner come in as arguments; no I/O (app/comments reads and
// writes the file). The functions that change a comment change the list given, as 0.1.x did.
//
// A comment: { id: "C-001", status: "open" | "resolved" | "done", page: "/pages/dashboard/", state: "default", lang: "en",
//   anchor: { selector, marker, component, i18n, text, tag }, body, createdOn, history: [{ on, by, status, note }] }
import { checkNotDamaged, isDamaged } from './damaged.mjs';
import { DesignError } from './errors.mjs';
import { LAYOUT } from './layout.mjs';
import { staysOnSite } from './page-url.mjs';
import { parsedJson } from './tree.mjs';

export const STATUSES = Object.freeze(['open', 'resolved', 'done'] as const);
export type Status = (typeof STATUSES)[number];

/** The anchor of a review comment (`anchorOf` of lib/anchor.ts): what finds its element again on a page. */
export type Anchor = {
  /** the CSS path from the nearest id */
  selector: string;
  /** the section marker before the element */
  marker: string;
  /** the nearest component around it ('' when none) */
  component: string;
  /** the text key of the nearest element that has one ('' when none) */
  i18n: string;
  /** its text, trimmed, runs of spaces made one, cut at 120 characters */
  text: string;
  /** its tag name, in lower case */
  tag: string;
};

/** What is wrong with the anchor of a comment: its element is lost, or reads something else (`now`). */
export type AnchorProblem =
  | { comment: Comment; problem: 'lost'; now?: undefined }
  | { comment: Comment; problem: 'changed'; now: string };

export interface HistoryEntry {
  on: string;
  by: string;
  status: Status;
  note: string;
}

export interface Comment {
  id: string;
  status: Status;
  page: string;
  state: string;
  lang: string;
  anchor: Anchor;
  /** the first anchor of a comment that moved, and when it was made */
  origin?: Anchor & { on: string };
  body: string;
  createdOn: string;
  history: HistoryEntry[];
}
const LIMITS = { body: 4000, note: 1000, field: 500 };
const ANCHOR_KEYS = ['selector', 'marker', 'component', 'i18n', 'text', 'tag'] as const satisfies readonly (keyof Anchor)[];
// a key of Anchor missing from ANCHOR_KEYS does not compile (not exported: a check of the build, no part of the contract)
type NoneLeft<Left extends never> = Left;
type AnchorKeysAreComplete = NoneLeft<Exclude<keyof Anchor, (typeof ANCHOR_KEYS)[number]>>;
/** Days after which a done comment is old. */
export const CLEAN_AFTER_DAYS = 30;
/** From this many done comments an agent advises cleaning. */
export const DONE_MANY = 20;

const clip = (value: unknown, max: number) => String(value ?? '').slice(0, max);
// `as`: ANCHOR_KEYS are all the keys of an anchor
const cleanAnchor = (anchor: Partial<Record<keyof Anchor, unknown>> | null | undefined) => Object.fromEntries(ANCHOR_KEYS.map((key) => [key, clip(anchor?.[key], LIMITS.field)])) as Anchor;
/** The error of a comment that is not there. */
export const commentMissingError = (id: string) => new DesignError('comment-missing', `No comment ${id}`, { id });
const find = (comments: Comment[], id: string) => {
  const comment = comments.find((item) => item.id === id);
  if (!comment) throw commentMissingError(id);
  return comment;
};

/** The text of a new comment, or an error (checked before the comments are read). */
export function checkCommentText(body: unknown) {
  const text = clip(body, LIMITS.body).trim();
  if (!text) throw new DesignError('comment-text', 'A comment needs a text');
  return text;
}

/** An error unless the page is a path of the design (checked before the comments are read). */
export function checkCommentPage(page: unknown): asserts page is string {
  if (typeof page !== 'string' || !page.startsWith('/') || !staysOnSite(page)) throw new DesignError('comment-page', 'A comment needs the page path');
}

/** An error unless the status is one of the statuses (checked before the comments are read). */
export function checkStatus(status: string): asserts status is Status {
  // `as`: widened to ask about any text
  if (!(STATUSES as readonly string[]).includes(status)) throw new DesignError('comment-status', `Status must be ${STATUSES.join(' or ')}`);
}

/** What a new comment is made from, not checked. */
export interface CommentInput {
  body?: unknown;
  page?: unknown;
  state?: unknown;
  lang?: unknown;
  anchor?: Partial<Record<keyof Anchor, unknown>> | null;
}

/**
 * A new comment, not yet added to the list.
 * @param comments the existing comments (for the next id)
 * @param context today as YYYY-MM-DD
 */
export function newComment(comments: Comment[], input: CommentInput, { today, owner }: { today: string; owner: string }): Comment {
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
export function applyStatus(comments: Comment[], id: string, status: string, { by, note = '' }: { by?: unknown; note?: unknown }, today: string) {
  checkStatus(status);
  const comment = find(comments, id);
  comment.status = status;
  comment.history.push({ on: today, by: clip(by, 50), status, note: clip(note, LIMITS.note) });
  return comment;
}

/** Moves a comment onto another element: the first anchor is kept as `origin`, the history says where it moved. */
export function applyAnchor(comments: Comment[], id: string, anchor: Partial<Record<keyof Anchor, unknown>> | null | undefined, note: string, today: string) {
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
export function applyEdit(comments: Comment[], id: string, body: unknown, { today, owner }: { today: string; owner: string }) {
  const text = checkCommentText(body);
  const comment = find(comments, id);
  if (comment.status !== 'open') throw new DesignError('comment-not-open', 'Only an open comment can be changed: reopen it first');
  checkNotDamaged(LAYOUT.commentsFile, text, comment.body);
  comment.body = text;
  comment.history.push({ on: today, by: owner, status: 'open', note: 'text changed' });
  return comment;
}

/** Removes a comment from the list and returns it. */
export function removeComment(comments: Comment[], id: string): Comment {
  const index = comments.findIndex((item) => item.id === id);
  if (index < 0) throw commentMissingError(id);
  // `!`: the index is the one of a comment of the list
  return comments.splice(index, 1)[0]!;
}

const daysSince = (date: string, now: number) => Math.floor((now - new Date(`${date}T00:00:00Z`).getTime()) / 86400000);
/** The date a comment was marked done (its creation date when the history has none). */
export const doneOn = (comment: Comment) => [...comment.history].reverse().find((entry) => entry.status === 'done')?.on ?? comment.createdOn;
/** The comments done more than `days` days before `now` (milliseconds). */
export function oldDone(comments: Comment[], days: number, now: number) {
  return comments.filter((comment) => comment.status === 'done' && daysSince(doneOn(comment), now) > days);
}
/** What an agent says to the owner when the done comments pile up ('' when nothing to say). */
export function cleaningAdvice(comments: Comment[], now: number) {
  const done = comments.filter((comment) => comment.status === 'done').length;
  const old = oldDone(comments, CLEAN_AFTER_DAYS, now).length;
  if (done < DONE_MANY && !old) return '';
  return `${done} comment(s) done, ${old} done more than ${CLEAN_AFTER_DAYS} days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner's OK).`;
}

/**
 * The owner of the design from the text of design.json: its "owner" trimmed, at most 80 characters, else "owner"; "owner" too when
 * there is no design.json (null) and when the name is damaged (it holds U+FFFD: design.json is not UTF-8 there), so that no
 * comment is ever signed with it. Anything else that goes wrong is thrown: a design.json that is not JSON (`file-not-json`)
 * or is `null` (TypeError) stops the server and the comments command at start, only a file that cannot be read gives "owner".
 */
export function ownerOf(configText: string | null) {
  if (configText === null) return 'owner';
  // `as`: design.json is not checked here; the owner is read as any value
  const name = String((parsedJson(LAYOUT.designFile, configText) as { owner?: unknown }).owner ?? '').trim();
  return isDamaged(name) ? 'owner' : name.slice(0, 80) || 'owner';
}

/** One line an agent can act on: where the comment is and what it says. */
export function describe(comment: Comment) {
  const where = [comment.anchor.marker && `section ${comment.anchor.marker}`, comment.anchor.component && `component ${comment.anchor.component}`, comment.anchor.i18n && `text key ${comment.anchor.i18n}`]
    .filter(Boolean)
    .join(', ');
  const origin = comment.origin && (comment.origin.selector !== comment.anchor.selector || comment.origin.text !== comment.anchor.text) ? `\n  first pinned on: ${comment.origin.selector}${comment.origin.text ? ` ("${comment.origin.text.slice(0, 60)}")` : ''}` : '';
  return `${comment.id} [${comment.status}] ${comment.page}?state=${comment.state}&lang=${comment.lang}\n  element: ${comment.anchor.selector}${where ? `\n  ${where}` : ''}${comment.anchor.text ? `\n  text: "${comment.anchor.text}"` : ''}${origin}\n  comment: ${comment.body}`;
}

/** What comments.json holds, not checked. */
export interface CommentsFile {
  comments?: Comment[];
}

/** The comments of the comments.json object `file` with their page path rewritten; whether any changed. */
export function rewriteCommentPages(file: CommentsFile, rewritePath: (path: string) => string) {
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
export const statusChangeOf = (command: string): { status: Status; by: string | undefined } => (command === 'resolve' ? { status: 'resolved', by: 'agent' } : { status: 'open', by: undefined });

/** The age asked of `comments clean [days]`, in days. */
export const cleanDaysOf = (word: unknown) => Number(word) || CLEAN_AFTER_DAYS;

/** The comments `comments` lists: every one (`all`), else the ones of the status asked. */
export const commentsShown = (comments: Comment[], which: string) => comments.filter((comment) => which === 'all' || comment.status === which);

// -- what `npm run comments` says (the texts of 0.1.x, one string per line written)

export const statusLine = (comment: Comment) => `${comment.id} is now ${comment.status}`;

// The lists are generators: the command writes each line before the next one is made, so that a damaged comment keeps the
// lines before it, as 0.1.x did.

/** `shown` are the comments listed, `which` the word asked. */
export function* listLines(shown: Comment[], which: string) {
  yield `${shown.length} ${which === 'all' ? '' : `${which} `}comment(s)`;
  for (const comment of shown) yield `\n${describe(comment)}`;
}

/** The cleaning advice under the list (nothing when there is none). */
export function* adviceLines(advice: string) {
  if (advice) yield `\n${advice}`;
}

/** The problems are the ones of `anchorProblem` (core/anchors.mts). */
export function* anchorProblemLines(problems: AnchorProblem[]) {
  yield problems.length ? `${problems.length} comment(s) to re-anchor (npm run comments -- anchor C-00x "<css selector>"):` : 'Every comment still points at its element.';
  for (const { comment, problem, now } of problems) yield `\n${describe(comment)}\n  ${problem === 'lost' ? 'LOST: no element at this place any more' : `CHANGED: the element there now reads "${now}"`}`;
}

export const movedLine = (moved: Comment) => `${moved.id} now points at ${moved.anchor.selector}${moved.anchor.text ? ` ("${moved.anchor.text.slice(0, 60)}")` : ''}`;

export const deletedLine = (removed: Comment[], days: number) => `${removed.length} comment(s) done more than ${days} days ago deleted${removed.length ? `: ${removed.map((comment) => comment.id).join(', ')}` : ''}`;

export function* oldDoneLines(old: Comment[], days: number) {
  yield `${old.length} comment(s) done more than ${days} days ago${old.length ? ' (add --yes to delete them, only after the design owner said yes)' : ''}`;
  for (const comment of old) yield `  ${comment.id} · done ${doneOn(comment)} · ${comment.page} · ${comment.body.slice(0, 80)}`;
}
