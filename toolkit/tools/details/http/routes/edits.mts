// The edits of the design made from its pages: /__styles, /__texts and /__themes.
import { NOT_ALLOWED, done, send, urlOf } from '../wire.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UseCases } from '../../composition.mjs';
import type { RouteKinds } from '../route.mjs';

export function editRoutes(useCases: UseCases, { read, write }: RouteKinds) {
  const styles = (request: IncomingMessage, response: ServerResponse) => write(request, response, ['PATCH'], (input) => done(response, useCases.setStyle.execute(input)));

  function texts(request: IncomingMessage, response: ServerResponse) {
    if (request.method === 'GET') {
      const query = urlOf(request).searchParams;
      // `as`: not checked, null when the parameter is missing: the rules of the texts (checkKey) refuse it
      return read(response, () => useCases.readText.execute({ key: query.get('key') as string, space: query.get('space') ?? '' }));
    }
    return write(request, response, ['PATCH'], (input) => done(response, useCases.setText.execute(input)));
  }

  const themes = (request: IncomingMessage, response: ServerResponse) => write(request, response, null, (input) => {
    if (request.method === 'PATCH') return done(response, useCases.setToken.execute(input));
    if (request.method === 'POST') return done(response, useCases.createTheme.execute(input), 201);
    if (request.method === 'PUT') return done(response, useCases.setApplicationTheme.execute(input));
    return send(response, 405, NOT_ALLOWED);
  });

  return { '/__styles': styles, '/__texts': texts, '/__themes': themes };
}
