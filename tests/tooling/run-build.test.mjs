// The scripts that build before they work (test.mjs, coverage.mjs, check-dev.mjs) and the package check (check-package.mjs),
// run as real processes on small repositories that hold a copy of scripts/dev/.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { repository, runScript, scriptEnvironment, write } from './helpers/repository.mjs';

const TEST = "import test from 'node:test';\nimport { writeFileSync } from 'node:fs';\n\ntest('x', () => writeFileSync(new URL('../../ran', import.meta.url), 'ran'));\n";
const FILES = {
  'bin/x.mjs': 'console.log(1);\n',
  'toolkit/tools/core/a.mts': 'export const a: number = 1;\n',
  'tests/core/x.test.mjs': TEST,
  'tests/coverage-scope.json': '{ "include": ["dist/toolkit/**"] }\n',
};
const BROKEN = "export const a: number = 'x';\n";

const scripted = (files, work) => repository({ ...FILES, ...files }, (root) => work(root, (name, ...args) => runScript(join(root, 'scripts', 'dev', name), args)), { copied: ['scripts/dev'] });
const ran = (root) => existsSync(join(root, 'ran'));

/** npm's own script: the one `npm run` gives, else the one installed beside node. */
const NPM = [process.env.npm_execpath, join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')]
  .find((path) => path && /[\\/]npm-cli\.js$/.test(path) && existsSync(path));

describe('a failed build stops what follows', () => {
  test('test.mjs builds, then runs the tests', () => scripted({}, (root, script) => {
    const result = script('test.mjs', 'core');
    assert.equal(result.status, 0, result.output);
    assert.deepEqual([ran(root), existsSync(join(root, 'dist', 'toolkit', 'tools', 'core', 'a.mjs'))], [true, true]);
  }));

  test('coverage.mjs builds, then measures', () => scripted({}, (root, script) => {
    const result = script('coverage.mjs');
    assert.equal(result.status, 0, result.output);
    assert.deepEqual([ran(root), existsSync(join(root, 'dist', 'toolkit', 'tools', 'core', 'a.mjs'))], [true, true]);
  }));

  test('check-dev.mjs goes on to what reads dist/ after a build that succeeds', { skip: NPM ? false : 'npm is not found' }, () => scripted({
    'toolkit/tools/check.mjs': "import { writeFileSync } from 'node:fs';\n\nwriteFileSync('checked', 'checked');\n",
  }, (root) => {
    const result = runScript(join(root, 'scripts', 'dev', 'check-dev.mjs'), [], { ...scriptEnvironment(), npm_execpath: NPM });
    assert.deepEqual([result.status, result.output], [0, 'L1: OK\n']);
    assert.deepEqual([ran(root), existsSync(join(root, 'checked'))], [true, true]);
  }));

  test('check-dev.mjs reports the layers, the package, the design check and the tests that fail, each one', { skip: NPM ? false : 'npm is not found' }, () => scripted({
    'toolkit/tools/core/bad.mjs': "import { join } from 'node:path';\n\nexport const bad = join;\n",
    'toolkit/notes.md': 'not published\n',
    'toolkit/tools/check.mjs': 'process.exitCode = 1;\n',
    'tests/core/x.test.mjs': `${TEST}test('y', () => { throw new Error('failing'); });\n`,
  }, (root) => {
    const result = runScript(join(root, 'scripts', 'dev', 'check-dev.mjs'), [], { ...scriptEnvironment(), npm_execpath: NPM });
    assert.equal(result.status, 1);
    assert.deepEqual(result.stderr.match(/^(?:[a-z][a-z ]*) failed$/gm), ['layers failed', 'package failed', 'design check failed', 'tests failed']);
    assert.match(result.stderr, /package: files that must not be published: toolkit\/notes\.md/);
    assert.equal(ran(root), true);
  }));

  test('test.mjs runs no test on an old dist/ after a failed build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'dist/old.js': 'x' }, (root, script) => {
    const result = script('test.mjs', 'core');
    assert.equal(result.status, 1);
    assert.match(result.output, /Build: the compilation failed/);
    assert.equal(ran(root), false);
  }));

  test('test.mjs --no-build does not build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'dist/old.js': 'x' }, (root, script) => {
    const result = script('test.mjs', 'core', '--no-build');
    assert.equal(result.status, 0, result.output);
    assert.equal(ran(root), true);
  }));

  test('coverage.mjs measures nothing after a failed build', () => scripted({ 'toolkit/tools/core/a.mts': BROKEN }, (root, script) => {
    const result = script('coverage.mjs');
    assert.equal(result.status, 1);
    assert.match(result.output, /Build: the compilation failed/);
    assert.equal(ran(root), false);
  }));

  test('check-dev.mjs checks the sources, TypeScript included, and nothing of dist/ after a failed build', () => {
    const spaced = 'export const b = 1; \n';
    return scripted({ 'toolkit/tools/core/a.mts': BROKEN, 'toolkit/tools/details/b.mts': spaced, 'types/c.d.ts': spaced }, (root, script) => {
      const result = script('check-dev.mjs');
      assert.equal(result.status, 1);
      assert.match(result.stderr, /format: toolkit\/tools\/details\/b\.mts:1 has trailing space/);
      assert.match(result.stderr, /format: types\/c\.d\.ts:1 has trailing space/);
      assert.match(result.stderr, /\nbuild failed\n/);
      assert.doesNotMatch(result.stderr, /tests failed|design check failed|npm pack|package:/);
      assert.equal(ran(root), false);
    });
  });
});

describe('the package check', { skip: NPM ? false : 'npm is not found' }, () => {
  const check = (root) => {
    const { status, stdout, stderr } = runScript(join(root, 'scripts', 'dev', 'check-package.mjs'), [root], { ...scriptEnvironment(), npm_execpath: NPM });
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
    const result = runScript(join(root, 'scripts', 'dev', 'check-package.mjs'), [root], env);
    assert.deepEqual([result.status, result.stderr], [1, 'package: start it with `npm run` (npm is needed for the pack check)\n']);
  }, { copied: ['scripts/dev'] }));
});
