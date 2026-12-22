// `npm run comments`: the review comments, for an agent (no server needed). The commands:
//   (none)                        the open comments, with where each one is
//   all, resolved                 every comment, the ones waiting for the owner's check
//   resolve|reopen C-003 "note"   marks it resolved (by: agent), puts it back to open (by: the owner)
//   check                         the comments (not done) whose element is lost or changed
//   anchor C-003 "<css selector>" ["note"]   moves a comment onto the element that now stands for its original one
//   clean [days] [--yes]          the comments done more than 30 days (or [days]) ago: what would be deleted, or deletes them
import { adviceLines, anchorProblemLines, cleanDaysOf, deletedLine, doneRefusedError, listLines, movedLine, oldDoneLines, statusChangeOf, statusLine } from '../../core/comments.mjs';
import { composeDesign } from '../composition.mjs';

// playwright is loaded only by the two commands that open the pages
const anchorsOf = async (folders) => (await import('../composition-browser.mjs')).composeAnchors(folders);

/**
 * @param {{ content: string, toolkit: string, args: string[], output?: import('../../app/ports.mjs').Output,
 *   anchors?: typeof anchorsOf }} options `anchors` wires the use cases that open the pages
 */
export async function runComments({ content, toolkit, args, output, anchors = anchorsOf }) {
  const useCases = await composeDesign({ content, toolkit, output });
  const confirmed = args.includes('--yes');
  const [command = 'open', id, ...rest] = args.filter((arg) => arg !== '--yes');
  const run = { useCases, output: useCases.output, id, rest, confirmed, anchors: () => anchors({ content, toolkit }) };
  if (command === 'done') throw doneRefusedError();
  if (command === 'resolve' || command === 'reopen') return setStatus(run, command);
  if (command === 'check') return check(run);
  if (command === 'anchor') return anchor(run);
  if (command === 'clean') return clean(run);
  return list(run, command);
}

/** Writes each line as soon as it is made. */
const say = (output, lines) => {
  for (const line of lines) output.write(line);
};

async function setStatus({ useCases, output, id, rest }, command) {
  if (!id) throw new Error(`Usage: npm run comments -- ${command} C-001 "note"`);
  output.write(statusLine(await useCases.setCommentStatus.execute({ id, ...statusChangeOf(command), note: rest.join(' ') })));
}

async function check({ output, anchors }) {
  const { checkCommentAnchors } = await anchors();
  say(output, anchorProblemLines(await checkCommentAnchors.execute()));
}

async function anchor({ output, id, rest, anchors }) {
  const [selector, ...words] = rest;
  if (!id || !selector) throw new Error('Usage: npm run comments -- anchor C-003 "<css selector>" ["note"]');
  const { reanchorComment } = await anchors();
  output.write(movedLine(await reanchorComment.execute({ id, selector, note: words.join(' ') })));
}

async function clean({ useCases, output, id, confirmed }) {
  const days = cleanDaysOf(id);
  if (confirmed) return output.write(deletedLine(await useCases.deleteOldDoneComments.execute({ days }), days));
  return say(output, oldDoneLines(await useCases.previewOldDoneComments.execute({ days }), days));
}

async function list({ useCases, output }, command) {
  const review = useCases.reviewComments.execute({ which: command });
  say(output, listLines((await review.next()).value.comments, command));
  say(output, adviceLines((await review.next()).value.advice));
}
