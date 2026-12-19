// The review comments of the design: comments.json, committed with the design.
// The design owner pins a comment on an element of a page, a component demo or the spec (lib/comments.js, through serve.mjs);
// an agent lists the open ones, fixes them and marks them resolved with a note (toolkit/tools/comments.mjs); the owner checks each
// resolved one and marks it done, or reopens it. Only the owner marks a comment done.
// The owner's name in the history is design.json "owner" (else "owner"). The rules are in core/comments.mjs.
import { readFile, writeFile } from 'node:fs/promises';
import { CONTENT } from './paths.mjs';
import { join } from 'node:path';
import * as core from './core/comments.mjs';
import { legacy } from './legacy-error.mjs';

export { STATUSES, CLEAN_AFTER_DAYS, DONE_MANY, doneOn, describe } from './core/comments.mjs';

const FILE = join(CONTENT, 'comments.json');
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

export async function addComment(input) {
  legacy(() => core.checkCommentText(input.body));
  legacy(() => core.checkCommentPage(input.page));
  const comments = await readComments();
  const comment = legacy(() => core.newComment(comments, input, { today: today(), owner: OWNER }));
  comments.push(comment);
  await save(comments);
  return comment;
}

export async function setStatus(id, status, { by = OWNER, note = '' } = {}) {
  legacy(() => core.checkStatus(status));
  const comments = await readComments();
  const comment = legacy(() => core.applyStatus(comments, id, status, { by, note }, today()));
  await save(comments);
  return comment;
}

// An agent moves a comment onto the element that now stands for its original one (see core/comments.mjs applyAnchor)
export async function setAnchor(id, anchor, note = '') {
  const comments = await readComments();
  const comment = legacy(() => core.applyAnchor(comments, id, anchor, note, today()));
  await save(comments);
  return comment;
}

// The owner changes the text of a comment while it is open (a comment marked done keeps its text: reopen it first)
export async function editComment(id, body) {
  legacy(() => core.checkCommentText(body));
  const comments = await readComments();
  const comment = legacy(() => core.applyEdit(comments, id, body, { today: today(), owner: OWNER }));
  await save(comments);
  return comment;
}

export const oldDone = (comments, days = core.CLEAN_AFTER_DAYS) => core.oldDone(comments, days, Date.now());
export const cleaningAdvice = (comments) => core.cleaningAdvice(comments, Date.now());

// Delete the comments done more than `days` days ago (npm run comments -- clean --yes, after the owner's OK)
export async function deleteOldDone(days = core.CLEAN_AFTER_DAYS) {
  const comments = await readComments();
  const removed = oldDone(comments, days);
  await save(comments.filter((comment) => !removed.includes(comment)));
  return removed;
}

// The owner deletes a comment (an agent deletes only the old done ones, with clean, after the owner's OK)
export async function deleteComment(id) {
  const comments = await readComments();
  const removed = legacy(() => core.removeComment(comments, id));
  await save(comments);
  return removed;
}
