// /__spaces: GET describes them (outside the route kinds: a failure is 500), POST does the action asked.
import { done, json, send } from '../wire.mjs';

export function spaceRoute(useCases, { write }) {
  // a Map: an action named like a member of every object (toString) is unknown
  const actions = new Map([
    ['create', (input) => useCases.createSpace.execute(input)],
    ['update', (input) => useCases.updateSpace.execute(input)],
    ['rename', ({ id, to }) => useCases.renameSpace.execute({ id, to })],
    ['delete', ({ id }) => useCases.deleteSpace.execute({ id })],
    ['spec', ({ id }) => useCases.createSpaceSpec.execute({ id })],
    ['move', (input) => useCases.moveSpaceEntry.execute(input)],
  ]);

  return async (request, response) => {
    if (request.method === 'GET') return json(response, 200, await useCases.describeSpaces.execute());
    await write(request, response, ['POST'], (input) => {
      const run = actions.get(input.action);
      if (!run) return send(response, 400, `Unknown action: ${input.action}`);
      return done(response, run(input));
    });
  };
}
