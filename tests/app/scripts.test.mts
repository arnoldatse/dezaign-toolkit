// The use case of a design's TypeScript scripts, on the in-memory design and the fake compiler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CompileScriptUseCase } from '../../dist/toolkit/tools/app/scripts/use-cases.mjs';
import { compilerMissingError, compilerSilentError } from '../../dist/toolkit/tools/app/scripts/errors.mjs';
import { errorModule } from '../../dist/toolkit/tools/core/scripts.mjs';
import { fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { FakeCompiler } from './helpers/fake-compiler.mts';
import { compilerContract } from './helpers/compiler-contract.mts';

compilerContract('fake compiler', () => new FakeCompiler(), () => new FakeCompiler({ silent: true }));

const PATH = '/components/button/button.js';
const SOURCE = 'ui/components/button/button.ts';
const setup = (files: MemoryDesignFiles | Record<string, string | Uint8Array>, options?: ConstructorParameters<typeof FakeCompiler>[0]) => {
  const design = files instanceof MemoryDesignFiles ? files : new MemoryDesignFiles(files);
  const compiler = new FakeCompiler(options);
  const run = (pathname = PATH) => new CompileScriptUseCase({ files: design, compiler }).execute({ pathname });
  return { design, compiler, run };
};

test('the source under ui/ is compiled from its text, before the one at the root of the design; nothing is written', async () => {
  const { design, compiler, run } = setup({ [SOURCE]: 'export const a = 1;\n', 'components/button/button.ts': 'other\n' });
  assert.equal(await run(), '// compiled\nexport const a = 1;\n');
  assert.deepEqual(compiler.compiled, [{ path: SOURCE, text: 'export const a = 1;\n' }]);
  assert.deepEqual(design.writes, []);
});

test('without a source under ui/, the one at the root of the design answers', async () => {
  const { compiler, run } = setup({ 'components/button/button.ts': 'root\n' });
  assert.equal(await run(), '// compiled\nroot\n');
  assert.deepEqual(compiler.compiled.map(({ path }) => path), ['components/button/button.ts']);
});

test('an empty source is a source: compiled, the one at the root of the design is not looked at', async () => {
  const { compiler, run } = setup({ [SOURCE]: '', 'components/button/button.ts': 'root\n' });
  assert.equal(await run(), '// compiled\n');
  assert.deepEqual(compiler.compiled, [{ path: SOURCE, text: '' }]);
});

test('no source: null, and the compiler is not asked (nothing there, a folder, another file, a declaration, a link leading outside)', async () => {
  const files = new LinkedDesignFiles({ 'ui/a.d.ts': 'x', 'ui/b.ts': 'x', 'ui/folder.ts/x': '' }, ['ui/link.ts']);
  const { compiler, run } = setup(files);
  for (const pathname of ['/none.js', '/folder.js', '/b.ts', '/a.d.js', '/link.js', '/../b.js']) assert.equal(await run(pathname), null, pathname);
  assert.deepEqual(compiler.compiled, []);
});

test('a source that does not compile gives the module that shows its problems and exports its names', async () => {
  const { run } = setup({ [SOURCE]: 'export function greet() {}\nexport const b = ;\n' });
  assert.equal(await run(), errorModule([{ path: SOURCE, line: 2, message: 'Expression expected.' }], ['greet', 'b']));
});

test('a source that is not UTF-8 is not compiled: the module says so at line 1 and still exports its names', async () => {
  const { compiler, run } = setup({ [SOURCE]: Buffer.from('export const caf = "\u00e9";\n', 'latin1') });
  assert.equal(await run(), errorModule([{ path: SOURCE, line: 1, message: `${SOURCE} is not UTF-8 text: save it as UTF-8 first` }], ['caf']));
  assert.deepEqual(compiler.compiled, []);
});

test('a source that is not UTF-8 and is gone when read for its names: the module has no names', async () => {
  const { design, run } = setup({ [SOURCE]: Buffer.from('export const caf = "\u00e9";\n', 'latin1') });
  design.read = async () => null;
  assert.equal(await run(), errorModule([{ path: SOURCE, line: 1, message: `${SOURCE} is not UTF-8 text: save it as UTF-8 first` }], []));
});

test('a compiler that is missing or silent gives a module that says it', async () => {
  for (const [failure, message] of [
    [compilerMissingError(), 'TypeScript is not installed: run npm install'],
    [compilerSilentError(), 'TypeScript did not answer: load the page again'],
  ] as const) {
    const { design, run } = setup({ [SOURCE]: 'export const a = 1;\n' }, { failure });
    assert.equal(await run(), errorModule([{ path: SOURCE, line: 1, message }], ['a']));
    // the text already read gives the names: the source is read once
    assert.deepEqual(design.reads, [SOURCE]);
  }
  assert.deepEqual([compilerMissingError().code, compilerSilentError().code], ['compiler-missing', 'compiler-silent']);
});

test('a source longer than 5 000 000 characters is not sent to the compiler: the module says so at line 1 and exports its names', async () => {
  const head = 'export const a = 1;//';
  const at = `${head}${'x'.repeat(5_000_000 - head.length)}`;
  const limit = setup({ [SOURCE]: at });
  assert.equal(await limit.run(), `// compiled\n${at}`);
  const over = setup({ [SOURCE]: `${at}x` });
  assert.equal(await over.run(), errorModule([{ path: SOURCE, line: 1, message: 'The source is longer than 5 000 000 characters: it is not compiled' }], ['a']));
  assert.deepEqual(over.compiler.compiled, []);
});

test('the cause of a compiler error is never in the module served', async () => {
  for (const failure of [compilerMissingError({ cause: new Error('secret trace') }), compilerSilentError({ cause: new Error('secret trace') })]) {
    const { run } = setup({ [SOURCE]: 'export const a = 1;\n' }, { failure });
    assert.equal(await run(), errorModule([{ path: SOURCE, line: 1, message: failure.message }], ['a']));
    assert.equal((await run())!.includes('secret trace'), false); // the equal above proved a module
    assert.equal((failure.cause as Error).message, 'secret trace');
  }
});

test('any other failure of the compiler is thrown', async () => {
  const { run } = setup({ [SOURCE]: 'x\n' }, { failure: new TypeError('defect') });
  await assert.rejects(run, { name: 'TypeError', message: 'defect' });
});

test('a refusal of the read other than the encoding is thrown, not shown as one', async () => {
  const { design, compiler, run } = setup({ [SOURCE]: 'x\n' });
  design.readToEdit = async () => {
    throw fileMissingError(SOURCE);
  };
  await assert.rejects(run, { code: 'file-missing' });
  assert.deepEqual(compiler.compiled, []);
});
