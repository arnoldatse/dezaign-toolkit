// Launches the browser of the commands that take pictures of the pages (shoot, anchors): playwright-core drives the executable in
// DESIGN_BROWSER, else the installed Chrome, else Edge. No download. (A Browser adapter by the units 3a and 3b.)
import { chromium } from 'playwright-core';
import { noBrowserError } from './core/browser.mjs';
import { toLegacy } from './legacy-error.mjs';

/** The installed browsers tried, in this order, when DESIGN_BROWSER is not set. */
const BROWSER_CHANNELS = ['chrome', 'msedge'];

export async function launchBrowser() {
  if (process.env.DESIGN_BROWSER) return chromium.launch({ executablePath: process.env.DESIGN_BROWSER });
  for (const channel of BROWSER_CHANNELS) {
    const browser = await chromium.launch({ channel }).catch(() => null);
    if (browser) return browser;
  }
  throw toLegacy(noBrowserError());
}
