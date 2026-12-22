// Where the design is (details/config/design.mjs), on throw-away folders.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { discoverDesign } from '../../dist/toolkit/tools/details/config/design.mjs';

let base;
before(() => {
  base = mkdtempSync(join(tmpdir(), 'dezaign-config-'));
  for (const path of ['pkg/toolkit', 'pkg/content', 'app/design', 'app/src/deep', 'clone/toolkit', 'clone/content', 'clone/x', 'bare/x']) mkdirSync(join(base, path), { recursive: true });
  for (const path of ['app/design/design.json', 'clone/content/design.json', 'bare/design.json']) writeFileSync(join(base, path), '{}');
});
after(() => rmSync(base, { recursive: true, force: true }));

const discover = (current, environment = {}) => discoverDesign({ toolkit: join(base, 'pkg', 'toolkit'), environment, current: join(base, current) });
const shape = (design) => ({ content: design.content, root: design.root, packaged: design.packaged, designDir: design.designDir });

describe('discoverDesign', () => {
  test('a design/ folder, searched from the current folder up', () => {
    assert.deepEqual(shape(discover('app/src/deep')), { content: join(base, 'app', 'design'), root: join(base, 'app'), packaged: true, designDir: 'design' });
  });

  test('a cloned toolkit: content/ next to toolkit/', () => {
    assert.deepEqual(shape(discover('clone/x')), { content: join(base, 'clone', 'content'), root: join(base, 'clone'), packaged: true, designDir: 'content' });
  });

  test('a folder that is itself the design', () => {
    assert.deepEqual(shape(discover('bare/x')), { content: join(base, 'bare'), root: base, packaged: true, designDir: 'bare' });
  });

  test('else the content/ folder next to the toolkit: the cloned layout', () => {
    const design = discoverDesign({ toolkit: join(base, 'pkg', 'toolkit'), environment: {}, current: resolve(base, '/') });
    assert.deepEqual(shape(design), { content: join(base, 'pkg', 'content'), root: join(base, 'pkg'), packaged: false, designDir: 'content' });
  });

  test('a relative DEZAIGN_CONTENT is read from the folder of the process; an empty one is searched as if absent', () => {
    assert.equal(discover('app', { DEZAIGN_CONTENT: 'some/design' }).content, resolve('some/design'));
    assert.equal(discover('app/src/deep', { DEZAIGN_CONTENT: '' }).content, join(base, 'app', 'design'));
  });

  test('DEZAIGN_CONTENT wins, and the parts of the design are under it', () => {
    const design = discover('app', { DEZAIGN_CONTENT: join(base, 'bare') });
    const content = join(base, 'bare');
    assert.deepEqual(
      [design.package, design.content, design.ui, design.architecture, design.documents],
      [join(base, 'pkg'), content, join(content, 'ui'), join(content, 'architecture'), join(content, 'documents')],
    );
  });
});
