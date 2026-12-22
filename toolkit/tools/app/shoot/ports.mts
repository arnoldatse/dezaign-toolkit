// The ports of `shoot` beyond the shared ones (app/ports.mts): the pages of the design shot in the browser, an SVG
// image drawn alone, and the pictures written. The lines the command prints as it goes go to the shared `Output` port (app/ports.mts). Types only.
import type { DesignConfig } from '../../../lib/core/design-config.js';
import type { StepKind } from '../../core/shots.mjs';
import type { Browser, BrowserSession } from '../ports.mjs';

/** One scenario's page, open in its own browser context. */
export interface ShotPage {
  /**
   * one step of a scenario: click (selector), hover (selector), measure (selector: pins the measure overlay with
   * `window.designMeasure`), fill ([selector, text]), press (a key), scroll (selector: scrolled into view) and wait (milliseconds)
   */
  perform: (kind: Exclude<StepKind, 'focus'>, value: unknown) => Promise<void>;
  /** whether the element at the selector is the active element of the page (rejects when there is none) */
  hasFocus: (selector: string) => Promise<boolean>;
  /** how many pixels the page is wider than its viewport (negative or 0: not wider) */
  overflow: () => Promise<number>;
  /** the picture (PNG) of the whole page or of the window only, animations disabled */
  screenshot: (options: { fullPage: boolean }) => Promise<Uint8Array>;
  /** closes the context of the page */
  close: () => Promise<void>;
}

export type ViewportSize = DesignConfig['viewports'][string];

export interface PageRequest {
  url: string;
  /** undefined when a scenario names a viewport the design does not have */
  viewport: ViewportSize | undefined;
  language: string;
  onWarning: (text: string) => void;
}

export interface SvgRequest {
  svg: string;
  width: number;
  height: number;
  scale: number;
}

export interface ShotSession extends BrowserSession {
  /**
   * opens the address in a new context (the viewport, the locale `language`, reduced motion), calls `onWarning` with the text of
   * every warning the page logs, and resolves once the page says it is ready (`html[data-ready="true"]`, within 10 seconds) and
   * its fonts are loaded, else it rejects (the context is closed then)
   */
  openPage: (request: PageRequest) => Promise<ShotPage>;
  /** draws the SVG document alone on a page of that size, at that pixel ratio, and gives the picture (PNG) of the `svg` element */
  renderSvg: (request: SvgRequest) => Promise<Uint8Array>;
}

/** The browser of the shoot. */
export type ShotBrowser = Browser<ShotSession>;

/**
 * The pictures of the design, written by path relative to the design folder (same grammar and same confinement as DesignFiles: `/`,
 * no leading slash, no `.`, no `..`). The folder of the file must exist (the use case makes it), else it rejects.
 */
export interface Screenshots {
  write: (path: string, picture: Uint8Array) => Promise<void>;
}
