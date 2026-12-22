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
import { CONTENT, TOOLKIT } from './paths.mjs';
import { runComments } from './details/cli/comments.mjs';
import { runCommand } from './details/cli/failure.mjs';

await runCommand(CONTENT, () => runComments({ content: CONTENT, toolkit: TOOLKIT, args: process.argv.slice(2) }));
