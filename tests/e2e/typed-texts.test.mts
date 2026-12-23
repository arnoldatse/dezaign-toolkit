// A design with typed texts (ui/i18n/keys.ts and <lang>.ts), end to end: read by the pages and by the Edit mode, edited
// through the HTTP API, checked and migrated, through a real server process and the command line, on a copy of the fixture.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES, listFiles, makeDesignCopy, runCli, startToolkit, type HttpAnswer, type Toolkit } from './helpers/design-fixture.mts';

const answer = ({ status, type, cache, data }: HttpAnswer) => ({ status, type, cache, data });
const found = (data: unknown) => ({ status: 200, type: 'application/json; charset=utf-8', cache: 'no-store', data });

describe('a design with typed texts', () => {
  let copy: ReturnType<typeof makeDesignCopy>;
  let toolkit: Toolkit;
  before(async () => {
    copy = makeDesignCopy(join(FIXTURES, 'typed'));
    toolkit = await startToolkit(copy.dir);
  });
  after(async () => {
    try {
      await toolkit?.stop();
    } finally {
      copy.cleanup();
    }
  });

  const files = () => listFiles(copy.dir).map((path): [string, string] => [path, readFileSync(join(copy.dir, path), 'utf8')]);
  const texts = () => toolkit.send('GET', '/i18n/fr.json');

  test('the page gets its dictionary at the address of a JSON file', async () => {
    assert.deepEqual(answer(await texts()), found({ 'home.title': 'Accueil', 'home.hello': 'Bonjour {name}' }));
  });

  test('the Edit mode reads a text', async () => {
    assert.deepEqual(answer(await toolkit.send('GET', '/__texts?key=home.hello')), found({
      key: 'home.hello',
      forms: ['home.hello'],
      languages: ['en', 'fr'],
      defaultLanguage: 'en',
      values: { 'home.hello': { en: "Hello {name}, it's you", fr: 'Bonjour {name}' } },
      level: '',
      uses: ['pages/home/index.html'],
    }));
  });

  test('an edit replaces the one literal, and the page gets the new text', async () => {
    const before = files();
    const written = await toolkit.send('PATCH', '/__texts', { body: { lang: 'fr', key: 'home.title', value: "L'accueil" } });
    assert.deepEqual(answer(written), found({ lang: 'fr', key: 'home.title', value: "L'accueil", before: 'Accueil', level: '' }));
    const edited = ([path, text]: [string, string]) => [path, path === 'ui/i18n/fr.ts' ? text.replace("'Accueil'", "'L\\'accueil'") : text];
    assert.deepEqual(files(), before.map(edited));
    assert.deepEqual(answer(await texts()), found({ 'home.title': "L'accueil", 'home.hello': 'Bonjour {name}' }));
  });

  test('check accepts it, and migrate has nothing to do', () => {
    const before = files();
    assert.deepEqual(runCli(['check'], { content: copy.dir }), {
      status: 0,
      stdout: [
        'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design',
        'warning: pages/home/page.md: sections missing (How the design builds it, Implementing it)',
        '',
        'Design check: OK',
        '',
      ].join('\n'),
      stderr: '',
    });
    assert.deepEqual(runCli(['migrate'], { content: copy.dir }), { status: 0, stdout: 'Nothing to move: the design is already in the current layout.\n', stderr: '' });
    assert.deepEqual(files(), before);
  });
});
