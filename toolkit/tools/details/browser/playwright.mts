// The Browser ports of `shoot` and of the anchors check (app/shoot/ports.mts, app/anchors/ports.mts) on playwright-core: it
// drives the executable in DESIGN_BROWSER, else the installed Chrome, else Edge, with no download. The playwright module
// (its `chromium`) is given by the composition root, so that the tests give their own.
import { withCleanup } from '../../app/shared/cleanup.mjs';
import { noBrowserError } from '../../core/browser.mjs';
import type { Browser, BrowserContext, BrowserType, Page } from 'playwright-core';
import type { AnchorBrowser, AnchorPage, AnchorSession } from '../../app/anchors/ports.mjs';
import type { ShotBrowser, ShotPage, ShotSession } from '../../app/shoot/ports.mjs';
import type { StepKind } from '../../core/shots.mjs';

/** The playwright module and the environment the browsers are launched from. */
export interface BrowserOptions {
  chromium: BrowserType;
  environment: NodeJS.ProcessEnv;
}

/** What each step is given, as screens.json wrote it: not checked, playwright refuses what it cannot use. */
interface StepValues {
  click: string;
  hover: string;
  measure: string;
  fill: [string, string];
  press: string;
  scroll: string;
  wait: number;
}

type Steps = { [Kind in Exclude<StepKind, 'focus'>]: (page: Page, value: StepValues[Kind]) => Promise<unknown> };

/** The installed browsers tried, in this order, when DESIGN_BROWSER is not set. */
export const BROWSER_CHANNELS = Object.freeze(['chrome', 'msedge']);
/** The most a page of the design is waited for before it says it is ready, in milliseconds (shoot, anchors). */
export const SHOT_READY_TIMEOUT = 10000;
export const ANCHOR_READY_TIMEOUT = 15000;
const READY = 'html[data-ready="true"]';

/** The page that shows an SVG image alone. */
const imageDocument = (svg: string) => `<!doctype html><html><body style="margin:0">${svg}</body></html>`;

export async function launchChromium(chromium: BrowserType, environment: NodeJS.ProcessEnv): Promise<Browser> {
  if (environment.DESIGN_BROWSER) return chromium.launch({ executablePath: environment.DESIGN_BROWSER });
  // a channel that does not start (not installed, or refused by the system) is skipped: the next one is tried
  for (const channel of BROWSER_CHANNELS) {
    const browser = await chromium.launch({ channel }).catch(() => null);
    if (browser) return browser;
  }
  throw noBrowserError();
}

// one step of a scenario (app/shoot/ports.mts ShotPage)
const STEPS: Steps = {
  click: (page, selector) => page.click(selector),
  hover: (page, selector) => page.hover(selector),
  measure: (page, selector) => page.evaluate((css) => window.designMeasure?.(css), selector),
  fill: (page, [selector, text]) => page.fill(selector, text),
  press: (page, key) => page.keyboard.press(key),
  scroll: (page, selector) => page.locator(selector).scrollIntoViewIfNeeded(),
  wait: (page, milliseconds) => page.waitForTimeout(milliseconds),
};

function shotPage(context: BrowserContext, page: Page): ShotPage {
  return {
    perform: async (kind, value) => {
      // `as`: the value of the step of that kind, not checked (StepValues)
      await (STEPS[kind] as (page: Page, value: unknown) => Promise<unknown>)(page, value);
    },
    hasFocus: (selector) => page.locator(selector).evaluate((element) => element === document.activeElement),
    overflow: () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    screenshot: ({ fullPage }) => page.screenshot({ fullPage, animations: 'disabled' }),
    close: () => context.close(),
  };
}

export class PlaywrightShotBrowser implements ShotBrowser {
  readonly chromium: BrowserType;
  readonly environment: NodeJS.ProcessEnv;

  constructor({ chromium, environment }: BrowserOptions) {
    this.chromium = chromium;
    this.environment = environment;
  }

  async launch(): Promise<ShotSession> {
    const browser = await launchChromium(this.chromium, this.environment);
    return {
      close: () => browser.close(),
      openPage: async ({ url, viewport, language, onWarning }) => {
        const context = await browser.newContext({ ...(viewport !== undefined && { viewport }), reducedMotion: 'reduce', locale: language });
        try {
          const page = await context.newPage();
          page.on('console', (message) => message.type() === 'warning' && onWarning(message.text()));
          await page.goto(url);
          await page.waitForSelector(READY, { timeout: SHOT_READY_TIMEOUT });
          await page.evaluate(() => document.fonts.ready);
          return shotPage(context, page);
        } catch (error) {
          return withCleanup(() => Promise.reject(error), [() => context.close()]);
        }
      },
      renderSvg: async ({ svg, width, height, scale }) => {
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
        return withCleanup(async () => {
          const page = await context.newPage();
          await page.setContent(imageDocument(svg));
          return page.locator('body > svg').screenshot();
        }, [() => context.close()]);
      },
    };
  }
}

// the functions run in the page: the module they import is the one the pages of the design serve
const anchorPage = (page: Page): AnchorPage => ({
  elementAt: (anchor) => page.evaluate(async (pinned) => {
    const { elementOf } = await import('/lib/anchor.js');
    const element = elementOf({ anchor: pinned });
    return element ? { text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120), visible: element.getClientRects().length > 0 } : null;
  }, anchor),
  anchorOf: (selector) => page.evaluate(async (css) => {
    const { anchorOf } = await import('/lib/anchor.js');
    const element = document.querySelector(css);
    return element ? anchorOf(element) : null;
  }, selector),
  close: () => page.close(),
});

export class PlaywrightAnchorBrowser implements AnchorBrowser {
  readonly chromium: BrowserType;
  readonly environment: NodeJS.ProcessEnv;

  constructor({ chromium, environment }: BrowserOptions) {
    this.chromium = chromium;
    this.environment = environment;
  }

  async launch(): Promise<AnchorSession> {
    const browser = await launchChromium(this.chromium, this.environment);
    return {
      close: () => browser.close(),
      openPage: async (url) => {
        const page = await browser.newPage();
        try {
          await page.goto(url);
          await page.waitForSelector(READY, { state: 'attached', timeout: ANCHOR_READY_TIMEOUT });
        } catch (error) {
          return withCleanup(() => Promise.reject(error), [() => page.close()]);
        }
        return anchorPage(page);
      },
    };
  }
}
