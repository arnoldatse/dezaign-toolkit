// The PreviewServer port (app/ports.mjs): the design's own server (the routes of serve.mjs) on a free port of the loopback.
import { listen } from './server.mjs';

/** @implements {import('../../app/ports.mjs').PreviewServer} */
export class HttpPreviewServer {
  /** @param {(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse) => Promise<void>} answer */
  constructor(answer) {
    this.answer = answer;
  }

  async start() {
    const server = await listen(this.answer, 0);
    return {
      url: `http://localhost:${server.address().port}`,
      stop: () => new Promise((done) => {
        server.close(() => done());
        // a browser that is gone may leave its connections open
        server.closeAllConnections();
      }),
    };
  }
}
