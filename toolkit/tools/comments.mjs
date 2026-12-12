// The review comments, for an agent (no server needed).   npm run comments [-- <command>]
//   npm run comments                       the open comments, with where each one is (read them before ANY design change)
//   npm run comments -- all                every comment;  -- resolved  the ones waiting for the owner's check
//   npm run comments -- resolve C-003 "note"  mark it resolved, with a short note of what was changed (by: agent);
//                                          the design owner then marks it done in the browser, or reopens it
//   npm run comments -- reopen C-003 "why" put it back to open
//   npm run comments -- check              the comments (not done) whose element is lost or changed after a design change
//   npm run comments -- anchor C-003 "<css selector>" ["note"]  move a comment onto the element that now stands for its
//                                          original one (its page, state and language); the first anchor stays as origin
//   npm run comments -- clean [days]       the comments done more than 30 days (or [days]) ago: what would be deleted
//   npm run comments -- clean [days] --yes delete them, ONLY after the design owner said yes (they pile up and cost tokens)
import { CLEAN_AFTER_DAYS, OWNER, cleaningAdvice, deleteOldDone, describe, doneOn, oldDone, readComments, setAnchor, setStatus } from './comments-store.mjs';

const args = process.argv.slice(2);
const confirmed = args.includes('--yes');
const [command = 'open', id, ...rest] = args.filter((arg) => arg !== '--yes');
const note = rest.join(' ');

if (command === 'done') throw new Error('Only the design owner marks a comment done (in the browser). An agent marks it resolved: npm run comments -- resolve C-001 "note"');
if (command === 'resolve' || command === 'reopen') {
  if (!id) throw new Error(`Usage: npm run comments -- ${command} C-001 "note"`);
  const comment = await setStatus(id, command === 'resolve' ? 'resolved' : 'open', { by: command === 'resolve' ? 'agent' : OWNER, note });
  console.log(`${comment.id} is now ${comment.status}`);
} else if (command === 'check') {
  const { checkAnchors } = await import('./anchors.mjs');
  const problems = await checkAnchors(await readComments());
  console.log(problems.length ? `${problems.length} comment(s) to re-anchor (npm run comments -- anchor C-00x "<css selector>"):` : 'Every comment still points at its element.');
  problems.forEach(({ comment, problem, now }) => console.log(`\n${describe(comment)}\n  ${problem === 'lost' ? 'LOST: no element at this place any more' : `CHANGED: the element there now reads "${now}"`}`));
} else if (command === 'anchor') {
  const [selector, ...words] = rest;
  if (!id || !selector) throw new Error('Usage: npm run comments -- anchor C-003 "<css selector>" ["note"]');
  const comment = (await readComments()).find((item) => item.id === id);
  if (!comment) throw new Error(`No comment ${id}`);
  const { computeAnchor } = await import('./anchors.mjs');
  const moved = await setAnchor(id, await computeAnchor(comment, selector), words.join(' '));
  console.log(`${moved.id} now points at ${moved.anchor.selector}${moved.anchor.text ? ` ("${moved.anchor.text.slice(0, 60)}")` : ''}`);
} else if (command === 'clean') {
  const days = Number(id) || CLEAN_AFTER_DAYS;
  if (confirmed) {
    const removed = await deleteOldDone(days);
    console.log(`${removed.length} comment(s) done more than ${days} days ago deleted${removed.length ? `: ${removed.map((comment) => comment.id).join(', ')}` : ''}`);
  } else {
    const old = oldDone(await readComments(), days);
    console.log(`${old.length} comment(s) done more than ${days} days ago${old.length ? ' (add --yes to delete them, only after the design owner said yes)' : ''}`);
    old.forEach((comment) => console.log(`  ${comment.id} · done ${doneOn(comment)} · ${comment.page} · ${comment.body.slice(0, 80)}`));
  }
} else {
  const all = await readComments();
  const comments = all.filter((comment) => command === 'all' || comment.status === command);
  console.log(`${comments.length} ${command === 'all' ? '' : `${command} `}comment(s)`);
  comments.forEach((comment) => console.log(`\n${describe(comment)}`));
  const advice = cleaningAdvice(all);
  if (advice) console.log(`\n${advice}`);
}
