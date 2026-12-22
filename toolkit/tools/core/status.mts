// Pure rules of `npm run status`: which changes, decisions and comments are left to carry, and the lines the report prints. No
// I/O (app/status reads the journal and the comments and writes the lines).
import { changesToBacklog, decisionsToMemory } from './journal.mjs';
import type { Change, Decision } from './journal.mjs';
import type { Comment } from './comments.mjs';

/** A change as one line. */
export const changeLine = (change: Change) => `${change.id} · ${change.title} (${change.file}, design ${change.design})`;
/** A change already in the backlog, as one line. */
export const syncedLine = (change: Change) => `${changeLine(change)} → ${change.ticket}, ${change.syncedOn}`;
/** A review comment as one line: its id, its page and state, the start of its text. */
export const commentLine = (comment: Comment) => `${comment.id} · ${comment.page}?state=${comment.state} · ${comment.body.slice(0, 80)}`;
/** A decision as one line. */
export const decisionLine = (decision: Decision) => `${decision.id} · ${decision.title}`;

/** A section of the report: its title with the number of items, then one line per item. */
export const sectionLines = <T,>(title: string, items: T[], format: (item: T) => string) => [`\n${title}: ${items.length}`, ...items.map((item) => `  - ${format(item)}`)];

/** The first part of the report: the design changes (it is printed before the comments are read, as in 0.1.x). */
export const changeSectionLines = (changes: Change[]) => [
  ...sectionLines('Design changes in progress (not finished)', changes.filter((change) => change.status === 'in-progress'), changeLine),
  ...sectionLines('Design changes done, NOT yet in the backlog (create or update their ticket)', changesToBacklog(changes), changeLine),
  ...sectionLines('Design changes in the backlog', changes.filter((change) => change.backlog === 'synced'), syncedLine),
];

/** The second part: the review comments, the decisions and the cleaning advice (the text of the advice, if any). */
export const reviewSectionLines = ({ decisions, comments, advice }: { decisions: Decision[]; comments: Comment[]; advice: string | null | undefined }) => [
  ...sectionLines('Review comments still open (npm run comments)', comments.filter((comment) => comment.status === 'open'), commentLine),
  ...sectionLines('Review comments resolved, waiting for the owner\'s check', comments.filter((comment) => comment.status === 'resolved'), commentLine),
  ...sectionLines('Decisions NOT yet in the shared memory (the project design page)', decisionsToMemory(decisions), decisionLine),
  ...(advice ? [`\nReview comments piling up: ${advice}`] : []),
];
