// The anchors of the review comments, checked in the real pages (for the agents; needs Chrome or Edge, like the shoot).
//   checkAnchors()             every comment not done whose element is lost (not found) or changed (its text is not the one
//                              recorded): after a design change, these must be re-anchored on their new element
//   computeAnchor(comment, selector)  the full anchor of the element at `selector`, on the comment's page, state and language
// Both open the pages with ?shot=1 (no toolbar) through the design's own server, on a free port.
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

async function launchBrowser() {
  if (process.env.DESIGN_BROWSER) return chromium.launch({ executablePath: process.env.DESIGN_BROWSER });
  for (const channel of ['chrome', 'msedge']) {
    const browser = await chromium.launch({ channel }).catch(() => null);
    if (browser) return browser;
  }
  throw new Error('No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
}

async function withPages(work) {
  const server = await startServer(0);
  const browser = await launchBrowser();
  const open = async (comment) => {
    const page = await browser.newPage();
    const url = new URL(comment.page, `http://localhost:${server.address().port}`);
    url.searchParams.set('state', comment.state || 'default');
    url.searchParams.set('lang', comment.lang || '');
    url.searchParams.set('shot', '1');
    await page.goto(url.href);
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

const normal = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');

export function checkAnchors(comments) {
  return withPages(async (open) => {
    const problems = [];
    for (const comment of comments.filter((item) => item.status !== 'done')) {
      const page = await open(comment);
      const found = await page.evaluate(async (anchor) => {
        const { elementOf } = await import('/lib/anchor.js');
        const element = elementOf({ anchor });
        return element ? { text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120), visible: element.getClientRects().length > 0 } : null;
      }, comment.anchor);
      await page.close();
      if (!found) problems.push({ comment, problem: 'lost' });
      else if (comment.anchor.text && normal(found.text) !== normal(comment.anchor.text)) problems.push({ comment, problem: 'changed', now: found.text });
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
    if (!anchor) throw new Error(`No element matches ${selector} on ${comment.page}?state=${comment.state}&lang=${comment.lang}`);
    return anchor;
  });
}
