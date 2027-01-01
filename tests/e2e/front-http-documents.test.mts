// The HTTP adapters of the documents, the canvases they show and the themes against the real server: the contract of each
// port (the same suites as on its fake) on a small design. Only what the real server cannot be made to do is staged: a
// refusal of a read, an answer that is not JSON.
import { after, before } from 'node:test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HttpCanvasCatalog } from '../../dist/toolkit/lib/details/http/http-canvas-catalog.js';
import { HttpClient } from '../../dist/toolkit/lib/details/http/http-client.js';
import { HttpDocumentRepository } from '../../dist/toolkit/lib/details/http/http-documents.js';
import { HttpThemeRepository } from '../../dist/toolkit/lib/details/http/http-themes.js';
import { canvasCatalogContract } from '../app/helpers/canvas-catalog-contract.mts';
import { documentRepositoryContract } from '../app/helpers/document-repository-contract.mts';
import { themeRepositoryContract } from '../app/helpers/theme-repository-contract.mts';
import { freePort, makeTempFolder, startToolkit, type Toolkit } from './helpers/design-fixture.mts';
import { clientsOf, fetchFrom } from './helpers/front-http.mts';

const temp = makeTempFolder();
const dir = join(temp.dir, 'content');
let toolkit: Toolkit;
let base: string;
let nowhere: string;

function write(path: string, content: string | object) {
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
}

/** A design with a space and one token, and what is given; the server reads it again at each request. */
function design(files: Record<string, string | object> = {}) {
  rmSync(dir, { recursive: true, force: true });
  write('design.json', { name: 'Shop', languages: ['en'], defaultLanguage: 'en', viewports: {}, spaces: [{ id: 'client', title: 'Client' }], pages: [{ id: 'home', title: 'Home', status: 'draft' }], components: [] });
  write('ui/pages/home/index.html', '<main></main>');
  write('ui/tokens/tokens.css', ':root {\n  --radius: 8px;\n}\n');
  for (const [path, content] of Object.entries(files)) write(path, content);
}

before(async () => {
  design();
  toolkit = await startToolkit(dir);
  base = `http://127.0.0.1:${toolkit.port}`;
  nowhere = `http://127.0.0.1:${await freePort()}`;
});
after(async () => {
  try {
    await toolkit?.stop();
  } finally {
    temp.cleanup();
  }
});

const { real, unreachable, unreadable, each } = clientsOf(() => base, () => nowhere);
// the real answer under the status of an error, for the addresses that hold `part`
const refusingOnly = (part: string) => new HttpClient(async (url, init) => {
  const response = await fetchFrom(() => base)(url, init);
  return url.includes(part) ? new Response(await response.text(), { status: 500 }) : response;
});
const refusing = () => refusingOnly('');

documentRepositoryContract('the server\'s documents', async () => {
  design();
  const worlds = each(HttpDocumentRepository);
  return { ...worlds, refused: new HttpDocumentRepository(refusing()) };
});

canvasCatalogContract('the server\'s canvases', async () => {
  design({
    'architecture/diagrams/overview.json': { id: 'overview', title: 'Overview', width: 1280, height: 800, note: '', nodes: [], links: [], updated: '2026-12-22' },
    'ui/wireframes/sheet.json': { id: 'sheet', title: 'Sheet', page: null, width: 375, height: 812, note: '', elements: [], updated: '2026-12-22' },
  });
  return {
    catalog: new HttpCanvasCatalog(real()),
    choices: [{ kind: 'diagram', id: 'overview', name: 'Overview' }, { kind: 'wireframe', id: 'sheet', name: 'Sheet' }],
    refused: new HttpCanvasCatalog(refusing()),
    partlyRefused: new HttpCanvasCatalog(refusingOnly('/__wireframes')),
    unreachable: new HttpCanvasCatalog(unreachable()),
    unreadable: new HttpCanvasCatalog(unreadable()),
  };
});

themeRepositoryContract('the server\'s themes', async () => {
  design();
  const worlds = each(HttpThemeRepository);
  return { ...worlds, refused: new HttpThemeRepository(refusing()), token: '--radius', space: 'client' };
});
