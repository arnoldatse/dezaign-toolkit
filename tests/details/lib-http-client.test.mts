// The HTTP client of the toolkit's screens: what each method asks, and what it does of a refusal, of a server out of reach and
// of an answer that cannot be read.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { RefusedError, UnreachableError } from '../../dist/toolkit/lib/app/shared/errors.js';
import { HttpClient } from '../../dist/toolkit/lib/details/http/http-client.js';
import { recordingFetch } from './helpers/recording-fetch.mts';

const BODY = { b: 1, a: 'é' };
const posted = (method: string) => ({ method, headers: { 'content-type': 'application/json' }, body: '{"b":1,"a":"é"}' });

type Method = [name: string, call: (client: HttpClient) => Promise<unknown>, init: RequestInit | undefined, accepted: unknown, refused: unknown, unreachable: unknown, unreadable: unknown];

const REFUSED = { rejects: RefusedError, message: 'No such thing.' };
const UNREACHABLE = { rejects: UnreachableError, message: 'fetch failed' };
// the message of the parser is Node's
const UNREADABLE = { rejects: SyntaxError };
const gives = (value: unknown) => ({ value });

const METHODS: Method[] = [
  ['readOr', (client) => client.readOr('/x', 'none'), undefined, gives({ n: 1 }), gives('none'), gives('none'), UNREADABLE],
  ['readUnlessRefused', (client) => client.readUnlessRefused('/x', 'none'), undefined, gives({ n: 1 }), gives('none'), UNREACHABLE, UNREADABLE],
  ['readUnchecked', (client) => client.readUnchecked('/x'), undefined, gives({ n: 1 }), gives({ m: 2 }), UNREACHABLE, UNREADABLE],
  ['readTextOr', (client) => client.readTextOr('/x', 'none'), { cache: 'no-store' }, gives('{"n":1}'), gives('none'), gives('none'), gives('<html>')],
  ['read', (client) => client.read('/x'), undefined, gives({ n: 1 }), REFUSED, UNREACHABLE, UNREADABLE],
  ['write', (client) => client.write('PUT', '/x', BODY), posted('PUT'), gives({ n: 1 }), REFUSED, UNREACHABLE, UNREADABLE],
  ['send', (client) => client.send('PATCH', '/x', BODY), posted('PATCH'), gives(undefined), REFUSED, UNREACHABLE, gives(undefined)],
  ['sendUnchecked', (client) => client.sendUnchecked('DELETE', '/x', BODY), posted('DELETE'), gives(undefined), gives(undefined), UNREACHABLE, gives(undefined)],
];

// the answer a refusal gives to the methods that read the body whatever the status
const REFUSAL: Record<string, string> = { readUnchecked: '{"m":2}' };

async function check(outcome: unknown, result: Promise<unknown>) {
  const { value, rejects, message } = outcome as { value?: unknown; rejects?: new () => Error; message?: string };
  if (!rejects) return assert.deepEqual(await result, value);
  await assert.rejects(result, (error: Error) => {
    assert.equal(error.constructor, rejects);
    if (message !== undefined) assert.equal(error.message, message);
    return true;
  });
}

for (const [name, call, init, accepted, refused, unreachable, unreadable] of METHODS) {
  describe(name, () => {
    const run = async (answer: () => Response, outcome: unknown) => {
      const { fetch, asked } = recordingFetch(answer);
      await check(outcome, call(new HttpClient(fetch)));
      assert.deepEqual(asked, [{ url: '/x', init }]);
    };
    test('asks its request and gives the answer', () => run(() => new Response('{"n":1}'), accepted));
    test('refused', () => run(() => new Response(REFUSAL[name] ?? 'No such thing.', { status: 400 }), refused));
    test('unreachable', () => run(() => {
      throw new TypeError('fetch failed');
    }, unreachable));
    test('unreadable', () => run(() => new Response('<html>'), unreadable));
  });
}

test('a server out of reach keeps the original failure as the cause', async () => {
  const failure = new TypeError('fetch failed');
  const client = new HttpClient(() => Promise.reject(failure));
  await assert.rejects(client.read('/x'), (error: Error) => error.cause === failure);
});

test('fetch is never called as a method, which the native one refuses', async () => {
  const seen: unknown[] = [];
  const client = new HttpClient(function (this: unknown) {
    seen.push(this);
    return Promise.resolve(new Response('[]'));
  });
  await client.readOr('/x', []);
  await client.write('POST', '/x', {});
  assert.deepEqual(seen, [undefined, undefined]);
});
