// What shoot and anchors share: the design's server and a browser, started in that order for one piece of work, and closed in the
// opposite order whatever the work does (behavior of the two commands of 0.1.x: server first, then browser, browser closed first).
// A failing close or stop never hides the error of the work (shared/cleanup.mts). A feature imports this, never another feature (CR-13).
import type { Browser, BrowserSession, PreviewServer } from '../ports.mjs';
import { withCleanup } from './cleanup.mjs';

/** What the server and the browser are. */
export interface PreviewPorts<Session extends BrowserSession> {
  server: PreviewServer;
  browser: Browser<Session>;
}

/** The server's origin and the launched browser. */
export interface Preview<Session extends BrowserSession> {
  url: string;
  session: Session;
}

/** Starts the server, launches the browser, runs `work` and closes both. */
export async function withPreview<Session extends BrowserSession, T>({ server, browser }: PreviewPorts<Session>, work: (preview: Preview<Session>) => Promise<T>): Promise<T> {
  const preview = await server.start();
  let session: Session;
  try {
    session = await browser.launch();
  } catch (error) {
    // 0.1.x left the server running here and let the process exit on the error; a use case does not leak it
    return withCleanup(() => Promise.reject(error), [() => preview.stop()]);
  }
  return withCleanup(() => work({ url: preview.url, session }), [() => session.close(), () => preview.stop()]);
}
