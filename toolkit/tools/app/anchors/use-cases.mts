// The use cases of the anchors of the review comments, checked in the real pages (behavior of anchors.mjs of 0.1.x): which comments
// lost their element or whose element changed, and the full anchor of an element. Both open the pages with ?shot=1 (no toolbar)
// through the design's own server. The rules are in core/anchors.mts.
import { anchorPageUrl, anchorProblem, commentsToCheck, noElementError } from '../../core/anchors.mjs';
import { withCleanup } from '../shared/cleanup.mjs';
import { withPreview } from '../shared/preview.mjs';
import type { Preview } from '../shared/preview.mjs';
import type { Anchor, AnchorProblem, Comment } from '../../core/comments.mjs';
import type { PreviewServer } from '../ports.mjs';
import type { AnchorBrowser, AnchorPage, AnchorSession } from './ports.mjs';

/** What both use cases need. */
export interface AnchorPorts {
  server: PreviewServer;
  browser: AnchorBrowser;
}

/** What the address of the page of a comment is made of. */
export type CommentPlace = Pick<Comment, 'page' | 'state' | 'lang'>;

export interface CheckAnchorsInput {
  comments: Comment[];
}

export interface ComputeAnchorInput {
  comment: CommentPlace;
  selector: string;
}

/** Opens the page of a comment, runs `work` on it and closes the page. */
async function onPage<T>({ url, session }: Preview<AnchorSession>, comment: CommentPlace, work: (page: AnchorPage) => Promise<T>) {
  const page = await session.openPage(anchorPageUrl(url, comment));
  return withCleanup(() => work(page), [() => page.close()]);
}

export class CheckAnchorsUseCase {
  readonly server: PreviewServer;
  readonly browser: AnchorBrowser;

  constructor({ server, browser }: AnchorPorts) {
    this.server = server;
    this.browser = browser;
  }

  /** Gives every comment not done whose element is lost or changed, in the order of the comments. */
  execute({ comments }: CheckAnchorsInput): Promise<AnchorProblem[]> {
    return withPreview({ server: this.server, browser: this.browser }, async (preview) => {
      const problems: AnchorProblem[] = [];
      for (const comment of commentsToCheck(comments)) {
        const found = await onPage(preview, comment, (page) => page.elementAt(comment.anchor));
        const problem = anchorProblem(comment, found);
        if (problem) problems.push(problem);
      }
      return problems;
    });
  }
}

export class ComputeAnchorUseCase {
  readonly server: PreviewServer;
  readonly browser: AnchorBrowser;

  constructor({ server, browser }: AnchorPorts) {
    this.server = server;
    this.browser = browser;
  }

  /**
   * Gives the full anchor of the element at `selector` on the comment's page, state and language; rejects with the
   * `anchor-no-element` error when the selector matches nothing.
   */
  execute({ comment, selector }: ComputeAnchorInput): Promise<Anchor> {
    return withPreview({ server: this.server, browser: this.browser }, async (preview) => {
      const anchor = await onPage(preview, comment, (page) => page.anchorOf(selector));
      if (!anchor) throw noElementError(comment, selector);
      return anchor;
    });
  }
}
