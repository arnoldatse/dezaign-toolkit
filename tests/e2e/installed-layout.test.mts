// The installed layout: the built package copied into node_modules/dezaign-toolkit/ of a throw-away project, with its bin
// shim as npm makes it (DT-97). A root script of package.json is run as npm runs it: by the shell, from the project's
// folder, with node_modules/.bin on the path. The example design is the JavaScript one (no typescript package here), and
// shoot is left out of the commands: it loads playwright-core, which this install does not have.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { DIST, EXAMPLE, childEnvironment, makeTempFolder } from './helpers/design-fixture.mts';

const { version }: { version: string } = JSON.parse(readFileSync(join(DIST, 'package.json'), 'utf8'));
const REFUSAL = 'dezaign: no design found in this folder nor in the ones above: name its folder with dezaign --content <folder> <command> (in the scripts of package.json too), or create a design with dezaign init\n';

/** A new project with the toolkit installed; `run` calls the installed bin, `script` runs the text of a package.json script. */
function installedProject() {
  const temp = makeTempFolder();
  const app = join(temp.dir, 'app');
  const toolkit = join(app, 'node_modules', 'dezaign-toolkit');
  const shims = join(app, 'node_modules', '.bin');
  for (const name of ['bin', 'toolkit', 'package.json', '.agents']) cpSync(join(DIST, name), join(toolkit, name), { recursive: true });
  cpSync(EXAMPLE, join(toolkit, 'content'), { recursive: true });
  mkdirSync(shims, { recursive: true });
  if (process.platform === 'win32') writeFileSync(join(shims, 'dezaign.cmd'), '@node "%~dp0..\\dezaign-toolkit\\bin\\dezaign.mjs" %*\r\n');
  else {
    writeFileSync(join(shims, 'dezaign'), '#!/bin/sh\nexec node "$(dirname "$0")/../dezaign-toolkit/bin/dezaign.mjs" "$@"\n');
    chmodSync(join(shims, 'dezaign'), 0o755);
  }
  const env = childEnvironment();
  // on Windows the variable is Path: found whatever its case
  const path = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
  // the shim calls `node`, as npm's does: the one running the tests
  env[path] = [shims, dirname(process.execPath), env[path]].join(delimiter);
  const answer = (result: SpawnSyncReturns<string>) => ({ status: result.status, stdout: result.stdout, stderr: result.stderr });
  return {
    app,
    cleanup: temp.cleanup,
    run: (...args: string[]) => answer(spawnSync(process.execPath, [join(toolkit, 'bin', 'dezaign.mjs'), ...args], { cwd: app, env, encoding: 'utf8', timeout: 60000 })),
    script: (text: string) => answer(spawnSync(text, { shell: true, cwd: app, env, encoding: 'utf8', timeout: 60000 })),
    scripts: () => (JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts,
  };
}

const withProject = <T,>(work: (project: ReturnType<typeof installedProject>) => T) => {
  const project = installedProject();
  try {
    return work(project);
  } finally {
    project.cleanup();
  }
};

describe('a root script of a design outside design/', () => {
  for (const dir of ['dz', 'apps/web/design', 'été (R&D)']) {
    test(`design:check works on ${dir}, and fails when that design is broken`, () => withProject(({ app, run, script, scripts }) => {
      const init = run('init', '--root', '--yes', '--no-install', '--dir', dir);
      assert.deepEqual([init.status, init.stderr], [0, '']);
      const check = scripts()['design:check'];
      assert.equal(check, `dezaign --content "${dir}" check`);

      const healthy = script(check);
      assert.equal(healthy.status, 0, `${healthy.stdout}${healthy.stderr}`);
      assert.match(healthy.stdout, /\nDesign check: OK\n$/);

      rmSync(join(app, dir, 'ui', 'tokens', 'tokens.css'));
      const broken = script(check);
      assert.equal(broken.status, 1, `${broken.stdout}${broken.stderr}`);
      assert.match(broken.stdout, /^error: No such file: ui\/tokens\/tokens\.css$/m);
    }));
  }

  test('a script written by 0.1.x, without the folder, is refused instead of checking the example of the package', () => withProject(({ app, run, script }) => {
    assert.equal(run('init', '--root', '--yes', '--no-install', '--dir', 'dz').status, 0);
    writeFileSync(join(app, 'package.json'), `${JSON.stringify({ scripts: { 'design:check': 'dezaign check' } })}\n`);
    assert.deepEqual(script('dezaign check'), { status: 1, stdout: '', stderr: REFUSAL });
  }));
});

describe('an installed toolkit with no design', () => {
  let project: ReturnType<typeof installedProject>;
  before(() => {
    project = installedProject();
  });
  after(() => project.cleanup());

  for (const command of ['serve', 'check', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate']) {
    // a port serve cannot read: without the refusal it would stop at once on that, not stay running
    const args = command === 'serve' ? [command, '--port', 'abc'] : [command];
    test(`${command} is refused in one line`, () => {
      assert.deepEqual(project.run(...args), { status: 1, stdout: '', stderr: REFUSAL });
    });
  }

  test('help and --version answer', () => {
    const help = project.run('help');
    assert.deepEqual([help.status, help.stderr, help.stdout.split('\n')[0]], [0, '', `Dezaign Toolkit ${version} (npm package dezaign-toolkit; command dezaign once installed)`]);
    assert.deepEqual(project.run('--version'), { status: 0, stdout: `${version}\n`, stderr: '' });
  });

  test('skills installs the skills', () => {
    const result = project.run('skills');
    assert.deepEqual([result.status, result.stderr], [0, '']);
    assert.deepEqual(readdirSync(join(project.app, '.agents', 'skills')).sort(), ['design-prototyping', 'design-toolkit']);
  });
});

describe('adopt from an installed toolkit', () => {
  test('a cloned design/ is adopted: there is no design.json to find before it', () => withProject(({ app, run }) => {
    mkdirSync(join(app, 'design', 'toolkit'), { recursive: true });
    writeFileSync(join(app, 'design', 'toolkit', 'x.js'), '');
    cpSync(EXAMPLE, join(app, 'design', 'content'), { recursive: true });
    const result = run('adopt', '--yes', '--no-install');
    assert.deepEqual([result.status, result.stderr], [0, '']);
    assert.deepEqual(readdirSync(join(app, 'design')).sort(), ['architecture', 'comments.json', 'design.json', 'documents', 'package.json', 'ui']);
  }));
});
