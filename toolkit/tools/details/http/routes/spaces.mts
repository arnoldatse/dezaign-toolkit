// /__spaces: GET describes them (outside the route kinds: a failure is 500), POST does the action asked.
import { done, json, send } from '../wire.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UseCases } from '../../composition.mjs';
import type { RouteKinds } from '../route.mjs';
import type { RequestBody } from '../wire.mjs';

export function spaceRoute(useCases: UseCases, { write }: RouteKinds) {
  // a Map: an action named like a member of every object (toString) is unknown
  const actions = new Map<string, (input: RequestBody) => Promise<unknown>>([
    ['create', (input) => useCases.createSpace.execute(input)],
    ['update', (input) => useCases.updateSpace.execute(input)],
    ['rename', ({ id, to }) => useCases.renameSpace.execute({ id, to })],
    ['delete', ({ id }) => useCases.deleteSpace.execute({ id })],
    ['spec', ({ id }) => useCases.createSpaceSpec.execute({ id })],
    ['move', (input) => useCases.moveSpaceEntry.execute(input)],
  ]);

  return async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method === 'GET') return json(response, 200, await useCases.describeSpaces.execute());
    await write(request, response, ['POST'], (input) => {
      const run = actions.get(input.action);
      if (!run) return send(response, 400, `Unknown action: ${input.action}`);
      return done(response, run(input));
    });
  };
}
