// The local server: on the loopback only; an uncaught error of a route is 500 "Server error", or a closed connection when the
// answer had already started.
import { createServer } from 'node:http';
import { send } from './wire.mjs';

/**
 * @param {(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse) => Promise<void>} answer
 * @param {number} port 0 for a free one
 * @returns {Promise<import('node:http').Server>} rejects when the port cannot be used
 */
export function listen(answer, port) {
  const server = createServer((request, response) => {
    answer(request, response).catch(() => (response.headersSent ? response.destroy() : send(response, 500, 'Server error')));
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}
