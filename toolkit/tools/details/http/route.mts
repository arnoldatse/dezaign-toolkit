// The two shapes of a route of the frozen HTTP API: a read answers 404 with the text of a failure, a write first passes the
// method and same-origin guard (403), then the JSON body (400), and answers 400 with the text of a failure. Every failure of the
// action is answered with its text, as 0.1.x did (docs/ARCHITECTURE.md, "The local HTTP API"; the exception of CR-06).
import { errorText } from '../error-text.mjs';
import { json, readJson, sameOrigin, send } from './wire.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { RequestBody } from './wire.mjs';

/** One route: it reads the request and writes the answer. */
export type Route = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

/** The two shapes of a route. */
export type RouteKinds = ReturnType<typeof routeKinds>;

/**
 * @param content the absolute design folder
 */
export function routeKinds(content: string) {
  return {
    async read(response: ServerResponse, action: () => Promise<unknown>) {
      try {
        json(response, 200, await action());
      } catch (error) {
        // `as`: what an action throws has a message
        send(response, 404, await errorText(content, error as Error));
      }
    },

    /**
     * @param methods the methods the route writes with, null for any (the action answers 405)
     * @param action writes the answer itself
     */
    async write(request: IncomingMessage, response: ServerResponse, methods: string[] | null, action: (input: RequestBody) => Promise<void> | void) {
      // `!`: a request a server receives has a method
      if ((methods && !methods.includes(request.method!)) || !sameOrigin(request)) return send(response, 403, 'Forbidden');
      const input = await readJson(request);
      if (!input) return send(response, 400, 'Bad request');
      try {
        await action(input);
      } catch (error) {
        send(response, 400, await errorText(content, error as Error));
      }
    },
  };
}
