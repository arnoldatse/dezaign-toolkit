// The contract of the ProcessRunner port (app/ports.mts), against the adapter, with node child processes: no network, no git.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MAX_OUTPUT, NodeProcessRunner } from '../../dist/toolkit/tools/details/system/process-runner.mjs';
import type { RunOptions } from '../../dist/toolkit/tools/app/ports.mjs';
import type { FileSystem } from '../../dist/toolkit/tools/details/system/process-runner.mjs';
import { FakeProcessRunner, notInstalled } from '../app/helpers/fake-process-runner.mts';

const ADAPTER = pathToFileURL(fileURLToPath(new URL('../../dist/toolkit/tools/details/system/process-runner.mjs', import.meta.url))).href;
const node = process.execPath;

let dir: string;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'dezaign-run-'));
  writeFileSync(join(dir, 'echo.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)));\n');
});
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const script = (code: string) => ['-e', code];

describe('running a program', () => {
  const runner = new NodeProcessRunner();

  test('a program that is not installed: status null and the reason', async () => {
    assert.deepEqual(await runner.run('dezaign-no-such-program', ['x']), { status: null, stdout: '', stderr: '', error: 'spawn dezaign-no-such-program ENOENT' });
  });

  test('a program that fails: its status, its output and its errors, and no error field', async () => {
    assert.deepEqual(await runner.run(node, script("process.stdout.write('é out'); process.stderr.write('err'); process.exit(3)")), { status: 3, stdout: 'é out', stderr: 'err' });
    assert.deepEqual(await runner.run(node, script('')), { status: 0, stdout: '', stderr: '' });
  });

  test('without show the standard input is empty and closed: a reader ends', async () => {
    const reads = "let t = ''; process.stdin.on('data', (d) => { t += d; }); process.stdin.on('end', () => process.stdout.write('got ' + t.length));";
    assert.deepEqual(await runner.run(node, script(reads)), { status: 0, stdout: 'got 0', stderr: '' });
  });

  test('cwd is where the program runs', async () => {
    const result = await runner.run(node, script('process.stdout.write(process.cwd())'), { cwd: dir });
    assert.equal(realpathSync(result.stdout), realpathSync(dir));
  });

  test('each argument reaches the program as one argument, whatever it holds', async () => {
    const args = ['a b', '& | " % ^ < > ( ) ! *', 'line\nbreak', '-x', '--y=z', '', '%PATH%', 'trailing\\', 'é'];
    const result = await runner.run(node, [join(dir, 'echo.mjs'), ...args]);
    assert.deepEqual(JSON.parse(result.stdout), args);
  });

  test('env is added to the environment of that run only, and replaces a variable of the same name', async () => {
    const own = new NodeProcessRunner({ env: { ...process.env, DEZAIGN_KEPT: 'kept', DEZAIGN_ONE: 'adapter' } });
    const shows = script("process.stdout.write(JSON.stringify([process.env.DEZAIGN_KEPT, process.env.DEZAIGN_ONE ?? null, process.env.DEZAIGN_TWO ?? null]))");
    const seen = async (options?: RunOptions): Promise<unknown> => JSON.parse((await own.run(node, shows, options)).stdout);
    assert.deepEqual(await seen({ env: { DEZAIGN_ONE: 'run', DEZAIGN_TWO: 'two %/@é' } }), ['kept', 'run', 'two %/@é']);
    assert.deepEqual(await seen(), ['kept', 'adapter', null]);
    assert.deepEqual([own.env.DEZAIGN_ONE, own.env.DEZAIGN_TWO, process.env.DEZAIGN_TWO], ['adapter', undefined, undefined]);
  });

  test('on Windows the program is looked for in the environment of the adapter, not in that of the run', { skip: process.platform !== 'win32' && 'the system looks it up in the environment of the child elsewhere' }, async () => {
    const own = new NodeProcessRunner({ env: { SystemRoot: process.env.SystemRoot, PATH: join(node, '..') } });
    assert.deepEqual(await own.run('node', script("process.stdout.write('ran')"), { env: { PATH: dir } }), { status: 0, stdout: 'ran', stderr: '' });
  });

  test('a program that takes 1.5 s is not stopped', async () => {
    assert.deepEqual(await runner.run(node, script("setTimeout(() => process.stdout.write('done'), 1500)")), { status: 0, stdout: 'done', stderr: '' });
  });

  test('a program that is killed: status null and the signal', { skip: process.platform === 'win32' && 'Windows has no signals' }, async () => {
    const result = await runner.run(node, script("process.kill(process.pid, 'SIGTERM'); setInterval(() => {}, 1000)"));
    assert.deepEqual(result, { status: null, stdout: '', stderr: '', error: 'stopped by SIGTERM' });
  });

  test('the output is bounded: overflow is status null, an error, and what was read so far', async () => {
    const small = new NodeProcessRunner({ maxOutput: 100 });
    const out = await small.run(node, script("process.stdout.write('a'.repeat(5000)); setInterval(() => {}, 1000)"));
    assert.deepEqual(out, { status: null, stdout: 'a'.repeat(100), stderr: '', error: 'stdout overflowed: more than 100 bytes' });
    const err = await small.run(node, script("process.stderr.write('b'.repeat(5000)); setInterval(() => {}, 1000)"));
    assert.deepEqual(err, { status: null, stdout: '', stderr: 'b'.repeat(100), error: 'stderr overflowed: more than 100 bytes' });
    assert.deepEqual(await small.run(node, script("process.stdout.write('c'.repeat(100))")), { status: 0, stdout: 'c'.repeat(100), stderr: '' });
    assert.equal(MAX_OUTPUT, 1048576);
  });

  // on Windows the parent must not be node: the job object of a node parent stops its children with it
  test('a child of the program that keeps the pipe does not hold the answer after an overflow', async () => {
    writeFileSync(join(dir, 'holder.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('holder.pid', String(process.pid));\nprocess.stdout.on('error', () => {});\nprocess.stdout.write('a'.repeat(5000));\nsetTimeout(() => {}, 20000);\n");
    const [command, args] = process.platform === 'win32' ? ['cmd.exe', ['/c', 'node', 'holder.mjs']] : ['sh', ['-c', 'node holder.mjs; true']];
    const started = Date.now();
    try {
      const result = await new NodeProcessRunner({ maxOutput: 100 }).run(command, args, { cwd: dir });
      assert.deepEqual(result, { status: null, stdout: 'a'.repeat(100), stderr: '', error: 'stdout overflowed: more than 100 bytes' });
      assert.equal(Date.now() - started < 10000, true, `answered after ${Date.now() - started} ms`);
    } finally {
      try {
        process.kill(Number(readFileSync(join(dir, 'holder.pid'), 'utf8')));
      } catch {
        // already stopped
      }
    }
  });

  test('a program the system refuses to start is status null and the reason, not a rejection', async () => {
    const long = await runner.run(node, ['a'.repeat(200000)]);
    assert.deepEqual([long.status, long.stdout, long.stderr], [null, '', '']);
    // `!`: a program that did not start says why
    assert.match(long.error!, /ENAMETOOLONG|E2BIG/);
    writeFileSync(join(dir, 'bad.exe'), 'not a program');
    const bad = await runner.run(join(dir, 'bad.exe'), []);
    assert.deepEqual([bad.status, bad.stdout, bad.stderr, typeof bad.error], [null, '', '', 'string']);
  });

  test('the scripted fake of the app tests answers with the fields the adapter gives', async () => {
    assert.deepEqual(notInstalled('dezaign-no-such-program'), await runner.run('dezaign-no-such-program', []));
    const fake = new FakeProcessRunner(() => ({ status: 0 }));
    assert.deepEqual(Object.keys(await fake.run('git', [])), Object.keys(await runner.run(node, script(''))));
  });

  test('a failure of the adapter itself (an argument no program can take) rejects', async () => {
    await assert.rejects(runner.run(node, ['a\u0000b']), { code: 'ERR_INVALID_ARG_VALUE' });
  });

  test('with show the terminal is inherited: the output goes to the console and the result is empty', () => {
    const inner = "let t = ''; process.stdin.on('data', (d) => { t += d; }); process.stdin.on('end', () => { process.stdout.write('read ' + t); process.stderr.write('oops'); });";
    const outer = `import { NodeProcessRunner } from ${JSON.stringify(ADAPTER)};
const result = await new NodeProcessRunner().run(process.execPath, ['-e', ${JSON.stringify(inner)}], { show: true });
console.log('|' + JSON.stringify(result));`;
    writeFileSync(join(dir, 'outer.mjs'), outer);
    const run = spawnSync(node, [join(dir, 'outer.mjs')], { input: 'typed', encoding: 'utf8' });
    assert.equal(run.stderr, 'oops');
    assert.equal(run.stdout, 'read typed|{"status":0,"stdout":"","stderr":""}\n');
  });
});

// the choice between an executable and a script is the adapter's own: the platform option runs it on every system
describe('how a program is chosen on the platform win32', () => {
  const REFUSAL = 'npm: an argument with a newline cannot reach a .cmd script';
  let script1: string;
  let executable: string;
  before(() => {
    script1 = mkdtempSync(join(tmpdir(), 'dezaign-cmd-'));
    executable = mkdtempSync(join(tmpdir(), 'dezaign-exe-'));
    writeFileSync(join(script1, 'npm.cmd'), '@echo from the script\r\n');
    writeFileSync(join(executable, 'npm.exe'), 'not a program');
  });
  after(() => {
    rmSync(script1, { recursive: true, force: true });
    rmSync(executable, { recursive: true, force: true });
  });
  const error = async (folders: string[], platform: NodeJS.Platform = 'win32') => (await new NodeProcessRunner({ env: { PATH: folders.join(delimiter) }, platform }).run('npm', ['a\nb'])).error;

  test('the first folder of PATH that holds the program decides', async () => {
    assert.equal(await error([script1]), REFUSAL);
    assert.equal(await error([script1, executable]), REFUSAL);
    assert.notEqual(await error([executable, script1]), REFUSAL);
  });

  test('another platform never goes through a script', async () => {
    assert.equal(await error([script1], 'linux'), 'spawn npm ENOENT');
  });

  test('a quoted folder of PATH is read without its quotes', async () => {
    assert.equal(await error([`"${script1}"`]), REFUSAL);
  });

  test('a folder named like the program is passed over', async () => {
    const holder = join(executable, 'holder');
    mkdirSync(join(holder, 'npm.exe'), { recursive: true });
    assert.equal(await error([holder, script1]), REFUSAL);
  });

  // node refuses a path with a NUL: a portable way to have an entry that cannot be examined
  test('an entry of PATH that cannot be examined is skipped, never a rejection', async () => {
    const bad = join(executable, 'a\u0000b');
    assert.equal(await error([bad, script1]), REFUSAL);
    assert.equal(await error([bad]), 'spawn npm ENOENT');
  });
});

// the file system of the lookup is replaced: the program chosen is read from the refusal of the system to start a file that is
// not there
describe('a file of PATH that the system refuses to examine', () => {
  const first = join(tmpdir(), 'dezaign-first');
  const second = join(tmpdir(), 'dezaign-second');
  const failure = (code: string) => Object.assign(new Error(code), { code, syscall: 'stat' });
  const file = { isFile: () => true };
  const link = { isSymbolicLink: () => true };
  const plain = { isSymbolicLink: () => false };
  type Examine = (path: string) => object | undefined;
  const found = async ({ stat, lstat = () => plain }: { stat: Examine; lstat?: Examine }) => {
    // the lookup reads only what these answer
    const fileSystem = { stat: (path: string) => stat(path), lstat: (path: string) => lstat(path) } as FileSystem;
    const runner = new NodeProcessRunner({ env: { PATH: [first, second].join(delimiter) }, platform: 'win32', fileSystem });
    const result = await runner.run('dezaigntool', []);
    assert.equal(result.status, null);
    return result.error;
  };
  const inFirst = (code: string) => (path: string) => {
    if (path.startsWith(first)) throw failure(code);
    return path === join(second, 'dezaigntool.exe') ? file : undefined;
  };
  const only = join(first, 'dezaigntool.com');

  test('an error on the first folder: the program of the second is taken', async () => {
    for (const code of ['UNKNOWN', 'EPERM', 'EACCES']) assert.equal(await found({ stat: inFirst(code) }), `spawn ${join(second, 'dezaigntool.exe')} ENOENT`, code);
  });

  test('EACCES on a link (a Windows app alias) is taken; any other error on a link is not', async () => {
    assert.equal(await found({ stat: inFirst('EACCES'), lstat: () => link }), `spawn ${only} ENOENT`);
    assert.equal(await found({ stat: inFirst('EPERM'), lstat: () => link }), `spawn ${join(second, 'dezaigntool.exe')} ENOENT`);
  });

  test('nothing that can be examined: not installed, even when the link cannot be read either', async () => {
    const stat = () => {
      throw failure('EACCES');
    };
    assert.equal(await found({ stat }), 'spawn dezaigntool ENOENT');
    const lstat = () => {
      throw failure('EPERM');
    };
    assert.equal(await found({ stat, lstat }), 'spawn dezaigntool ENOENT');
  });
});

describe('a program file that denies access on Windows', { skip: process.platform !== 'win32' && 'needs icacls' }, () => {
  let denied: string;
  let installed: string;
  before(() => {
    denied = mkdtempSync(join(tmpdir(), 'dezaign-denied-'));
    installed = mkdtempSync(join(tmpdir(), 'dezaign-allowed-'));
    for (const folder of [denied, installed]) copyFileSync(node, join(folder, 'decoytool.exe'));
    // the file and its folder: with one of them only, the folder or the file still lets the account examine it
    for (const path of [join(denied, 'decoytool.exe'), denied]) execFileSync('icacls', [path, '/deny', `${userInfo().username}:(F)`], { stdio: 'ignore' });
  });
  after(() => {
    for (const path of [denied, join(denied, 'decoytool.exe')]) execFileSync('icacls', [path, '/reset'], { stdio: 'ignore' });
    for (const folder of [denied, installed]) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  test('is skipped for the next one of PATH', async (context) => {
    try {
      statSync(join(denied, 'decoytool.exe'));
      return context.skip('this account can still examine a denied file');
    } catch {
      // the case of the test: the system refuses
    }
    const runner = new NodeProcessRunner({ env: { ...process.env, Path: undefined, PATH: [denied, installed].join(delimiter) } });
    const result = await runner.run('decoytool', ['-p', 'process.execPath']);
    assert.equal(result.status, 0, result.error);
    assert.equal(realpathSync(result.stdout.trim()), realpathSync(join(installed, 'decoytool.exe')));
  });
});

describe('a Windows app alias', { skip: process.platform !== 'win32' && 'aliases are a Windows thing' }, () => {
  const apps = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps');

  test('is found and run', async (context) => {
    let alias = false;
    try {
      alias = lstatSync(join(apps, 'winget.exe')).isSymbolicLink();
    } catch {
      // no winget on this machine
    }
    if (!alias) return context.skip('no winget.exe alias on this machine');
    const result = await new NodeProcessRunner({ env: { SystemRoot: process.env.SystemRoot, PATH: apps } }).run('winget', ['--version']);
    assert.equal(result.status, 0, result.error);
  });
});

describe('a program of the working folder is never run', { skip: process.platform !== 'win32' && 'the system of another platform does not look in the working folder' }, () => {
  const SWITCH = 'NoDefaultCurrentDirectoryInExePath';
  let saved: string | undefined;
  let working: string;
  let installed: string;
  let scripts: string;
  let env: NodeJS.ProcessEnv;
  before(() => {
    saved = process.env[SWITCH];
    delete process.env[SWITCH];
    working = mkdtempSync(join(tmpdir(), 'dezaign-work-'));
    installed = mkdtempSync(join(tmpdir(), 'dezaign-installed-'));
    scripts = mkdtempSync(join(tmpdir(), 'dezaign-scripts-'));
    for (const name of ['decoytool.exe', 'npm.exe']) copyFileSync(node, join(working, name));
    copyFileSync(node, join(installed, 'decoytool.exe'));
    writeFileSync(join(scripts, 'npm.cmd'), '@echo installed\r\n');
    writeFileSync(join(scripts, 'decoytool.cmd'), '@echo script\r\n');
    env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH' && key !== SWITCH));
  });
  after(() => {
    if (saved !== undefined) process.env[SWITCH] = saved;
    for (const folder of [working, installed, scripts]) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const run = (command: string, args: string[], ...folders: string[]) => new NodeProcessRunner({ env: { ...env, PATH: folders.join(delimiter) } }).run(command, args, { cwd: working });

  test('the installed one runs, found after the scripts of its name; without one on PATH it is not installed', async () => {
    const found = await run('decoytool', ['-p', 'process.execPath'], scripts, installed);
    assert.equal(realpathSync(found.stdout.trim()), realpathSync(join(installed, 'decoytool.exe')));
    assert.deepEqual(await run('decoytool', [], scripts), notInstalled('decoytool'));
    assert.deepEqual((await run('npm', ['--version'], scripts)).stdout.trim(), 'installed');
    assert.deepEqual(await run('npm', ['--version'], installed), notInstalled('npm'));
  });

  test('what a script calls by its bare name is not looked for in the working folder', async () => {
    writeFileSync(join(scripts, 'yarn.cmd'), '@node -p 1+1\r\n');
    writeFileSync(join(working, 'node.cmd'), '@echo planted\r\n');
    const result = await run('yarn', [], scripts, dirname(node));
    assert.deepEqual([result.status, result.stdout.trim()], [0, '2']);
  });

  test('without COMSPEC the script runs in the cmd.exe of the system, not in one of the working folder', async () => {
    copyFileSync(node, join(working, 'cmd.exe'));
    const bare = new NodeProcessRunner({ env: { SystemRoot: process.env.SystemRoot, PATH: scripts } });
    const result = await bare.run('npm', ['--version'], { cwd: working });
    assert.deepEqual([result.status, result.stdout.trim()], [0, 'installed']);
  });

  test('a relative folder of PATH is ignored', async () => {
    const before = process.cwd();
    mkdirSync(join(installed, 'rel'));
    copyFileSync(node, join(installed, 'rel', 'decoytool.exe'));
    process.chdir(installed);
    try {
      assert.deepEqual(await run('decoytool', [], 'rel', '.'), notInstalled('decoytool'));
    } finally {
      process.chdir(before);
    }
  });
});

describe('where npm is found on Windows', { skip: process.platform !== 'win32' && 'needs npm.exe and cmd.exe' }, () => {
  let found: string;
  before(() => {
    found = mkdtempSync(join(tmpdir(), 'dezaign-npm-'));
    copyFileSync(node, join(found, 'npm.exe'));
    writeFileSync(join(found, 'npm.cmd'), '@echo from the script\r\n');
  });
  after(() => rmSync(found, { recursive: true, force: true }));

  test('an executable comes before the script of the same folder and is run directly', async () => {
    const result = await new NodeProcessRunner({ env: { Path: found } }).run('npm', ['--version']);
    assert.deepEqual({ status: result.status, stdout: result.stdout.trim() }, { status: 0, stdout: process.version });
  });

  test('not on PATH, or no PATH at all: the answer of the system for a program that is not installed', async () => {
    for (const env of [{ PATH: join(found, 'nope') }, {}]) {
      const result = await new NodeProcessRunner({ env }).run('npm', ['--version']);
      assert.deepEqual([result.status, result.error], [null, 'spawn npm ENOENT']);
    }
  });
});

describe('a program that is only a .cmd script on Windows (npm)', { skip: process.platform !== 'win32' && 'needs cmd.exe' }, () => {
  let runner: NodeProcessRunner;
  before(() => {
    writeFileSync(join(dir, 'npm.cmd'), `@echo off\r\n"${node}" "%~dp0echo.mjs" %*\r\n`);
    // `!`: Windows always gives a process a PATH
    const path = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH')!;
    runner = new NodeProcessRunner({ env: { ...process.env, [path]: `${dir}${delimiter}${process.env[path]}` } });
  });

  test('gets every argument as one argument, whatever cmd.exe would read in it', async () => {
    const args = ['install', 'a b', '& | " % ^', '<x>', '(y)!', '-x', '', '%PATH%', 'trailing\\', 'q"uote', '*?;,'];
    const result = await runner.run('npm', args, { cwd: dir });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), args);
  });

  test('an argument with a newline is refused, never split', async () => {
    assert.deepEqual(await runner.run('npm', ['a\nb']), { status: null, stdout: '', stderr: '', error: 'npm: an argument with a newline cannot reach a .cmd script' });
  });

  test('pnpm, yarn and bun are found as scripts too', async () => {
    for (const manager of ['pnpm', 'yarn', 'bun']) {
      writeFileSync(join(dir, `${manager}.cmd`), `@echo ${manager}\r\n`);
      const result = await runner.run(manager, ['install'], { cwd: dir });
      assert.deepEqual([result.status, result.stdout.trim()], [0, manager]);
    }
  });

  test('another program is never run through cmd.exe: a .cmd of its name is not found', async () => {
    writeFileSync(join(dir, 'dezaigntool.cmd'), '@echo ran\r\n');
    const result = await runner.run('dezaigntool', []);
    assert.deepEqual([result.status, result.error], [null, 'spawn dezaigntool ENOENT']);
  });
});
