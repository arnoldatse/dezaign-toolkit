// What is left to carry from the design into the project's backlog and its shared memory (when it keeps one).   npm run status
// Read it at the start of every design session, and before ending one.
import { readChanges, readDecisions } from './journal.mjs';
import { cleaningAdvice, readComments } from './comments-store.mjs';

const changes = await readChanges();
const decisions = await readDecisions();

const inProgress = changes.filter((change) => change.status === 'in-progress');
const toTicket = changes.filter((change) => change.status === 'done' && change.backlog !== 'synced');
const synced = changes.filter((change) => change.backlog === 'synced');
const toMemory = decisions.filter((decision) => !decision.memory?.startsWith('synced') && decision.memory !== 'not used');

section('Design changes in progress (not finished)', inProgress, line);
section('Design changes done, NOT yet in the backlog (create or update their ticket)', toTicket, line);
section('Design changes in the backlog', synced, (change) => `${line(change)} → ${change.ticket}, ${change.syncedOn}`);
const comments = await readComments();
section('Review comments still open (npm run comments)', comments.filter((comment) => comment.status === 'open'), (comment) => `${comment.id} · ${comment.page}?state=${comment.state} · ${comment.body.slice(0, 80)}`);
section('Review comments resolved, waiting for the owner\'s check', comments.filter((comment) => comment.status === 'resolved'), (comment) => `${comment.id} · ${comment.page}?state=${comment.state} · ${comment.body.slice(0, 80)}`);
section('Decisions NOT yet in the shared memory (the project design page)', toMemory, (decision) => `${decision.id} · ${decision.title}`);
const advice = cleaningAdvice(comments);
if (advice) console.log(`\nReview comments piling up: ${advice}`);

function section(title, items, format) {
  console.log(`\n${title}: ${items.length}`);
  items.forEach((item) => console.log(`  - ${format(item)}`));
}

function line(change) {
  return `${change.id} · ${change.title} (${change.file}, design ${change.design})`;
}
