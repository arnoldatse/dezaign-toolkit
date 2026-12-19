// What is left to carry from the design into the project's backlog and its shared memory (when it keeps one).   npm run status
// Read it at the start of every design session, and before ending one. What is reported is decided in core/status.mjs.
import { readChanges, readDecisions } from './journal.mjs';
import { cleaningAdvice, readComments } from './comments-store.mjs';
import { changeSectionLines, reviewSectionLines } from './core/status.mjs';

const changes = await readChanges();
const decisions = await readDecisions();
for (const line of changeSectionLines(changes)) console.log(line);
const comments = await readComments();
for (const line of reviewSectionLines({ decisions, comments, advice: cleaningAdvice(comments) })) console.log(line);
