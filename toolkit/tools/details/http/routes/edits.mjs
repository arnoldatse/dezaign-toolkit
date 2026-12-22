// The edits of the design made from its pages: /__styles, /__texts and /__themes.
import { NOT_ALLOWED, done, send, urlOf } from '../wire.mjs';

export function editRoutes(useCases, { read, write }) {
  const styles = (request, response) => write(request, response, ['PATCH'], (input) => done(response, useCases.setStyle.execute(input)));

  function texts(request, response) {
    if (request.method === 'GET') {
      const query = urlOf(request).searchParams;
      return read(response, () => useCases.readText.execute({ key: query.get('key'), space: query.get('space') ?? '' }));
    }
    return write(request, response, ['PATCH'], (input) => done(response, useCases.setText.execute(input)));
  }

  const themes = (request, response) => write(request, response, null, (input) => {
    if (request.method === 'PATCH') return done(response, useCases.setToken.execute(input));
    if (request.method === 'POST') return done(response, useCases.createTheme.execute(input), 201);
    if (request.method === 'PUT') return done(response, useCases.setApplicationTheme.execute(input));
    return send(response, 405, NOT_ALLOWED);
  });

  return { '/__styles': styles, '/__texts': texts, '/__themes': themes };
}
