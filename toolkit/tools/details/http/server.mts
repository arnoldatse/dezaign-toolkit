// The local server: on the loopback only; an uncaught error of a route is 500 "Server error", or a closed connection when the
// answer had already started.
import { createServer } from 'node:http';
import { send } from './wire.mjs';
import type { Server } from 'node:http';
import type { Route } from './route.mjs';

/** What answers a request of the local server: every route at once. */
export type Answer = Route;

/**
 * @param port 0 for a free one
 * @returns rejects when the port cannot be used
 */
export function listen(answer: Answer, port: number): Promise<Server> {
  const server = createServer((request, response) => {
    answer(request, response).catch(() => (response.headersSent ? response.destroy() : send(response, 500, 'Server error')));
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}
