// /__documents and /__folders.
import { LAYOUT } from '../../../core/layout.mjs';
import { done, send, urlOf } from '../wire.mjs';

const WRITES = ['PUT', 'POST', 'DELETE'];

export function documentRoutes(useCases, { read, write }) {
  // a Map: an action named like a member of every object (toString) is unknown
  const folderActions = new Map([
    ['create', ({ area, path, space }) => useCases.createFolder.execute({ area, path, space })],
    ['rename', ({ area, path, to, space }) => useCases.renameFolder.execute({ area, path, to, space })],
    ['delete', ({ area, path, space }) => useCases.deleteFolder.execute({ area, path, space })],
    ['move', ({ area, id, to, space }) => useCases.moveItem.execute({ area, id, to, space })],
  ]);

  function documents(request, response) {
    if (request.method === 'GET') {
      const query = urlOf(request).searchParams;
      const path = query.get('path');
      return read(response, () => (path ? useCases.readDocument.execute({ path }) : useCases.listDocuments.execute({ root: query.get('root') ?? LAYOUT.documents })));
    }
    return write(request, response, WRITES, (input) => {
      if (request.method === 'PUT') return done(response, useCases.writeDocument.execute({ path: input.path, text: input.text, create: Boolean(input.create) }));
      if (request.method === 'POST') return done(response, useCases.moveDocument.execute({ from: input.from, to: input.to }));
      return done(response, useCases.deleteDocument.execute({ path: input.path }));
    });
  }

  function folders(request, response) {
    if (request.method === 'GET') {
      const query = urlOf(request).searchParams;
      return read(response, () => useCases.listFolders.execute({ area: query.get('area'), space: query.get('space') ?? '' }));
    }
    return write(request, response, ['POST'], (input) => {
      const run = folderActions.get(input.action);
      if (!run) return send(response, 400, `Unknown action: ${input.action}`);
      return done(response, run({ space: '', ...input }));
    });
  }

  return { '/__documents': documents, '/__folders': folders };
}
