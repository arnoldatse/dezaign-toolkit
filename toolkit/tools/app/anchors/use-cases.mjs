// The use cases of the anchors of the review comments, checked in the real pages (behavior of anchors.mjs of 0.1.x): which comments
// lost their element or whose element changed, and the full anchor of an element. Both open the pages with ?shot=1 (no toolbar)
// through the design's own server. The rules are in core/anchors.mjs.
import { anchorPageUrl, anchorProblem, commentsToCheck, noElementError } from '../../core/anchors.mjs';
import { withCleanup } from '../shared/cleanup.mjs';
import { withPreview } from '../shared/preview.mjs';

/** @typedef {import('../ports.mjs').PreviewServer} PreviewServer */
/** @typedef {import('./ports.mjs').AnchorBrowser} AnchorBrowser */
/** @typedef {import('../../core/anchors.mjs').Anchor} Anchor */

/** Opens the page of a comment, runs `work` on it and closes the page. */
async function onPage({ url, session }, comment, work) {
  const page = await session.openPage(anchorPageUrl(url, comment));
  return withCleanup(() => work(page), [() => page.close()]);
}

export class CheckAnchorsUseCase {
  /** @param {{ server: PreviewServer, browser: AnchorBrowser }} ports */
  constructor({ server, browser }) {
    this.server = server;
    this.browser = browser;
  }

  /**
   * @param {{ comments: { page: string, state?: string, lang?: string, status?: string, anchor: Anchor }[] }} input
   * @returns {Promise<ReturnType<typeof anchorProblem>[]>} every comment not done whose element is lost or changed, in the order of the comments
   */
  execute({ comments }) {
    return withPreview({ server: this.server, browser: this.browser }, async (preview) => {
      const problems = [];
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
  /** @param {{ server: PreviewServer, browser: AnchorBrowser }} ports */
  constructor({ server, browser }) {
    this.server = server;
    this.browser = browser;
  }

  /**
   * @param {{ comment: { page: string, state?: string, lang?: string }, selector: string }} input
   * @returns {Promise<Anchor>} the full anchor of the element at `selector` on the comment's page, state and language; rejects with
   *   the `anchor-no-element` error when the selector matches nothing
   */
  execute({ comment, selector }) {
    return withPreview({ server: this.server, browser: this.browser }, async (preview) => {
      const anchor = await onPage(preview, comment, (page) => page.anchorOf(selector));
      if (!anchor) throw noElementError(comment, selector);
      return anchor;
    });
  }
}
