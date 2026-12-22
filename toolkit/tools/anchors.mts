// The anchors of the review comments, checked in the real pages (for the agents; needs Chrome or Edge, like the shoot).
//   checkAnchors(comments)             every comment not done whose element is lost (not found) or changed (its text is not the
//                                      one recorded): after a design change, these must be re-anchored on their new element
//   computeAnchor(comment, selector)   the full anchor of the element at `selector`, on the comment's page, state and language
// Both open the pages with ?shot=1 (no toolbar) through the design's own server, on a free port.
import { CONTENT, TOOLKIT } from './paths.mjs';
import { composeAnchors } from './details/composition-browser.mjs';
import { runCommand } from './details/cli/failure.mjs';
import type { CommentPlace } from './app/anchors/use-cases.mjs';
import type { Comment } from './core/comments.mjs';

const folders = { content: CONTENT, toolkit: TOOLKIT };

export const checkAnchors = (comments: Comment[]) => runCommand(CONTENT, async () => (await composeAnchors(folders)).checkAnchors.execute({ comments }));

export const computeAnchor = (comment: CommentPlace, selector: string) => runCommand(CONTENT, async () => (await composeAnchors(folders)).computeAnchor.execute({ comment, selector }));
