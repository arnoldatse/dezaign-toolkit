// The HTTP adapters of the front-end ports: the exact address, method and body of each request, and what they make of the
// answers. Their contracts run against the real server in tests/e2e/front-http.test.mts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadTokensUseCase } from '../../dist/toolkit/lib/app/design/use-cases.js';
import { HttpClient } from '../../dist/toolkit/lib/details/http/http-client.js';
import { HttpCommentRepository } from '../../dist/toolkit/lib/details/http/http-comments.js';
import { HttpDesignSource } from '../../dist/toolkit/lib/details/http/http-design-source.js';
import { HttpFolderRepository } from '../../dist/toolkit/lib/details/http/http-folders.js';
import { HttpSpaceRepository } from '../../dist/toolkit/lib/details/http/http-spaces.js';
import { recordingFetch, type Asked } from './helpers/recording-fetch.mts';

function answering(body: string) {
  const { fetch, asked } = recordingFetch(() => new Response(body));
  return { http: new HttpClient(fetch), asked };
}

// each request on one line: the method, the address and the body
const lines = (asked: Asked[]) => asked.map(({ url, init }) => [init?.method ?? 'GET', url, init?.body].filter(Boolean).join(' '));

test('the design: its four reads', async () => {
  const { http, asked } = answering('[{"id":"client","title":"Client","files":{"tokens":true}}]');
  const source = new HttpDesignSource(http);
  assert.deepEqual(await source.readSpaces(), [{ id: 'client', files: { tokens: true } }]);
  await source.readConfig();
  await source.readComments();
  await source.readTokenSheet('');
  await source.readTokenSheet('client/web');
  assert.deepEqual(lines(asked), ['GET /__spaces', 'GET /design.json', 'GET /__comments', 'GET /tokens/tokens.css', 'GET /client/web/tokens/tokens.css']);
});

test('the tokens of a space: each sheet asked without the cache, the spaces between the shared one and the others', async () => {
  const described = '[{"id":"client","files":{"tokens":true}},{"id":"client/web","files":{"tokens":true}}]';
  const { fetch, asked } = recordingFetch((url) => new Response(url === '/__spaces' ? described : '{}'));
  const source = new HttpDesignSource(new HttpClient(fetch));
  await new ReadTokensUseCase(source).execute('client/web');
  const sheet = (url: string) => ({ url, init: { cache: 'no-store' } });
  const plain = (url: string) => ({ url, init: undefined });
  assert.deepEqual(asked, [sheet('/tokens/tokens.css'), plain('/__spaces'), sheet('/client/tokens/tokens.css'), sheet('/client/web/tokens/tokens.css')]);
});

test('the folders: the address of the list and the body of each write', async () => {
  const { http, asked } = answering('{"folder":"made","id":"moved"}');
  const folders = new HttpFolderRepository(http);
  await folders.list('pages', 'client/web & co');
  assert.equal(await folders.create('pages', 'client', 'a'), 'made');
  assert.equal(await folders.rename('pages', '', 'a', 'b'), undefined);
  assert.equal(await folders.remove('pages', '', 'a'), undefined);
  assert.equal(await folders.moveItem('pages', '', 'home', 'a'), 'moved');
  assert.deepEqual(lines(asked), [
    'GET /__folders?area=pages&space=client%2Fweb%20%26%20co',
    'POST /__folders {"area":"pages","action":"create","path":"a","space":"client"}',
    'POST /__folders {"area":"pages","action":"rename","path":"a","to":"b","space":""}',
    'POST /__folders {"area":"pages","action":"delete","path":"a","space":""}',
    'POST /__folders {"area":"pages","action":"move","id":"home","to":"a","space":""}',
  ]);
});

test('the spaces: the body of each action, and only the texts of a move', async () => {
  const { http, asked } = answering('{"id":"home","space":"client","texts":2,"kept":["home.title"]}');
  const spaces = new HttpSpaceRepository(http);
  await spaces.create('client', 'Client');
  await spaces.setTitle('client', 'Customers');
  await spaces.rename('client', 'customer');
  await spaces.remove('client');
  await spaces.createSpec('client');
  assert.deepEqual(await spaces.moveEntry({ kind: 'pages', id: 'home', from: '', to: 'client' }), { texts: 2, kept: ['home.title'] });
  assert.deepEqual(lines(asked), [
    'POST /__spaces {"action":"create","id":"client","title":"Client"}',
    'POST /__spaces {"action":"update","id":"client","title":"Customers"}',
    'POST /__spaces {"action":"rename","id":"client","to":"customer"}',
    'POST /__spaces {"action":"delete","id":"client"}',
    'POST /__spaces {"action":"spec","id":"client"}',
    'POST /__spaces {"action":"move","kind":"pages","id":"home","from":"","to":"client"}',
  ]);
});

test('the comments: the address, the method and the body of each request', async () => {
  const { http, asked } = answering('{"id":"C-001"}');
  const comments = new HttpCommentRepository(http);
  const anchor = { selector: '#a', marker: '', component: '', i18n: '', text: 'Buy', tag: 'button' };
  // the fields in another order, and one more: the body is made of the five of a draft, in the order of the screens
  const draft = { body: 'Bigger', anchor, lang: 'en', state: 'default', page: '/pages/home/', id: 'no' };
  assert.deepEqual(await comments.add(draft), { id: 'C-001' });
  await comments.editText('C-001', 'Smaller');
  await comments.setStatus('C-001', 'done', 'ok');
  assert.equal(await comments.remove('C-001'), undefined);
  assert.deepEqual(lines(asked), [
    'POST /__comments {"page":"/pages/home/","state":"default","lang":"en","anchor":{"selector":"#a","marker":"","component":"","i18n":"","text":"Buy","tag":"button"},"body":"Bigger"}',
    'PATCH /__comments/C-001 {"body":"Smaller"}',
    'PATCH /__comments/C-001 {"status":"done","note":"ok"}',
    'DELETE /__comments/C-001 {}',
  ]);
});
