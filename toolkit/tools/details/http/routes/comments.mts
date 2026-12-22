// /__comments and every path under it: GET lists (outside the route kinds: a failure is 500), a write adds, edits or removes.
import { NOT_ALLOWED, done, json, send, urlOf } from '../wire.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UseCases } from '../../composition.mjs';
import type { RouteKinds } from '../route.mjs';

export function commentRoute(useCases: UseCases, { write }: RouteKinds) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method === 'GET') return json(response, 200, await useCases.listComments.execute());
    await write(request, response, null, async (input) => {
      const id = urlOf(request).pathname.split('/')[2];
      if (request.method === 'POST') return done(response, useCases.addComment.execute(input), 201);
      if (request.method === 'PATCH' && id && typeof input.body === 'string') return done(response, useCases.editComment.execute({ id, body: input.body }));
      if (request.method === 'PATCH' && id) return done(response, useCases.setCommentStatus.execute({ id, status: input.status, note: input.note }));
      if (request.method === 'DELETE' && id) return done(response, useCases.deleteComment.execute({ id }));
      return send(response, 405, NOT_ALLOWED);
    });
  };
}
