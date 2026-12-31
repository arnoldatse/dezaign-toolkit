// The HTTP adapters of the front-end ports: the exact address, method and body of each request, and what they make of the
// answers. Their contracts run against the real server in tests/e2e/front-http.test.mts, those of the styles and the texts in
// tests/e2e/front-http-edit.test.mts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadTokensUseCase } from '../../dist/toolkit/lib/app/design/use-cases.js';
import { HttpClient } from '../../dist/toolkit/lib/details/http/http-client.js';
import { HttpCommentRepository } from '../../dist/toolkit/lib/details/http/http-comments.js';
import { HttpDiagramRepository, HttpShapeRepository } from '../../dist/toolkit/lib/details/http/http-diagrams.js';
import { HttpDesignSource } from '../../dist/toolkit/lib/details/http/http-design-source.js';
import { HttpFolderRepository } from '../../dist/toolkit/lib/details/http/http-folders.js';
import { HttpSpaceRepository } from '../../dist/toolkit/lib/details/http/http-spaces.js';
import { HttpStyleRepository } from '../../dist/toolkit/lib/details/http/http-styles.js';
import { HttpTextRepository } from '../../dist/toolkit/lib/details/http/http-texts.js';
import { HttpWireframeRepository } from '../../dist/toolkit/lib/details/http/http-wireframes.js';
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

test('the styles: the address, the method and the four fields of a declaration', async () => {
  const { fetch, asked } = recordingFetch(() => new Response('<not read>'));
  // an object with more than the fields of the contract, in another order: the body holds those fields only
  const change = { before: '8px', value: '4px', property: 'gap', selector: '.card', file: 'client/web/pages/home/page.css' };
  assert.equal(await new HttpStyleRepository(new HttpClient(fetch)).write(change), undefined);
  assert.deepEqual(asked, [
    { url: '/__styles', init: { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"file":"client/web/pages/home/page.css","selector":".card","property":"gap","value":"4px"}' } },
  ]);
});

test('the texts: the key and the space of a read, encoded, and only what the port holds of the answer', async () => {
  const answer = { key: 'home.count', forms: ['home.count.one'], languages: ['en'], defaultLanguage: 'en', values: { 'home.count.one': { en: 'One' } }, level: 'client', uses: ['client/web/pages/home/index.html'] };
  const { fetch, asked } = recordingFetch(() => new Response(JSON.stringify(answer)));
  const texts = new HttpTextRepository(new HttpClient(fetch));
  assert.deepEqual(await texts.read('home.count', 'client/web'), {
    forms: ['home.count.one'], languages: ['en'], values: { 'home.count.one': { en: 'One' } }, uses: ['client/web/pages/home/index.html'],
  });
  await texts.read('a&b', '');
  assert.deepEqual(asked, [
    { url: '/__texts?key=home.count&space=client%2Fweb', init: undefined },
    { url: '/__texts?key=a%26b&space=', init: undefined },
  ]);
});

test('the texts: the address, the method and the four fields of a write', async () => {
  const { fetch, asked } = recordingFetch(() => new Response('<not read>'));
  const change = { space: 'client/web', before: null, value: 'Buy', key: 'home.title', lang: 'fr' };
  assert.equal(await new HttpTextRepository(new HttpClient(fetch)).write(change), undefined);
  assert.deepEqual(asked, [
    { url: '/__texts', init: { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"lang":"fr","key":"home.title","value":"Buy","space":"client/web"}' } },
  ]);
});

for (const [name, Adapter, url, field] of [
  ['wireframes', HttpWireframeRepository, '/__wireframes', 'wireframe'],
  ['diagrams', HttpDiagramRepository, '/__diagrams', 'diagram'],
] as const) {
  test(`the ${name}: the address, the method and the body of each request`, async () => {
    const { http, asked } = answering('{"id":"a"}');
    const repository = new Adapter(http);
    const drawing = { id: 'a' } as never;
    await repository.listAtStart();
    await repository.list();
    await repository.read('a b/c&d');
    assert.deepEqual(await repository.save(drawing), { id: 'a' });
    assert.equal(await repository.create(drawing), undefined);
    assert.equal(await repository.move('a', 'b'), undefined);
    assert.equal(await repository.remove('a'), undefined);
    assert.deepEqual(lines(asked), [
      `GET ${url}`,
      `GET ${url}`,
      `GET ${url}?id=a%20b%2Fc%26d`,
      `PUT ${url} {"${field}":{"id":"a"}}`,
      `PUT ${url} {"${field}":{"id":"a"}}`,
      `POST ${url} {"from":"a","to":"b"}`,
      `DELETE ${url} {"id":"a"}`,
    ]);
  });
}

test('the shapes: their address', async () => {
  const { http, asked } = answering('[]');
  assert.deepEqual(await new HttpShapeRepository(http).list(), []);
  assert.deepEqual(lines(asked), ['GET /__shapes']);
});
