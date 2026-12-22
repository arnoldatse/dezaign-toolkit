// The ports of `shoot` beyond the shared ones (app/ports.mjs): the pages of the design shot in the browser, an SVG
// image drawn alone, and the pictures written. The lines the command prints as it goes go to the shared `Output` port (app/ports.mjs). Types only (JSDoc).

/**
 * One scenario's page, open in its own browser context.
 *
 * @typedef {object} ShotPage
 * @property {(kind: 'click' | 'hover' | 'measure' | 'fill' | 'press' | 'scroll' | 'wait', value: unknown) => Promise<void>} perform
 *   one step of a scenario: click (selector), hover (selector), measure (selector: pins the measure overlay with
 *   `window.designMeasure`), fill ([selector, text]), press (a key), scroll (selector: scrolled into view) and wait (milliseconds)
 * @property {(selector: string) => Promise<boolean>} hasFocus whether the element at the selector is the active element of the page
 *   (rejects when there is none)
 * @property {() => Promise<number>} overflow how many pixels the page is wider than its viewport (negative or 0: not wider)
 * @property {(options: { fullPage: boolean }) => Promise<Uint8Array>} screenshot the picture (PNG) of the whole page or of the window
 *   only, animations disabled
 * @property {() => Promise<void>} close closes the context of the page
 */

/**
 * The browser of the shoot.
 *
 * @typedef {import('../ports.mjs').BrowserSession & {
 *   openPage: (request: { url: string, viewport: { width: number, height: number }, language: string, onWarning: (text: string) => void }) => Promise<ShotPage>,
 *   renderSvg: (request: { svg: string, width: number, height: number, scale: number }) => Promise<Uint8Array>,
 * }} ShotSession
 *   `openPage` opens the address in a new context (the viewport, the locale `language`, reduced motion), calls `onWarning` with the
 *   text of every warning the page logs, and resolves once the page says it is ready (`html[data-ready="true"]`, within 10 seconds)
 *   and its fonts are loaded, else it rejects (the context is closed then). `renderSvg` draws the SVG document alone on a page
 *   of that size, at that pixel ratio, and gives the picture (PNG) of the `svg` element.
 * @typedef {import('../ports.mjs').Browser<ShotSession>} ShotBrowser
 */

/**
 * The pictures of the design, written by path relative to the design folder (same grammar and same confinement as DesignFiles: `/`,
 * no leading slash, no `.`, no `..`). The folder of the file must exist (the use case makes it), else it rejects.
 *
 * @typedef {object} Screenshots
 * @property {(path: string, picture: Uint8Array) => Promise<void>} write
 */

export {};
