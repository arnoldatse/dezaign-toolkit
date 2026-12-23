// The suite of the ScriptCompiler port, run on the fake and, from unit 2.details, on the real adapter (CR-16): only what the
// port promises.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const VALID = { path: 'ui/a.ts', text: 'export const a: number = 1;\n' };
const BROKEN = { path: 'ui/b.ts', text: 'export const a = 1;\nexport const b = ;\n' };

// neither the imports nor the types of a source are looked at
const UNCHECKED = { path: 'ui/c.ts', text: "import { x } from './missing.js';\nexport const a: number = 'text';\nexport const b = x;\n" };

/** @typedef {() => import('../../../dist/toolkit/tools/app/scripts/ports.mjs').ScriptCompiler} Make */
/** @param {string} name @param {Make} make @param {Make} makeSilent a compiler that never answers, its time short */
export function compilerContract(name, make, makeSilent) {
  const compiling = async (use) => {
    const compiler = make();
    try {
      await use(compiler);
    } finally {
      await compiler.close();
    }
  };

  test(`${name}: a valid source gives its code`, () => compiling(async (compiler) => {
    const result = await compiler.compile(VALID);
    assert.deepEqual(Object.keys(result), ['code']);
    assert.match(result.code, /export const a\b/);
  }));

  test(`${name}: a syntax error gives problems with the path given and the line from 1, no rejection`, () => compiling(async (compiler) => {
    const result = await compiler.compile(BROKEN);
    assert.deepEqual(Object.keys(result), ['problems']);
    assert.deepEqual(result.problems.map(({ path, line }) => [path, line]), [['ui/b.ts', 2]]);
    assert.match(result.problems[0].message, /\S/);
  }));

  test(`${name}: the imports and the types of a source are not checked`, () => compiling(async (compiler) => {
    const result = await compiler.compile(UNCHECKED);
    assert.deepEqual(Object.keys(result), ['code']);
    assert.match(result.code, /\.\/missing\.js/);
  }));

  test(`${name}: overlapping calls each get the answer of their own source`, () => compiling(async (compiler) => {
    const results = await Promise.all([VALID, BROKEN, UNCHECKED].map((source) => compiler.compile(source)));
    assert.deepEqual(results.map((result) => Object.keys(result)), [['code'], ['problems'], ['code']]);
    assert.match(results[0].code, /export const a\b/);
    assert.match(results[2].code, /\.\/missing\.js/);
  }));

  test(`${name}: a compiler that does not answer rejects with compiler-silent`, async () => {
    const compiler = makeSilent();
    await assert.rejects(compiler.compile(VALID), { code: 'compiler-silent' });
    await compiler.close();
  });

  test(`${name}: a call in flight when the compiler is closed rejects with compiler-silent`, async () => {
    const compiler = make();
    const refused = assert.rejects(compiler.compile(VALID), { code: 'compiler-silent' });
    await compiler.close();
    await refused;
  });

  test(`${name}: close works when never started and twice, and a later compile rejects with compiler-silent`, async () => {
    const unstarted = make();
    await unstarted.close();
    await unstarted.close();
    await assert.rejects(unstarted.compile(VALID), { code: 'compiler-silent' });
    const used = make();
    await used.compile(VALID);
    await used.close();
    await used.close();
    await assert.rejects(used.compile(VALID), { code: 'compiler-silent' });
  });
}
