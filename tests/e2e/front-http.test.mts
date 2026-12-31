// The HTTP adapters of the front-end against the real server: the contract of each port (the same suites as on its fake) on a
// small design. Only what the real server cannot be made to do is staged: a refusal of a read, an answer that is not JSON.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import { HttpClient } from '../../dist/toolkit/lib/details/http/http-client.js';
import { HttpCommentRepository } from '../../dist/toolkit/lib/details/http/http-comments.js';
import { HttpDiagramRepository, HttpShapeRepository } from '../../dist/toolkit/lib/details/http/http-diagrams.js';
import { HttpDesignSource } from '../../dist/toolkit/lib/details/http/http-design-source.js';
import { HttpFolderRepository } from '../../dist/toolkit/lib/details/http/http-folders.js';
import { HttpSpaceRepository } from '../../dist/toolkit/lib/details/http/http-spaces.js';
import { HttpWireframeRepository } from '../../dist/toolkit/lib/details/http/http-wireframes.js';
import { canvasRepositoryContract } from '../app/helpers/canvas-repository-contract.mts';
import { commentRepositoryContract, DRAFT } from '../app/helpers/comment-repository-contract.mts';
import { designSourceContract } from '../app/helpers/design-source-contract.mts';
import { entryFolderRepositoryContract, folderRepositoryContract } from '../app/helpers/folder-repository-contract.mts';
import { refused } from '../app/helpers/request-failures.mts';
import { shapeRepositoryContract } from '../app/helpers/shape-repository-contract.mts';
import { spaceRepositoryContract } from '../app/helpers/space-repository-contract.mts';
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

/** A design with one shared page, and what is given; the server reads it again at each request. */
function design(more: Partial<DesignConfig> = {}, files: Record<string, string | object> = {}): DesignConfig {
  rmSync(dir, { recursive: true, force: true });
  const config: DesignConfig = { name: 'Shop', languages: ['en'], defaultLanguage: 'en', viewports: {}, pages: [{ id: 'home', title: 'Home', status: 'draft' }], components: [], ...more };
  write('design.json', config);
  write('ui/pages/home/index.html', '<main></main>');
  for (const [path, content] of Object.entries(files)) write(path, content);
  return config;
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
// the real answer under the status of an error
const refusing = () => new HttpClient(async (url, init) => {
  const response = await fetchFrom(() => base)(url, init);
  return new Response(await response.text(), { status: 500 });
});

const NO_FILES = { themes: [], styles: [], i18n: [], components: false, spec: false };
const COMMENT = { id: 'C-007', status: 'open', ...DRAFT, createdOn: '2026-12-22', history: [{ on: '2026-12-22', by: 'owner', status: 'open', note: '' }] } as const;

designSourceContract('the server\'s design source', async () => {
  const text = ':root{--a:red}';
  const config = design({ spaces: [{ id: 'client', title: 'Client' }] }, {
    'comments.json': { comments: [COMMENT] },
    'ui/tokens/tokens.css': text,
    'ui/client/tokens/tokens.css': ':root{--c:green}',
  });
  return {
    source: new HttpDesignSource(real()),
    refused: new HttpDesignSource(refusing()),
    unreachable: new HttpDesignSource(unreachable()),
    unreadable: new HttpDesignSource(unreadable()),
    config,
    comments: [{ ...COMMENT, history: [...COMMENT.history] }],
    spaces: [{ id: '', files: { tokens: true, ...NO_FILES } }, { id: 'client', files: { tokens: true, ...NO_FILES } }],
    sheet: { space: '', text, rewrite: (next: string) => writeFile(join(dir, 'ui/tokens/tokens.css'), next) },
  };
});

folderRepositoryContract('the server\'s folders', async () => {
  design({}, { 'ui/wireframes/sheet.json': { id: 'sheet', title: 'Sheet', width: 375, height: 812, elements: [] } });
  const worlds = each(HttpFolderRepository);
  return { ...worlds, refused: new HttpFolderRepository(refusing()), area: 'wireframes', item: 'sheet', kept: () => worlds.repository.list('wireframes', '') };
});

for (const [area, item] of [['pages', 'home'], ['components', 'button']] as const) {
  entryFolderRepositoryContract(`the server's folders of the ${area}`, async () => {
    design({ components: [{ id: 'button', status: 'draft' }] });
    return { repository: new HttpFolderRepository(real()), area, item };
  });
}

spaceRepositoryContract('the server\'s spaces', async () => {
  design();
  const spaces = async () => {
    const config: { spaces?: { id: string; title: string }[] } = JSON.parse(readFileSync(join(dir, 'design.json'), 'utf8'));
    return (config.spaces ?? []).map(({ id, title }) => ({ id, title, spec: existsSync(join(dir, 'ui', id, 'spec/index.html')) }));
  };
  return { ...each(HttpSpaceRepository), page: 'home', spaces };
});

commentRepositoryContract('the server\'s comments', async () => {
  design();
  const worlds = each(HttpCommentRepository);
  return { ...worlds, refused: new HttpCommentRepository(refusing()), kept: async () => (await worlds.repository.list()).length };
});

test('the server refuses a write with its text, which the error carries', async () => {
  design();
  await assert.rejects(new HttpSpaceRepository(real()).remove('absent'), (error: Error) => refused(error) && error.message === 'No space absent');
});

canvasRepositoryContract('the server\'s wireframes', async () => {
  const kept = { id: 'sheet', title: 'Sheet', page: null, width: 375, height: 812, note: '', elements: [], updated: '2026-12-22' };
  design({}, { 'ui/wireframes/sheet.json': kept });
  const worlds = each(HttpWireframeRepository);
  return { ...worlds, refusing: new HttpWireframeRepository(refusing()), kept, made: { id: 'made', title: 'Made', page: null, width: 375, height: 812, note: '', elements: [] as [] } };
});

canvasRepositoryContract('the server\'s diagrams', async () => {
  const kept = { id: 'overview', title: 'Overview', width: 1280, height: 800, note: '', nodes: [], links: [], updated: '2026-12-22' };
  design({}, { 'architecture/diagrams/overview.json': kept });
  const worlds = each(HttpDiagramRepository);
  return { ...worlds, refusing: new HttpDiagramRepository(refusing()), kept, made: { id: 'made', title: 'Made', width: 1280, height: 800, note: '', nodes: [] as [], links: [] as [] } };
});

const TOOLKIT_SHAPES = ['browser', 'circle', 'cloud', 'database', 'diamond', 'document', 'mobile', 'note', 'queue', 'rect', 'rounded', 'server', 'text', 'user', 'zone'];

shapeRepositoryContract('the server\'s shapes', async () => {
  design();
  return {
    repository: new HttpShapeRepository(real()),
    listed: TOOLKIT_SHAPES,
    refusing: new HttpShapeRepository(refusing()),
    unreachable: new HttpShapeRepository(unreachable()),
    unreadable: new HttpShapeRepository(unreadable()),
  };
});

test('the server\'s shapes of the toolkit are said of it', async () => {
  design();
  const shapes = await new HttpShapeRepository(real()).list();
  assert.deepEqual([...new Set(shapes.map((shape) => shape.source))], ['toolkit']);
});
