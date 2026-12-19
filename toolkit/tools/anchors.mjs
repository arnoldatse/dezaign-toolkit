// The anchors of the review comments, checked in the real pages (for the agents; needs Chrome or Edge, like the shoot).
//   checkAnchors()             every comment not done whose element is lost (not found) or changed (its text is not the one
//                              recorded): after a design change, these must be re-anchored on their new element
//   computeAnchor(comment, selector)  the full anchor of the element at `selector`, on the comment's page, state and language
// Both open the pages with ?shot=1 (no toolbar) through the design's own server, on a free port.
import { startServer } from './serve.mjs';
import { launchBrowser } from './browser-launch.mjs';
import { anchorPageUrl, anchorProblem, commentsToCheck, noElementError } from './core/anchors.mjs';
import { toLegacy } from './legacy-error.mjs';

async function withPages(work) {
  const server = await startServer(0);
  const browser = await launchBrowser();
  const open = async (comment) => {
    const page = await browser.newPage();
    await page.goto(anchorPageUrl(`http://localhost:${server.address().port}`, comment));
    await page.waitForSelector('html[data-ready="true"]', { state: 'attached', timeout: 15000 });
    return page;
  };
  try {
    return await work(open);
  } finally {
    await browser.close();
    server.close();
  }
}

export function checkAnchors(comments) {
  return withPages(async (open) => {
    const problems = [];
    for (const comment of commentsToCheck(comments)) {
      const page = await open(comment);
      const found = await page.evaluate(async (anchor) => {
        const { elementOf } = await import('/lib/anchor.js');
        const element = elementOf({ anchor });
        return element ? { text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120), visible: element.getClientRects().length > 0 } : null;
      }, comment.anchor);
      await page.close();
      const problem = anchorProblem(comment, found);
      if (problem) problems.push(problem);
    }
    return problems;
  });
}

export function computeAnchor(comment, selector) {
  return withPages(async (open) => {
    const page = await open(comment);
    const anchor = await page.evaluate(async (css) => {
      const { anchorOf } = await import('/lib/anchor.js');
      const element = document.querySelector(css);
      return element ? anchorOf(element) : null;
    }, selector);
    await page.close();
    if (!anchor) throw toLegacy(noElementError(comment, selector));
    return anchor;
  });
}
