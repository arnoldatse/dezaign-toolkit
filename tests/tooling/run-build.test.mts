// The scripts that build before they work (test.mts, coverage.mts, check-dev.mts) and the package check (check-package.mts),
// run as real processes on small repositories that hold a copy of scripts/dev/; with them, the type check
// (check-types.mts).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, repository, runScript, scriptEnvironment, write } from './helpers/repository.mts';
import { unrunTestFiles } from '../../scripts/dev/lib/files.mts';

const TEST = "import test from 'node:test';\nimport { writeFileSync } from 'node:fs';\n\ntest('x', () => writeFileSync(new URL('../../ran', import.meta.url), 'ran'));\n";
const FILES = {
  'bin/x.mjs': 'console.log(1);\n',
  'toolkit/tools/core/a.mts': 'export const a: number = 1;\n',
  'tests/core/x.test.mts': TEST,
  'tests/coverage-scope.json': '{ "include": ["dist/toolkit/**"] }\n',
};
const BROKEN = "export const a: number = 'x';\n";
/** What the type check says of BROKEN as a test file. */
const TYPE_ERROR = "tests/core/bad.test.mts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.\n";

type Script = (name: string, ...args: string[]) => ReturnType<typeof runScript>;
const scripted = <T,>(files: Record<string, string>, work: (root: string, script: Script) => T) => repository({ ...FILES, ...files }, (root) => work(root, (name, ...args) => runScript(join(root, 'scripts', 'dev', name), args)), { copied: ['scripts/dev'] });
const ran = (root: string) => existsSync(join(root, 'ran'));

/** npm's own script: the one `npm run` gives, else the one installed beside node. */
const NPM = [process.env.npm_execpath, join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')]
  .find((path) => path && /[\\/]npm-cli\.js$/.test(path) && existsSync(path));

describe('a failed build stops what follows', () => {
  test('test.mts builds, then runs the tests', () => scripted({}, (root, script) => {
    const result = script('test.mts', 'core');
    assert.equal(result.status, 0, result.output);
    assert.deepEqual([ran(root), existsSync(join(root, 'dist', 'toolkit', 'tools', 'core', 'a.mjs'))], [true, true]);
  }));

  test('coverage.mts builds, then measures', () => scripted({}, (root, script) => {
    const result = script('coverage.mts');
    assert.equal(result.status, 0, result.output);
    assert.deepEqual([ran(root), existsSync(join(root, 'dist', 'toolkit', 'tools', 'core', 'a.mjs'))], [true, true]);
  }));

  test('check-dev.mts goes on to what reads dist/ after a build that succeeds', { skip: NPM ? false : 'npm is not found' }, () => scripted({
    'toolkit/tools/check.mjs': "import { writeFileSync } from 'node:fs';\n\nwriteFileSync('checked', 'checked');\n",
  }, (root) => {
    const result = runScript(join(root, 'scripts', 'dev', 'check-dev.mts'), [], { ...scriptEnvironment(), npm_execpath: NPM });
    assert.deepEqual([result.status, result.output], [0, 'L1: OK\n']);
    assert.deepEqual([ran(root), existsSync(join(root, 'checked'))], [true, true]);
  }));

  test('check-dev.mts reports the layers, the package, the design check and the tests that fail, each one', { skip: NPM ? false : 'npm is not found' }, () => scripted({
    'toolkit/tools/core/bad.mjs': "import { join } from 'node:path';\n\nexport const bad = join;\n",
    'toolkit/notes.md': 'not published\n',
    'toolkit/tools/check.mjs': 'process.exitCode = 1;\n',
    'tests/core/x.test.mts': `${TEST}test('y', () => { throw new Error('failing'); });\n`,
  }, (root) => {
    const result = runScript(join(root, 'scripts', 'dev', 'check-dev.mts'), [], { ...scriptEnvironment(), npm_execpath: NPM });
    assert.equal(result.status, 1);
    assert.deepEqual(result.stderr.match(/^(?:[a-z][a-z ]*) failed$/gm), ['layers failed', 'package failed', 'design check failed', 'tests failed']);
    assert.match(result.stderr, /package: files that must not be published: toolkit\/notes\.md/);
    assert.equal(ran(root), true);
  }));

  test('test.mts runs no test on an old dist/ after a failed build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'dist/old.js': 'x' }, (root, script) => {
    const result = script('test.mts', 'core');
    assert.equal(result.status, 1);
    assert.match(result.output, /Build: the compilation failed/);
    assert.equal(ran(root), false);
  }));

  test('test.mts --no-build does not build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'dist/old.js': 'x' }, (root, script) => {
    const result = script('test.mts', 'core', '--no-build');
    assert.equal(result.status, 0, result.output);
    assert.equal(ran(root), true);
  }));

  test('coverage.mts measures nothing after a failed build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN }, (root, script) => {
    const result = script('coverage.mts');
    assert.equal(result.status, 1);
    assert.match(result.output, /Build: the compilation failed/);
    assert.equal(ran(root), false);
  }));

  test('check-dev.mts checks the sources, TypeScript included, and nothing of dist/ after a failed build', () => {
    const spaced = 'export const b = 1; \n';
    return scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'toolkit/tools/details/b.mts': spaced, 'types/c.d.ts': spaced }, (root, script) => {
      const result = script('check-dev.mts');
      assert.equal(result.status, 1);
      assert.match(result.stderr, /format: toolkit\/tools\/details\/b\.mts:1 has trailing space/);
      assert.match(result.stderr, /format: types\/c\.d\.ts:1 has trailing space/);
      assert.match(result.stderr, /\nbuild failed\n/);
      assert.doesNotMatch(result.stderr, /tests failed|design check failed|npm pack|package:/);
      assert.equal(ran(root), false);
    });
  });
});

