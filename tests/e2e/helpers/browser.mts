// The browser of the end-to-end tests (development tool, not shipped): Chrome or Edge (or DESIGN_BROWSER). A test that
// finds none is skipped with that reason on a development machine, and fails in the CI, which must not stay green having
// verified nothing. Apart from design-fixture.mts: the other tests do not load Playwright.
import type { TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { launchChromium } from '../../../dist/toolkit/tools/details/browser/playwright.mjs';

export const NO_BROWSER = 'no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)';

/** Skips a test that found no browser; fails it in the CI. */
export function skipWithoutBrowser(t: TestContext) {
  // the launch says "not found" for a browser that does not start too
  if (process.env.CI) throw new Error(`the CI has no browser that starts: ${NO_BROWSER}`);
  t.skip(NO_BROWSER);
}

/** The browser started, or null when there is none; any other failure is thrown. */
export async function launchBrowser() {
  try {
    return await launchChromium(chromium, process.env);
  } catch (error) {
    if (!(error as Error).message.includes('No Chrome or Edge found')) throw error;
    return null;
  }
}
