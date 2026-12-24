// /__wireframes and /__diagrams, one shape for both, and /__shapes.
import { done, json, urlOf } from '../wire.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UseCases } from '../../composition.mjs';
import type { Route, RouteKinds } from '../route.mjs';
import type { RequestBody } from '../wire.mjs';

/** The use cases of one kind of canvas, and the field of a body that holds the item to save. */
interface CanvasRoute<Key extends 'wireframe' | 'diagram'> {
  list: { execute: () => Promise<unknown> };
  readOne: { execute: (input: { id: string }) => Promise<unknown> };
  save: { execute: (input: RequestBody[Key]) => Promise<unknown> };
  move: { execute: (input: { from: string; to: string }) => Promise<unknown> };
  remove: { execute: (input: { id: string }) => Promise<unknown> };
  key: Key;
}

const WRITES = ['PUT', 'POST', 'DELETE'];

/** GET gives the list or one by id; POST moves, PUT saves the item sent under `key`, DELETE removes. */
function canvasRoute<Key extends 'wireframe' | 'diagram'>({ list, readOne, save, move, remove, key }: CanvasRoute<Key>, { read, write }: RouteKinds): Route {
  return (request, response) => {
    if (request.method === 'GET') {
      const id = urlOf(request).searchParams.get('id');
      return read(response, () => (id ? readOne.execute({ id }) : list.execute()));
    }
    return write(request, response, WRITES, (input) => {
      if (request.method === 'POST') return done(response, move.execute({ from: input.from, to: input.to }));
      if (request.method === 'PUT') return done(response, save.execute(input[key]));
      return done(response, remove.execute({ id: input.id }));
    });
  };
}

export function canvasRoutes(useCases: UseCases, kinds: RouteKinds) {
  return {
    '/__wireframes': canvasRoute({ list: useCases.listWireframes, readOne: useCases.readWireframe, save: useCases.saveWireframe, move: useCases.moveWireframe, remove: useCases.deleteWireframe, key: 'wireframe' }, kinds),
    '/__diagrams': canvasRoute({ list: useCases.listDiagrams, readOne: useCases.readDiagram, save: useCases.saveDiagram, move: useCases.moveDiagram, remove: useCases.deleteDiagram, key: 'diagram' }, kinds),
    // any method, no guard, and a failure is 500
    '/__shapes': async (_request: IncomingMessage, response: ServerResponse) => json(response, 200, [...(await useCases.listShapes.execute()).shapes.values()]),
  };
}
