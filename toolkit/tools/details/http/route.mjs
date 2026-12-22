// The two shapes of a route of the frozen HTTP API: a read answers 404 with the text of a failure, a write first passes the
// method and same-origin guard (403), then the JSON body (400), and answers 400 with the text of a failure. Every failure of the
// action is answered with its text, as 0.1.x did (docs/ARCHITECTURE.md, "The local HTTP API"; the exception of CR-06).
import { errorText } from '../error-text.mjs';
import { json, readJson, sameOrigin, send } from './wire.mjs';

/**
 * @param {string} content the absolute design folder
 */
export function routeKinds(content) {
  return {
    /** @param {() => Promise<unknown>} action */
    async read(response, action) {
      try {
        json(response, 200, await action());
      } catch (error) {
        send(response, 404, await errorText(content, error));
      }
    },

    /**
     * @param {string[] | null} methods the methods the route writes with, null for any (the action answers 405)
     * @param {(input: any) => Promise<unknown>} action writes the answer itself
     */
    async write(request, response, methods, action) {
      if ((methods && !methods.includes(request.method)) || !sameOrigin(request)) return send(response, 403, 'Forbidden');
      const input = await readJson(request);
      if (!input) return send(response, 400, 'Bad request');
      try {
        await action(input);
      } catch (error) {
        send(response, 400, await errorText(content, error));
      }
    },
  };
}
