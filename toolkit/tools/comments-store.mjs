// The review comments of the design: comments.json, committed with the design.
// The design owner pins a comment on an element of a page, a component demo or the spec (lib/comments.js, through serve.mjs);
// an agent lists the open ones, fixes them and marks them resolved with a note (toolkit/tools/comments.mjs); the owner checks each
// resolved one and marks it done, or reopens it. Only the owner marks a comment done.
// The owner's name in the history is design.json "owner" (else "owner").
//
// A comment: { id: "C-001", status: "open" | "resolved" | "done", page: "/pages/dashboard/", state: "default", lang: "en",
//   anchor: { selector, marker, component, i18n, text, tag }, body, createdOn, history: [{ on, by, status, note }] }
import { readFile, writeFile } from 'node:fs/promises';
import { CONTENT } from './paths.mjs';
import { join } from 'node:path';

const FILE = join(CONTENT, 'comments.json');
export const STATUSES = ['open', 'resolved', 'done'];
const LIMITS = { body: 4000, note: 1000, field: 500 };
const CONFIG = join(CONTENT, 'design.json');
export const OWNER = await readFile(CONFIG, 'utf8').then((text) => String(JSON.parse(text).owner ?? '').trim().slice(0, 80) || 'owner', () => 'owner');

export async function readComments() {
  const text = await readFile(FILE, 'utf8').catch(() => '{"comments":[]}');
  return JSON.parse(text).comments ?? [];
}

async function save(comments) {
  await writeFile(FILE, `${JSON.stringify({ comments }, null, 2)}\n`, 'utf8');
}

const today = () => new Date().toISOString().slice(0, 10);
const clip = (value, max) => String(value ?? '').slice(0, max);

export async function addComment(input) {
  const body = clip(input.body, LIMITS.body).trim();
  if (!body) throw new Error('A comment needs a text');
  if (typeof input.page !== 'string' || !input.page.startsWith('/')) throw new Error('A comment needs the page path');
  const comments = await readComments();
  const last = comments.reduce((max, comment) => Math.max(max, Number(comment.id.slice(2)) || 0), 0);
  const anchor = Object.fromEntries(
    ['selector', 'marker', 'component', 'i18n', 'text', 'tag'].map((key) => [key, clip(input.anchor?.[key], LIMITS.field)]),
  );
  const comment = {
    id: `C-${String(last + 1).padStart(3, '0')}`,
    status: 'open',
    page: clip(input.page, LIMITS.field),
    state: clip(input.state || 'default', LIMITS.field),
    lang: clip(input.lang, 10),
    anchor,
    body,
    createdOn: today(),
    history: [{ on: today(), by: OWNER, status: 'open', note: '' }],
  };
  comments.push(comment);
  await save(comments);
  return comment;
}

export async function setStatus(id, status, { by = OWNER, note = '' } = {}) {
  if (!STATUSES.includes(status)) throw new Error(`Status must be ${STATUSES.join(' or ')}`);
  const comments = await readComments();
  const comment = comments.find((item) => item.id === id);
  if (!comment) throw new Error(`No comment ${id}`);
  comment.status = status;
  comment.history.push({ on: today(), by: clip(by, 50), status, note: clip(note, LIMITS.note) });
  await save(comments);
  return comment;
}

// An agent moves a comment onto the element that now stands for its original one (the design changed that element): the
// new anchor replaces the old, the very first anchor is kept as `origin` (where the comment was first pinned), and the
// history says it moved, from where to where.
export async function setAnchor(id, anchor, note = '') {
  const comments = await readComments();
  const comment = comments.find((item) => item.id === id);
  if (!comment) throw new Error(`No comment ${id}`);
  const clean = Object.fromEntries(['selector', 'marker', 'component', 'i18n', 'text', 'tag'].map((key) => [key, clip(anchor?.[key], LIMITS.field)]));
  if (!clean.selector) throw new Error('An anchor needs a selector');
  comment.origin ??= { ...comment.anchor, on: comment.createdOn };
  const moved = `anchor moved: ${comment.anchor.selector}${comment.anchor.text ? ` ("${comment.anchor.text.slice(0, 40)}")` : ''} -> ${clean.selector}${clean.text ? ` ("${clean.text.slice(0, 40)}")` : ''}`;
  comment.anchor = clean;
  comment.history.push({ on: today(), by: 'agent', status: comment.status, note: clip(note ? `${moved}; ${note}` : moved, LIMITS.note) });
  await save(comments);
  return comment;
}

