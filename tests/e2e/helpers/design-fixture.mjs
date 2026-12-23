// Helpers of the end-to-end tests (development tool, not shipped): a throw-away copy of a design, the toolkit's server
// started on it as a real process, a small HTTP client and the command line run as a real process. Every test works on a
// copy in the system's temporary folder: content/ and design/ are never written.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request as httpRequest, createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
export const FIXTURES = join(ROOT, 'tests', 'fixtures', 'designs');
/** The example design as 0.1.x shipped it, in JavaScript and JSON: what the characterization tests run on. */
export const EXAMPLE = join(FIXTURES, 'example-js');
/** The example design as it ships now, typed. */
export const TYPED_EXAMPLE = join(ROOT, 'content');
/** The built package (npm run build): the tests run what ships. */
export const DIST = join(ROOT, 'dist');
const BIN = join(DIST, 'bin', 'dezaign.mjs');
const SERVE = join(DIST, 'toolkit', 'tools', 'serve.mjs');

/**
 * A copy of a design folder (the example design by default) in a new temporary folder.
 * @param {string} [source] the design folder to copy
 * @returns {{ dir: string, cleanup: () => void }}
 */
export function makeDesignCopy(source = EXAMPLE) {
  const base = mkdtempSync(join(tmpdir(), 'dezaign-e2e-'));
  const dir = join(base, 'content');
  cpSync(source, dir, { recursive: true, filter: (path) => !/[\\/]screenshots([\\/]|$)/.test(path) });
  return { dir, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

/** A new empty temporary folder. */
export function makeTempFolder() {
  const dir = mkdtempSync(join(tmpdir(), 'dezaign-e2e-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Creates a folder (and its parents). */
export const ensureFolder = (path) => mkdirSync(path, { recursive: true });

/**
 * Every file under a folder, as sorted paths relative to it, with `/`.
 * @param {string} dir
 * @returns {string[]}
 */
export function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).split('\\').join('/'))
    .sort();
}

/**
 * The environment of a child process: ours, without what changes the toolkit's behavior (PORT, NODE_OPTIONS, the design
 * folder, npm's dry-run and pr options) and without the inherited GIT_* variables (a test started by git, from a hook or a rebase, would otherwise work on
 * the real repository instead of its copy); then `extra`, as given.
 * @param {Record<string, string>} [extra]
 */
export function childEnvironment(extra = {}) {
  const env = { ...process.env };
  const dropped = ['PORT', 'NODE_OPTIONS', 'DEZAIGN_CONTENT', 'NPM_CONFIG_DRY_RUN', 'NPM_CONFIG_PR'];
  // in any case: Windows reads a variable whatever the case of its name
  for (const name of Object.keys(env)) if (name.toUpperCase().startsWith('GIT_') || dropped.includes(name.toUpperCase().replace('NPM_CONFIG_DRY-RUN', 'NPM_CONFIG_DRY_RUN'))) delete env[name];
  return { ...env, ...extra };
}

export function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
}

/**
 * Starts `node dist/toolkit/tools/serve.mjs` on a design folder and waits until it answers.
 * @param {string} dir the design folder (DEZAIGN_CONTENT)
 * @param {{ port?: number, arguments?: (port: number) => string[], env?: Record<string, string> }} [options] arguments: the
 *   command line after the script (default: --port <port>); env: more environment variables
 * @returns {Promise<{ port: number, host: string, output: () => string, stop: () => Promise<void>, send: Function }>}
 */
export async function startToolkit(dir, { port: asked, arguments: argumentsOf = (value) => ['--port', String(value)], env = {} } = {}) {
  const port = asked ?? (await freePort());
  const child = spawn(process.execPath, [SERVE, ...argumentsOf(port)], { cwd: ROOT, env: childEnvironment({ ...env, DEZAIGN_CONTENT: dir }), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  await new Promise((done, fail) => {
    const timer = setTimeout(() => { child.kill(); fail(new Error(`the server did not start: ${output}`)); }, 15000);
    child.once('exit', () => { clearTimeout(timer); fail(new Error(`the server stopped: ${output}`)); });
    child.stdout.on('data', () => { if (output.includes('Design served on')) { clearTimeout(timer); done(); } });
  });
  const host = `127.0.0.1:${port}`;
  return {
    port,
    host,
    output: () => output,
    stop: () => new Promise((done) => {
      if (child.exitCode !== null) return done();
      child.once('exit', () => done());
      child.kill();
    }),
    send: (method, path, options) => send(port, method, path, options),
  };
}

/**
 * One HTTP request to the local server, with full control of the headers (Origin, Host, content-type).
 * @param {number} port
 * @param {string} method
 * @param {string} path
 * @param {{ headers?: Record<string, string>, body?: string | object, json?: boolean, origin?: string | null, raw?: boolean }} [options]
 *   json (default true for a body object): sends application/json; origin: the Origin header (default the server's own
 *   origin, null for none)
 * @returns {Promise<{ status: number, type: string | undefined, cache: string | undefined, text: string, data: any, buffer: Buffer }>}
 */
export function send(port, method, path, { headers = {}, body, origin = `http://127.0.0.1:${port}` } = {}) {
  return new Promise((done, fail) => {
    const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const all = { ...(origin === null ? {} : { origin }), ...(payload !== undefined ? { 'content-type': 'application/json' } : {}), ...headers };
    if (payload !== undefined) all['content-length'] = Buffer.byteLength(payload);
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers: all }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString('utf8');
        let data;
        try { data = JSON.parse(text); } catch { data = undefined; }
        done({ status: res.statusCode, type: res.headers['content-type'], cache: res.headers['cache-control'], text, data, buffer });
      });
    });
    req.on('error', fail);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

const DESIGN_COMMANDS = ['serve', 'check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate'];

/**
 * Runs `node dist/bin/dezaign.mjs <args>` as a real process. Without a folder to work in (content, --content or cwd) a command
 * that reads or writes a design is refused: it would find the design of this repository; every other command runs in a
 * fresh temporary folder.
 * @param {string[]} args
 * @param {{ content?: string, cwd?: string, env?: Record<string, string>, input?: string }} [options] content: DEZAIGN_CONTENT
 * @returns {{ status: number | null, stdout: string, stderr: string }}
 */
export function runCli(args, { content, cwd, env = {}, input } = {}) {
  const command = args[0] === '--content' ? args[2] : args[0];
  if (DESIGN_COMMANDS.includes(command) && !content && !cwd && !args.includes('--content')) throw new Error(`runCli(['${command}']) needs content or cwd: it would work on the design of this repository`);
  const temp = cwd ? null : makeTempFolder();
  try {
    const base = childEnvironment(env);
    if (content) base.DEZAIGN_CONTENT = content;
    const result = spawnSync(process.execPath, [BIN, ...args], { cwd: cwd ?? temp.dir, env: base, encoding: 'utf8', input, timeout: 120000 });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  } finally {
    temp?.cleanup();
  }
}

/**
 * A function that runs a git command (for the delivery tests) with the given environment, and returns its trimmed stdout.
 * @param {Record<string, string>} [env] added to ours
 * @returns {(cwd: string, ...args: string[]) => string}
 */
export function makeGit(env = {}) {
  return (cwd, ...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: childEnvironment(env) });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  };
}

/** Whether git is installed. */
export const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8', env: childEnvironment() }).status === 0;
// the tests that need it are skipped without it, never in the CI
if (!hasGit && process.env.CI) throw new Error('the CI has no git');

/**
 * Runs `node dist/toolkit/tools/serve.mjs <args>` until it stops (a server that cannot start).
 * @param {string} dir the design folder (DEZAIGN_CONTENT)
 * @param {string[]} args
 * @param {Record<string, string>} [env]
 * @returns {{ status: number | null, stdout: string, stderr: string }}
 */
export function runServe(dir, args, env = {}) {
  const result = spawnSync(process.execPath, [SERVE, ...args], { cwd: ROOT, env: childEnvironment({ ...env, DEZAIGN_CONTENT: dir }), encoding: 'utf8', timeout: 20000 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
