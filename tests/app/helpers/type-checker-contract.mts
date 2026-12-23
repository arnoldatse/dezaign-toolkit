// The suite of the TypeChecker port, run on the fake and on the real adapter (CR-16): only what the port promises.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TypeCheckInput, TypeChecker } from '../../../dist/toolkit/tools/app/check/ports.mjs';
import type { TypeProblem } from '../../../dist/toolkit/tools/core/check-types.mjs';

const inputOf = (design: Record<string, string>, toolkit: Record<string, string> = {}): TypeCheckInput => ({ design: new Map(Object.entries(design)), toolkit: new Map(Object.entries(toolkit)) });

const SOUND = inputOf(
  { 'ui/a.ts': "import { twice } from '/lib/helper.js';\nexport const a: number = twice(1);\n" },
  { 'lib/helper.d.ts': 'export declare function twice(value: number): number;\n' },
);
const WRONG = inputOf({ 'ui/b.ts': "export const a = 1;\nexport const b: number = 'text';\n" });
const NOT_GIVEN = inputOf({ 'ui/c.ts': "import { x } from './missing.js';\nexport const c = x;\n" });

const BROKEN = inputOf({ 'ui/d.ts': 'export const a = 1;\nexport const b = ;\n' });
const BROKEN_JS = inputOf({ 'ui/e.ts': "import './helper.js';\n", 'ui/helper.js': 'export const a = 1;\nexport const b = ;\n' });
const WRONG_JS = inputOf({ 'ui/f.ts': "import './typed.js';\n", 'ui/typed.js': "/** @type {number} */\nexport const a = 'text';\n" });
const CHECKED_JS = inputOf({ 'ui/f.ts': "import './typed.js';\n", 'ui/typed.js': "// @ts-check\n/** @type {number} */\nexport const a = 'text';\n" });
const WRONG_LIBRARY = inputOf(
  { 'ui/g.ts': "import { bad } from '/lib/bad.js';\nexport const g = bad;\n" },
  { 'lib/bad.d.ts': 'export declare const bad: Missing;\n' },
);

const LONE_JS = inputOf({ 'ui/h.ts': 'export const a = 1;\n', 'ui/lone.js': 'export const b = ;\n' });
const WRONG_DECLARATION = inputOf({ 'ui/i.d.ts': 'declare const i: Missing;\n' });
const BROKEN_DECLARATION = inputOf({ 'ui/j.d.ts': 'export declare const a: number;\nexport const b = ;\n' });

const places = (problems: readonly TypeProblem[]) => problems.map(({ path, line, code }) => [path, line, code]);

type Make = () => TypeChecker;

/** `makeSilent`: a checker that never answers, its time short; `makeMissing`: a checker whose compiler is not there */
export function typeCheckerContract(name: string, make: Make, makeSilent: Make, makeMissing: Make): void {
  const checking = async (use: (checker: TypeChecker) => Promise<void>) => {
    const checker = make();
    try {
      await use(checker);
    } finally {
      await checker.close();
    }
  };

  test(`${name}: sound sources, importing a file of the toolkit, give no problem`, () => checking(async (checker) => {
    assert.deepEqual(await checker.check(SOUND), []);
  }));

  test(`${name}: a type error gives its path, its line from 1, its code and a message, no rejection`, () => checking(async (checker) => {
    const problems = await checker.check(WRONG);
    assert.deepEqual(places(problems), [['ui/b.ts', 2, 2322]]);
    // the list was just compared with one problem
    assert.match(problems[0]!.message, /\S/);
  }));

  test(`${name}: an import of a file that is not given is not found`, () => checking(async (checker) => {
    assert.deepEqual(places(await checker.check(NOT_GIVEN)), [['ui/c.ts', 1, 2307]]);
  }));

  test(`${name}: a syntax error of a .ts gives its path, its line and its code`, () => checking(async (checker) => {
    assert.deepEqual(places(await checker.check(BROKEN)), [['ui/d.ts', 2, 1109]]);
  }));

  test(`${name}: a syntax error of an imported .js gives its path and its line`, () => checking(async (checker) => {
    const problems = await checker.check(BROKEN_JS);
    assert.deepEqual(problems.map(({ path, line }) => [path, line]), [['ui/helper.js', 2]]);
  }));

  test(`${name}: a broken .js no .ts imports gives no problem`, () => checking(async (checker) => {
    assert.deepEqual(await checker.check(LONE_JS), []);
  }));

  test(`${name}: the types of a declaration of the design give no problem, its syntax does`, () => checking(async (checker) => {
    assert.deepEqual(await checker.check(WRONG_DECLARATION), []);
    assert.deepEqual((await checker.check(BROKEN_DECLARATION)).map(({ path, line }) => [path, line]), [['ui/j.d.ts', 2]]);
  }));

  test(`${name}: the types of a .js give no problem`, () => checking(async (checker) => {
    assert.deepEqual(await checker.check(WRONG_JS), []);
  }));

  test(`${name}: the types of a .js that asks for its check give no problem either`, () => checking(async (checker) => {
    assert.deepEqual(await checker.check(CHECKED_JS), []);
  }));

  test(`${name}: a problem in a file of the toolkit is not given`, () => checking(async (checker) => {
    assert.deepEqual(await checker.check(WRONG_LIBRARY), []);
  }));

  test(`${name}: a checker whose compiler is not there rejects with type-checker-missing`, async () => {
    const checker = makeMissing();
    await assert.rejects(checker.check(SOUND), { code: 'type-checker-missing' });
    await checker.close();
  });

  test(`${name}: overlapping calls each get the answer of their own sources`, () => checking(async (checker) => {
    const results = await Promise.all([SOUND, WRONG, NOT_GIVEN].map((input) => checker.check(input)));
    assert.deepEqual(results.map(places), [[], [['ui/b.ts', 2, 2322]], [['ui/c.ts', 1, 2307]]]);
  }));

  test(`${name}: a checker that does not answer rejects with type-checker-silent`, async () => {
    const checker = makeSilent();
    await assert.rejects(checker.check(SOUND), { code: 'type-checker-silent' });
    await checker.close();
  });

  test(`${name}: a call in flight when the checker is closed rejects with type-checker-silent`, async () => {
    const checker = make();
    const refused = assert.rejects(checker.check(SOUND), { code: 'type-checker-silent' });
    await checker.close();
    await refused;
  });

  test(`${name}: close works when never started and twice, and a later check rejects with type-checker-silent`, async () => {
    const unstarted = make();
    await unstarted.close();
    await unstarted.close();
    await assert.rejects(unstarted.check(SOUND), { code: 'type-checker-silent' });
    const used = make();
    await used.check(SOUND);
    await used.close();
    await used.close();
    await assert.rejects(used.check(SOUND), { code: 'type-checker-silent' });
  });
}
