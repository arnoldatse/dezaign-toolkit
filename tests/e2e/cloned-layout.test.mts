// The cloned layout (bin/, toolkit/ and content/ side by side, no DEZAIGN_CONTENT), on a copy of what the toolkit is made of
// in a temporary folder: the design is found next to the toolkit, and the toolkit is not "installed as a package". Written
// and run against the sources of 0.1.x first, then pointed to the built package (dist/). shoot and the anchors are left out: they load
// playwright-core, which the temporary folder does not have.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import { DIST, EXAMPLE, childEnvironment, freePort, hasGit, makeGit, makeTempFolder, send } from './helpers/design-fixture.mts';

const JSON_TEXTS = 'warning: i18n/: texts in JSON, still read; the migrate command converts them to typed texts\n';
const NO_SHOTS = 'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design\n';

describe('the cloned layout', () => {
  // filled by before()
  const state = {} as { temp: ReturnType<typeof makeTempFolder>; dir: string; designFile: string };

  before(() => {
    state.temp = makeTempFolder();
    state.dir = join(state.temp.dir, 'clone');
    for (const name of ['bin', 'toolkit', 'package.json']) {
      cpSync(join(DIST, name), join(state.dir, name), { recursive: true });
    }
    cpSync(EXAMPLE, join(state.dir, 'content'), { recursive: true });
    state.designFile = join(state.dir, 'content', 'design.json');
    const config: DesignConfig = JSON.parse(readFileSync(state.designFile, 'utf8'));
    config.name = 'The design of the clone';
    writeFileSync(state.designFile, `${JSON.stringify(config, null, 2)}\n`);
  });
  after(() => state.temp.cleanup());

  const dezaign = (args: string[], env: Record<string, string> = {}) => {
    const result = spawnSync(process.execPath, [join(state.dir, 'bin', 'dezaign.mjs'), ...args], { cwd: state.dir, env: childEnvironment(env), encoding: 'utf8', timeout: 120000 });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  test('check passes on content/, and its messages name it content/', () => {
    assert.deepEqual(dezaign(['check']), { status: 0, stdout: `${JSON_TEXTS}${NO_SHOTS}\nDesign check: OK\n`, stderr: '' });
  });

  test('check on the typed example design fails: the typescript package is not installed here', () => {
    const dir = join(state.temp.dir, 'typed-clone');
    for (const name of ['bin', 'toolkit', 'content', 'package.json']) {
      cpSync(join(DIST, name), join(dir, name), { recursive: true });
    }
    const result = spawnSync(process.execPath, [join(dir, 'bin', 'dezaign.mjs'), 'check'], { cwd: dir, env: childEnvironment(), encoding: 'utf8', timeout: 120000 });
    assert.deepEqual([result.status, result.stdout, result.stderr], [1, `${NO_SHOTS}error: TypeScript is not installed: the types are not checked, run npm install\n\n1 error(s)\n`, '']);
  });

  test('serve answers /design.json with the design of the copy', async () => {
    const port = await freePort();
    const child = spawn(process.execPath, [join(state.dir, 'toolkit', 'tools', 'serve.mjs'), '--port', String(port)], { cwd: state.dir, env: childEnvironment(), stdio: ['ignore', 'pipe', 'pipe'] });
    const stopped = new Promise((done) => child.once('exit', done));
    try {
      await new Promise((done, fail) => {
        child.stdout.once('data', done);
        child.once('exit', () => fail(new Error('the server stopped')));
      });
      const answer = await send(port, 'GET', '/design.json');
      assert.equal(answer.status, 200);
      assert.equal((answer.data as DesignConfig).name, 'The design of the clone');
      assert.equal(answer.text, readFileSync(state.designFile, 'utf8'));
    } finally {
      child.kill();
      await stopped;
    }
  });

  test('deliver toolkit is not refused: the toolkit is not installed as a package here', { skip: hasGit ? false : 'git is not installed' }, () => {
    const work = join(state.temp.dir, 'work');
    const bare = join(work, 'remote.git');
    const seed = join(work, 'seed');
    const tmp = join(work, 'tmp');
    for (const folder of [bare, seed, tmp]) mkdirSync(folder, { recursive: true });
    const env = {
      TMP: tmp, TEMP: tmp, TMPDIR: tmp,
      GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
      GIT_CONFIG_GLOBAL: join(work, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    };
    const git = makeGit(env);
    git(bare, 'init', '--bare', '--quiet', '-b', 'main');
    git(seed, 'init', '--quiet', '-b', 'main');
    writeFileSync(join(seed, 'README.md'), 'the developers\' repository\n');
    git(seed, 'add', '-A');
    git(seed, 'commit', '--quiet', '-m', 'initial commit');
    git(seed, 'push', '--quiet', bare, 'main');
    const config: DesignConfig = JSON.parse(readFileSync(state.designFile, 'utf8'));
    config.delivery = { repository: bare, base: 'main', folder: 'design' };
    writeFileSync(state.designFile, `${JSON.stringify(config, null, 2)}\n`);

    const result = dezaign(['deliver', 'toolkit', '--dry-run'], env);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    const lines = result.stdout.split('\n');
    assert.equal(lines[0], `Reading ${bare} (main) for toolkit…`);
    assert.equal(lines.includes('  toolkit + design/toolkit/index.html'), true, result.stdout);
  });

  test('with the engine built in dist/ beside the sources, deliver toolkit is refused: it counts as a package', () => {
    const dir = join(state.temp.dir, 'built');
    for (const [from, to] of [['bin', 'dist/bin'], ['toolkit', 'dist/toolkit'], ['package.json', 'dist/package.json'], ['toolkit', 'toolkit'], ['content', 'content']] satisfies [string, string][]) {
      cpSync(join(DIST, from), join(dir, to), { recursive: true });
    }
    const designFile = join(dir, 'content', 'design.json');
    const config: DesignConfig = JSON.parse(readFileSync(designFile, 'utf8'));
    config.delivery = { repository: join(dir, 'nowhere.git'), base: 'main', folder: 'design' };
    writeFileSync(designFile, `${JSON.stringify(config, null, 2)}\n`);
    const result = spawnSync(process.execPath, [join(dir, 'dist', 'bin', 'dezaign.mjs'), 'deliver', 'toolkit', '--dry-run'], { cwd: dir, env: childEnvironment(), encoding: 'utf8', timeout: 120000 });
    assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', 'deliver: the toolkit is installed as a package here: the developers update it with npm (npm install --save-dev dezaign-toolkit@latest in the folder of the package.json that has the toolkit), it is not delivered\n']);
  });
});
