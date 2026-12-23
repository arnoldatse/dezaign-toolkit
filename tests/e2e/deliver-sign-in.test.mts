// `dezaign deliver` to a repository that asks for a sign-in (DT-116): git's own HTTP server (git http-backend) behind a node
// server on 127.0.0.1 that wants an invented token. The credentials are those of .dezaign-credentials; the command has no
// terminal. The command runs as a real process, not waited for synchronously: the server answers from this one.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import { DIST, childEnvironment, hasGit, listFiles, makeDesignCopy, makeGit, makeTempFolder, type CliResult } from './helpers/design-fixture.mts';

const TOKEN = 'tok-invented-e2e-7';
const WRONG = 'tok-invented-wrong';
const header = (token: string) => `Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`;
const SECRETS = [TOKEN, WRONG, header(TOKEN).slice(6), header(WRONG).slice(6)];
const assertNoSecret = (text: string, where: string) => assert.deepEqual(SECRETS.filter((secret) => text.includes(secret)), [], `a secret in ${where}`);

/** A request given to `git http-backend` as CGI, once signed in (REMOTE_USER lets it take a push). */
function backend(root: string, env: Record<string, string>, request: IncomingMessage, response: ServerResponse) {
  // a request a server received has an address and a method
  const { pathname, search } = new URL(request.url!, 'http://localhost');
  const git = spawn('git', ['http-backend'], {
    env: childEnvironment({
      ...env,
      GIT_PROJECT_ROOT: root,
      GIT_HTTP_EXPORT_ALL: '1',
      REMOTE_USER: 'tester',
      REQUEST_METHOD: request.method!,
      PATH_INFO: pathname,
      QUERY_STRING: search.slice(1),
      CONTENT_TYPE: request.headers['content-type'] ?? '',
      ...(request.headers['content-length'] ? { CONTENT_LENGTH: request.headers['content-length'] } : {}),
      ...(request.headers['content-encoding'] ? { HTTP_CONTENT_ENCODING: request.headers['content-encoding'] } : {}),
      ...(request.headers['git-protocol'] ? { GIT_PROTOCOL: request.headers['git-protocol'] as string } : {}),
    }),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const failed = (reason: string) => {
    if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain' }).end(`git http-backend: ${reason}`);
  };
  git.on('error', (error) => failed(error.message));
  // a backend that stops before it read the request: the end of the process says it
  git.stdin.on('error', () => {});
  request.pipe(git.stdin);
  const chunks: Buffer[] = [];
  const errors: Buffer[] = [];
  git.stdout.on('data', (chunk) => chunks.push(chunk));
  git.stderr.on('data', (chunk) => errors.push(chunk));
  git.on('close', () => {
    if (response.headersSent) return;
    const answer = Buffer.concat(chunks);
    const end = answer.indexOf('\r\n\r\n');
    if (end === -1) {
      failed(Buffer.concat(errors).toString('utf8'));
      return;
    }
    const headers = Object.fromEntries(answer.subarray(0, end).toString('latin1').split('\r\n').map((line) => [line.slice(0, line.indexOf(':')).toLowerCase(), line.slice(line.indexOf(':') + 1).trim()]));
    const status = Number.parseInt(headers.status ?? '200', 10);
    delete headers.status;
    response.writeHead(status, headers).end(answer.subarray(end + 4));
  });
}

describe('deliver to a repository that asks for a sign-in', { skip: hasGit ? false : 'git is not installed' }, () => {
  // the rest is filled by before()
  const state = { log: [] as { method: string | undefined; url: string | undefined; authorization: string | undefined }[] } as {
    log: { method: string | undefined; url: string | undefined; authorization: string | undefined }[];
    work: ReturnType<typeof makeTempFolder>; design: ReturnType<typeof makeDesignCopy>; tmp: string; env: Record<string, string>;
    git: ReturnType<typeof makeGit>; bare: string; server: Server; origin: string; url: string;
  };

  /** Runs `dezaign deliver` with no terminal, without waiting synchronously. */
  function deliver(...args: string[]) {
    return new Promise<CliResult>((done, fail) => {
      const child = spawn(process.execPath, [join(DIST, 'bin', 'dezaign.mjs'), 'deliver', ...args], {
        cwd: state.work.dir, env: childEnvironment({ ...state.env, DEZAIGN_CONTENT: state.design.dir }), stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000,
      });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
      child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
      child.on('error', fail);
      child.on('close', (status) => done({ status, stdout, stderr }));
    });
  }
  const credentials = () => join(state.design.dir, '.dezaign-credentials');
  const save = (token: string) => writeFileSync(credentials(), JSON.stringify({ [state.origin]: { token } }));
  const branches = () => state.git(state.bare, 'branch', '--list', 'design/*').split('\n').map((line) => line.replace(/^[ *]+/, '')).filter(Boolean);

  before(async () => {
    state.work = makeTempFolder();
    state.design = makeDesignCopy();
    state.tmp = join(state.work.dir, 'tmp');
    mkdirSync(state.tmp);
    writeFileSync(join(state.work.dir, 'gitconfig'), '');
    state.env = {
      TMP: state.tmp, TEMP: state.tmp, TMPDIR: state.tmp,
      GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
      // no helper, no window and no proxy of the machine
      GIT_CONFIG_GLOBAL: join(state.work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', SSH_ASKPASS: '', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1',
    };
    state.git = makeGit(state.env);
    const repositories = join(state.work.dir, 'served');
    state.bare = join(repositories, 'devs.git');
    mkdirSync(state.bare, { recursive: true });
    state.git(state.bare, 'init', '--bare', '--quiet', '-b', 'main');
    const seed = join(state.work.dir, 'seed');
    mkdirSync(seed);
    state.git(seed, 'init', '--quiet', '-b', 'main');
    writeFileSync(join(seed, 'README.md'), 'devs\n');
    state.git(seed, 'add', '-A');
    state.git(seed, 'commit', '--quiet', '-m', 'first');
    state.git(seed, 'push', '--quiet', state.bare, 'main');

    state.server = createServer((request, response) => {
      const signedIn = request.headers.authorization === header(TOKEN);
      state.log.push({ method: request.method, url: request.url, authorization: request.headers.authorization });
      if (!signedIn) {
        request.resume();
        response.writeHead(401, { 'www-authenticate': 'Basic realm="devs"' }).end();
        return;
      }
      backend(repositories, state.env, request, response);
    });
    await new Promise<void>((done) => state.server.listen(0, '127.0.0.1', done));
    // a server that listens on a TCP port has an address object
    state.origin = `http://127.0.0.1:${(state.server.address() as AddressInfo).port}`;
    state.url = `${state.origin}/devs.git`;
    const config: DesignConfig = JSON.parse(readFileSync(join(state.design.dir, 'design.json'), 'utf8'));
    config.delivery = { repository: state.url, base: 'main', folder: 'design' };
    writeFileSync(join(state.design.dir, 'design.json'), `${JSON.stringify(config, null, 2)}\n`);
    // a private file among those of the part, which must stay here
    writeFileSync(join(state.design.dir, 'ui', '.dezaign-notes'), WRONG);
  });
  after(async () => {
    state.server.closeAllConnections();
    await new Promise((done) => state.server.close(done));
    state.design.cleanup();
    state.work.cleanup();
  });

  test('with no file and no terminal it stops and says what to write: nothing is sent', async () => {
    const result = await deliver('ui', '--yes', '--no-pr');
    assert.deepEqual([result.status, result.stderr.split('\n')], [1, [
      `deliver: git could not sign in to ${state.origin}, and nobody can be asked here (no terminal, or --yes). Sign in with git, run npx dezaign deliver in a terminal without --yes, or write .dezaign-credentials next to design.json: { "${state.origin}": { "token": "…" } } or { "${state.origin}": { "username": "…", "password": "…" } }. Keep it out of git (.dezaign-* in .gitignore).`,
      'git said:',
      `fatal: could not read Username for '${state.origin}': terminal prompts disabled`,
      '',
    ]]);
    assert.deepEqual([branches(), state.log.filter((entry) => entry.authorization !== undefined), readdirSync(state.tmp)], [[], [], []]);
  });

  test('a saved token the server refuses is said, without it: nothing is sent', async () => {
    save(WRONG);
    state.log.length = 0;
    const result = await deliver('ui', '--yes', '--no-pr');
    assert.deepEqual([result.status, result.stderr.split('\n')[0]], [1, `deliver: ${state.origin} refused what .dezaign-credentials holds for it:`]);
    assert.match(result.stderr, new RegExp(`fatal: Authentication failed for '${state.url}/?'`));
    assertNoSecret(result.stdout + result.stderr, 'what is said');
    assert.equal(state.log.some((entry) => entry.authorization === header(WRONG)), true);
    assert.deepEqual([branches(), readdirSync(state.tmp)], [[], []]);
  });

  test('the saved token delivers: the branch is pushed, and no secret is anywhere else', async () => {
    save(TOKEN);
    state.log.length = 0;
    const result = await deliver('ui', '--yes', '--no-pr');
    assert.deepEqual([result.status, result.stderr], [0, '']);
    const [branch, ...others] = branches();
    assert.deepEqual([others, result.stdout.split('\n').slice(-2)], [[], [`Branch ${branch} sent to ${state.url} (no pull request, as asked).`, '']]);
    assert.equal(state.log.some((entry) => entry.method === 'POST' && entry.url === '/devs.git/git-receive-pack' && entry.authorization === header(TOKEN)), true);
    assertNoSecret(state.log.map((entry) => entry.url).join('\n'), 'an address asked of the server');
    assertNoSecret(result.stdout + result.stderr, 'what is said');

    // the run said the branch it sent, asserted above
    const pushed = state.git(state.bare, 'ls-tree', '-r', '--name-only', branch!).split('\n');
    assert.equal(pushed.includes('design/content/design.json'), true);
    assert.deepEqual(pushed.filter((path) => path.split('/').some((name) => name.startsWith('.dezaign-'))), []);
    assertNoSecret(state.git(state.bare, 'log', '--all', '-p'), 'what was pushed');

    assert.deepEqual(readdirSync(state.tmp), []);
    for (const path of listFiles(state.design.dir)) {
      // splitting a text gives at least one part
      if (path.split('/').at(-1)!.startsWith('.dezaign-')) continue;
      assertNoSecret(readFileSync(join(state.design.dir, path), 'utf8'), path);
    }
    assert.equal(readFileSync(credentials(), 'utf8'), JSON.stringify({ [state.origin]: { token: TOKEN } }));
    rmSync(credentials());
  });
});
