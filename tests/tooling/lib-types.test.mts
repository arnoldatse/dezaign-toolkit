// The types of toolkit/lib/core against a real design.json, as a TypeScript user of the package compiles them: the example
// design is a DesignConfig, and a few wrong uses do not compile (each one under @ts-expect-error, which fails when it compiles).
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTsc } from '../../scripts/dev/lib/tsc.mts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const source = (design: string) => `import type { DesignConfig, DesignEntry } from './core/design-config.js';
import type { DiagramNode } from './core/diagram.js';
import { entryOfPath } from './core/spaces.js';
import type { WireframeElement } from './core/wireframe.js';

export const design: DesignConfig = ${design};

// @ts-expect-error: a status that does not exist
export const entry: DesignEntry = { id: 'x', status: 'done' };
// @ts-expect-error: entryOfPath may find nothing
export const found: DesignEntry = entryOfPath(design, '/').entry;
// @ts-expect-error: a color that does not exist
export const color: DiagramNode['color'] = 'pink';
// @ts-expect-error: an element type that does not exist
export const type: WireframeElement['type'] = 'zzz';
`;

test('the example design.json is a DesignConfig, and wrong uses of the types do not compile', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dezaign-types-'));
  try {
    cpSync(join(ROOT, 'dist', 'toolkit', 'lib', 'core'), join(folder, 'core'), { recursive: true });
    copyFileSync(join(ROOT, 'tsconfig.base.json'), join(folder, 'tsconfig.base.json'));
    writeFileSync(join(folder, 'package.json'), '{"type":"module"}\n');
    writeFileSync(join(folder, 'use.ts'), source(readFileSync(join(ROOT, 'content', 'design.json'), 'utf8')));
    writeFileSync(join(folder, 'tsconfig.json'), JSON.stringify({ extends: './tsconfig.base.json', compilerOptions: { noEmit: true, types: [], lib: ['es2026'], skipLibCheck: false }, files: ['use.ts'] }));
    assert.doesNotThrow(() => runTsc(['-p', 'tsconfig.json'], folder, 'lib-types'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