// The owner changes the text of a comment while it is open (a comment marked done keeps its text: reopen it first)
export async function editComment(id, body) {
  const text = clip(body, LIMITS.body).trim();
  if (!text) throw new Error('A comment needs a text');
  const comments = await readComments();
  const comment = comments.find((item) => item.id === id);
  if (!comment) throw new Error(`No comment ${id}`);
  if (comment.status !== 'open') throw new Error('Only an open comment can be changed: reopen it first');
  comment.body = text;
  comment.history.push({ on: today(), by: OWNER, status: 'open', note: 'text changed' });
  await save(comments);
  return comment;
}

// When the comments pile up: done comments are kept as a record, but each one costs tokens every time an agent reads
// comments.json. From DONE_MANY done comments, or from one done for more than CLEAN_AFTER_DAYS days, an agent asks the
// owner whether to delete the old done ones (npm run comments -- clean): only the owner decides.
export const CLEAN_AFTER_DAYS = 30;
export const DONE_MANY = 20;
const daysSince = (date) => Math.floor((Date.now() - new Date(`${date}T00:00:00Z`).getTime()) / 86400000);
export const doneOn = (comment) => [...comment.history].reverse().find((entry) => entry.status === 'done')?.on ?? comment.createdOn;
export function oldDone(comments, days = CLEAN_AFTER_DAYS) {
  return comments.filter((comment) => comment.status === 'done' && daysSince(doneOn(comment)) > days);
}
export function cleaningAdvice(comments) {
  const done = comments.filter((comment) => comment.status === 'done').length;
  const old = oldDone(comments).length;
  if (done < DONE_MANY && !old) return '';
  return `${done} comment(s) done, ${old} done more than ${CLEAN_AFTER_DAYS} days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner's OK).`;
}

// Delete the comments done more than `days` days ago (npm run comments -- clean --yes, after the owner's OK)
export async function deleteOldDone(days = CLEAN_AFTER_DAYS) {
  const comments = await readComments();
  const removed = oldDone(comments, days);
  await save(comments.filter((comment) => !removed.includes(comment)));
  return removed;
}

// The owner deletes a comment (an agent deletes only the old done ones, with clean, after the owner's OK)
export async function deleteComment(id) {
  const comments = await readComments();
  const index = comments.findIndex((item) => item.id === id);
  if (index < 0) throw new Error(`No comment ${id}`);
  const [removed] = comments.splice(index, 1);
  await save(comments);
  return removed;
}

// One line an agent can act on: where the comment is and what it says.
export function describe(comment) {
  const where = [comment.anchor.marker && `section ${comment.anchor.marker}`, comment.anchor.component && `component ${comment.anchor.component}`, comment.anchor.i18n && `text key ${comment.anchor.i18n}`]
    .filter(Boolean)
    .join(', ');
  const origin = comment.origin && (comment.origin.selector !== comment.anchor.selector || comment.origin.text !== comment.anchor.text) ? `\n  first pinned on: ${comment.origin.selector}${comment.origin.text ? ` ("${comment.origin.text.slice(0, 60)}")` : ''}` : '';
  return `${comment.id} [${comment.status}] ${comment.page}?state=${comment.state}&lang=${comment.lang}\n  element: ${comment.anchor.selector}${where ? `\n  ${where}` : ''}${comment.anchor.text ? `\n  text: "${comment.anchor.text}"` : ''}${origin}\n  comment: ${comment.body}`;
}
