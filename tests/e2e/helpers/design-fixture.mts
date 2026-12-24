// Helpers of the end-to-end tests (development tool, not shipped): a throw-away copy of a design, the toolkit's server
// started on it as a real process, a small HTTP client and the command line run as a real process. Every test works on a
// copy in the system's temporary folder: content/ and design/ are never written.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request as httpRequest, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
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

/** origin: the Origin header (default the server's own origin, null for none). */
export type SendOptions = { headers?: Record<string, string>; body?: string | object | undefined; origin?: string | null };
/** data: the body read as JSON, undefined when it is none. */
export type HttpAnswer = { status: number; type: string | undefined; cache: string | undefined; text: string; data: unknown; buffer: Buffer };
export type Toolkit = {
  port: number;
  host: string;
  output: () => string;
  stop: () => Promise<void>;
  send: (method: string, path: string, options?: SendOptions) => Promise<HttpAnswer>;
};
/** How a program ended and what it said. */
export type CliResult = { status: number | null; stdout: string; stderr: string };

/**
 * A copy of a design folder (the example design by default) in a new temporary folder.
 * @param source the design folder to copy
 */
export function makeDesignCopy(source: string = EXAMPLE): { dir: string; cleanup: () => void } {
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
export const ensureFolder = (path: string) => mkdirSync(path, { recursive: true });

/** Every file under a folder, as sorted paths relative to it, with `/`. */
export function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).split('\\').join('/'))
    .sort();
}

/**
 * The environment of a child process: ours, without what changes the toolkit's behavior (PORT, NODE_OPTIONS, the design
 * folder, the version init writes, npm's dry-run and pr options) and without the inherited GIT_* variables (a test started by git, from a hook or a rebase, would otherwise work on
 * the real repository instead of its copy); then `extra`, as given.
 */
export function childEnvironment(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const dropped = ['PORT', 'NODE_OPTIONS', 'DEZAIGN_CONTENT', 'DEZAIGN_SPEC', 'NPM_CONFIG_DRY_RUN', 'NPM_CONFIG_PR'];
  // in any case: Windows reads a variable whatever the case of its name
  for (const name of Object.keys(env)) if (name.toUpperCase().startsWith('GIT_') || dropped.includes(name.toUpperCase().replace('NPM_CONFIG_DRY-RUN', 'NPM_CONFIG_DRY_RUN'))) delete env[name];
  return { ...env, ...extra };
}

export function freePort() {
  return new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      // a server that listens on a TCP port has an address object
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
}

/**
 * Starts `node dist/toolkit/tools/serve.mjs` on a design folder and waits until it answers.
 * @param dir the design folder (DEZAIGN_CONTENT)
 * @param options arguments: the command line after the script (default: --port <port>); env: more environment variables
 */
export async function startToolkit(dir: string, { port: asked, arguments: argumentsOf = (value) => ['--port', String(value)], env = {} }: { port?: number; arguments?: (port: number) => string[]; env?: Record<string, string> } = {}): Promise<Toolkit> {
  const port = asked ?? (await freePort());
  const child = spawn(process.execPath, [SERVE, ...argumentsOf(port)], { cwd: ROOT, env: childEnvironment({ ...env, DEZAIGN_CONTENT: dir }), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  await new Promise<void>((done, fail) => {
    const timer = setTimeout(() => { child.kill(); fail(new Error(`the server did not start: ${output}`)); }, 15000);
    child.once('exit', () => { clearTimeout(timer); fail(new Error(`the server stopped: ${output}`)); });
    child.stdout.on('data', () => { if (output.includes('Design served on')) { clearTimeout(timer); done(); } });
  });
  const host = `127.0.0.1:${port}`;
  return {
    port,
    host,
    output: () => output,
    stop: () => new Promise<void>((done) => {
      if (child.exitCode !== null) return done();
      child.once('exit', () => done());
      child.kill();
    }),
    send: (method, path, options) => send(port, method, path, options),
  };
}

/** One HTTP request to the local server, with full control of the headers (Origin, Host, content-type). */
export function send(port: number, method: string, path: string, { headers = {}, body, origin = `http://127.0.0.1:${port}` }: SendOptions = {}): Promise<HttpAnswer> {
  return new Promise<HttpAnswer>((done, fail) => {
    const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const all: Record<string, string | number> = { ...(origin === null ? {} : { origin }), ...(payload !== undefined ? { 'content-type': 'application/json' } : {}), ...headers };
    if (payload !== undefined) all['content-length'] = Buffer.byteLength(payload);
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers: all }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString('utf8');
        let data: unknown;
        try { data = JSON.parse(text); } catch { data = undefined; }
        // the response of a request always has a status
        done({ status: res.statusCode!, type: res.headers['content-type'], cache: res.headers['cache-control'], text, data, buffer });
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
 * @param options content: DEZAIGN_CONTENT
 */
export function runCli(args: string[], { content, cwd, env = {}, input }: { content?: string; cwd?: string; env?: Record<string, string>; input?: string } = {}): CliResult {
  const command = args[0] === '--content' ? args[2] : args[0];
  if (DESIGN_COMMANDS.includes(command as string) && !content && !cwd && !args.includes('--content')) throw new Error(`runCli(['${command}']) needs content or cwd: it would work on the design of this repository`);
  const temp = cwd ? null : makeTempFolder();
  try {
    const base = childEnvironment(env);
    if (content) base.DEZAIGN_CONTENT = content;
    // temp is null only when cwd is given
    const result = spawnSync(process.execPath, [BIN, ...args], { cwd: cwd ?? temp!.dir, env: base, encoding: 'utf8', input, timeout: 120000 });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  } finally {
    temp?.cleanup();
  }
}

/**
 * A function that runs a git command (for the delivery tests) with the given environment, and returns its trimmed stdout.
 * @param env added to ours
 */
export function makeGit(env: Record<string, string> = {}): (cwd: string, ...args: string[]) => string {
  return (cwd: string, ...args: string[]) => {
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
 * @param dir the design folder (DEZAIGN_CONTENT)
 */
export function runServe(dir: string, args: string[], env: Record<string, string> = {}): CliResult {
  const result = spawnSync(process.execPath, [SERVE, ...args], { cwd: ROOT, env: childEnvironment({ ...env, DEZAIGN_CONTENT: dir }), encoding: 'utf8', timeout: 20000 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