describe('the type check of the scripts and tests', () => {
  test('a .test.mts runs, a .test.mjs does not', () => scripted({
    'tests/core/y.test.mjs': TEST.replaceAll("'../../ran'", "'../../ran-mjs'").replaceAll("'ran')", "'ran-mjs')"),
  }, (root, script) => {
    const result = script('test.mts', 'core');
    assert.equal(result.status, 0, result.output);
    assert.deepEqual([ran(root), existsSync(join(root, 'ran-mjs'))], [true, false]);
  }));

  test('the test files that would never run are listed, fixtures excluded', () => repository({
    'tests/a.test.mts': '', 'tests/other/e.test.mts': '', 'tests/core/ok.test.mts': '', 'tests/core/b.test.mjs': '', 'tests/core/c.test.ts': '', 'tests/core/helper.mjs': '', 'tests/fixtures/d.test.mjs': '',
  }, (root) => assert.deepEqual(unrunTestFiles(root, ['core']).sort(), ['tests/a.test.mts', 'tests/core/b.test.mjs', 'tests/core/c.test.ts', 'tests/other/e.test.mts']), { modules: false }));

  test('check-dev.mts reports a test file that would never run', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'tests/core/y.test.mjs': TEST }, (_root, script) => {
    const result = script('check-dev.mts');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /tests: tests\/core\/y\.test\.mjs never runs/);
  }));

  test('check-types.mts passes on sound types', () => scripted({}, (_root, script) => {
    const { status, stdout, stderr } = script('check-types.mts');
    assert.deepEqual([status, stdout, stderr], [0, 'Types: OK\n', '']);
  }));

  test('check-types.mts checks the root it is given and reports a type error in a test', () => repository({ ...FILES, 'tests/core/bad.test.mts': BROKEN }, (root) => {
    const { status, stdout, stderr } = runScript(join(ROOT, 'scripts', 'dev', 'check-types.mts'), [root]);
    assert.deepEqual([status, stdout, stderr], [1, '', `Types: the compilation failed\n${TYPE_ERROR}\n`]);
  }, { copied: ['scripts/dev'] }));

  test('check-types.mts reports a type error in a script that no test imports', () => repository({ ...FILES, 'scripts/bad.mts': BROKEN }, (root) => {
    const { status, stdout, stderr } = runScript(join(root, 'scripts', 'dev', 'check-types.mts'));
    const error = "scripts/bad.mts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.\n";
    assert.deepEqual([status, stdout, stderr], [1, '', `Types: the compilation failed\n${error}\n`]);
  }, { copied: ['scripts/dev'] }));

  test('check-dev.mts reports a type error in a test', { skip: NPM ? false : 'npm is not found' }, () => scripted({
    'toolkit/tools/check.mjs': '\n// nothing to check\n',
    'tests/core/bad.test.mts': BROKEN,
  }, (root) => {
    const result = runScript(join(root, 'scripts', 'dev', 'check-dev.mts'), [], { ...scriptEnvironment(), npm_execpath: NPM });
    assert.deepEqual([result.status, result.stderr], [1, `types failed\nTypes: the compilation failed\n${TYPE_ERROR}\n\n\nL1: 1 problem(s)\n`]);
  }));

  test('check-dev.mts checks no type after a failed build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'tests/core/bad.test.mts': BROKEN }, (_root, script) => {
    const result = script('check-dev.mts');
    assert.equal(result.status, 1);
    assert.deepEqual(result.stderr.match(/^(?:[a-z][a-z ]*) failed$/gm), ['build failed']);
  }));
});

describe('the package check', { skip: NPM ? false : 'npm is not found' }, () => {
  const check = (root: string) => {
    const { status, stdout, stderr } = runScript(join(root, 'scripts', 'dev', 'check-package.mts'), [root], { ...scriptEnvironment(), npm_execpath: NPM });
    return { status, stdout, stderr };
  };
  const published = { 'dist/package.json': '{ "name": "fixture", "version": "1.0.0", "files": ["toolkit/"] }\n', 'dist/toolkit/a.js': 'x\n' };

  test('a package with only shipped kinds of files passes', () => repository(published, (root) => {
    assert.deepEqual(check(root), { status: 0, stdout: 'Package: OK\n', stderr: '' });
  }, { copied: ['scripts/dev'] }));

  test('a file that must not be published fails it', () => repository(published, (root) => {
    write(root, { 'dist/toolkit/a.cts': 'x\n' });
    assert.deepEqual(check(root), { status: 1, stdout: '', stderr: 'package: files that must not be published: toolkit/a.cts\n' });
  }, { copied: ['scripts/dev'] }));

  test('without npm it says how to start it', () => repository(published, (root) => {
    const env = scriptEnvironment();
    delete env.npm_execpath;
    const result = runScript(join(root, 'scripts', 'dev', 'check-package.mts'), [root], env);
    assert.deepEqual([result.status, result.stderr], [1, 'package: start it with `npm run` (npm is needed for the pack check)\n']);
  }, { copied: ['scripts/dev'] }));
});
