// The PreviewServer port (app/ports.mts): the design's own server (the routes of serve.mts) on a free port of the loopback.
import { listen } from './server.mjs';
import type { AddressInfo } from 'node:net';
import type { PreviewServer, StartedServer } from '../../app/ports.mjs';
import type { Answer } from './server.mjs';

export class HttpPreviewServer implements PreviewServer {
  readonly answer: Answer;

  constructor(answer: Answer) {
    this.answer = answer;
  }

  async start(): Promise<StartedServer> {
    const server = await listen(this.answer, 0);
    return {
      // `as`: a server listening on a port has an address of that kind
      url: `http://localhost:${(server.address() as AddressInfo).port}`,
      stop: () => new Promise<void>((done) => {
        server.close(() => done());
        // a browser that is gone may leave its connections open
        server.closeAllConnections();
      }),
    };
  }
}
