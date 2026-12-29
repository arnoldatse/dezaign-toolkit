// The dialog opened over a page (an overlay): what a test waits for before it sends a key to the page under it.
import type { Page } from 'playwright-core';

/**
 * Waits until the frame of the dialog is loaded and has been given the focus, which happens at its "load": a key sent
 * before could go into the frame.
 */
export async function overlayFocused(page: Page): Promise<void> {
  const frame = (await (await page.locator('iframe.design-overlay').elementHandle())!.contentFrame())!;
  await frame.waitForLoadState('load');
  await page.waitForFunction(() => document.activeElement?.matches('iframe.design-overlay'));
}
