// The PreviewServer port (app/ports.mts): the design's own server (the routes of serve.mts) on a free port of the loopback.
import { listen } from './server.mjs';
import type { AddressInfo } from 'node:net';
import type { PreviewServer, StartedServer } from '../../app/ports.mjs';
import type { Answer } from './server.mjs';

/** What one session of the server answers with; `close` stops what its answers started. */
export interface AnswerSession {
  answer: Answer;
  close: () => Promise<void>;
}

export class HttpPreviewServer implements PreviewServer {
  readonly open: () => AnswerSession;

  /** @param open called at each start: what it gives is closed by the stop of that start */
  constructor(open: () => AnswerSession) {
    this.open = open;
  }

  async start(): Promise<StartedServer> {
    const { answer, close } = this.open();
    const server = await listen(answer, 0);
    return {
      // `as`: a server listening on a port has an address of that kind
      url: `http://localhost:${(server.address() as AddressInfo).port}`,
      stop: async () => {
        await new Promise<void>((done) => {
          server.close(() => done());
          // a browser that is gone may leave its connections open
          server.closeAllConnections();
        });
        await close();
      },
    };
  }
}
