// What shoot and anchors share: the design's server and a browser, started in that order for one piece of work, and closed in the
// opposite order whatever the work does (behavior of the two commands of 0.1.x: server first, then browser, browser closed first).
// A failing close or stop never hides the error of the work (shared/cleanup.mjs). A feature imports this, never another feature (CR-13).
import { withCleanup } from './cleanup.mjs';

/** @typedef {import('../ports.mjs').PreviewServer} PreviewServer */
/** @typedef {import('../ports.mjs').BrowserSession} BrowserSession */

/**
 * Starts the server, launches the browser, runs `work` and closes both.
 * @template {BrowserSession} Session
 * @template T
 * @param {{ server: PreviewServer, browser: import('../ports.mjs').Browser<Session> }} ports
 * @param {(preview: { url: string, session: Session }) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function withPreview({ server, browser }, work) {
  const preview = await server.start();
  let session;
  try {
    session = await browser.launch();
  } catch (error) {
    // 0.1.x left the server running here and let the process exit on the error; a use case does not leak it
    return withCleanup(() => Promise.reject(error), [() => preview.stop()]);
  }
  return withCleanup(() => work({ url: preview.url, session }), [() => session.close(), () => preview.stop()]);
}
