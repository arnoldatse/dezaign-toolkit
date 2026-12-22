// The ProcessRunner port (app/ports.mjs): a program and an array of arguments, run without a shell. On Windows the adapter finds
// the program itself, in the absolute folders of PATH (the system would look in the working folder first, so a git.exe of a cloned
// repository would run). One exception to "no shell": a program that exists only as a .cmd script (npm) needs cmd.exe, so the
// adapter escapes every argument for it. git, gh and glab are never run through cmd.exe: their titles and bodies hold the
// characters it reads.
import { spawn } from 'node:child_process';
import { lstatSync, statSync } from 'node:fs';
import { delimiter, extname, isAbsolute, join, normalize } from 'node:path';

/** The most bytes kept of each output stream (the default of `spawnSync`, which 0.1.x used). */
export const MAX_OUTPUT = 1024 * 1024;
const SCRIPT_PROGRAMS = ['npm'];
const SCRIPTS = ['.bat', '.cmd'];
const EXTENSIONS = ['.com', '.exe', ...SCRIPTS];
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

// cmd.exe reads the line once, then the script reads it again when it passes its arguments on: each argument is quoted for the
// program that gets it, then escaped twice for cmd.exe
function escapeArgument(argument) {
  const quoted = `"${argument.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`;
  return quoted.replace(CMD_META, '^$1').replace(CMD_META, '^$1');
}

/** The variable of an environment, whatever the case of its name (Windows says Path). */
const variable = (environment, name) => environment[Object.keys(environment).find((key) => key.toUpperCase() === name)];

const isScript = (path) => SCRIPTS.includes(extname(path).toLowerCase());

function isLink(path, lstat) {
  try {
    return lstat(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;
  } catch {
    return false;
  }
}

// Never throws: an entry of PATH that cannot be examined (a share out of reach, a file that denies access) is not there, and
// the search goes on. A Windows app alias (winget.exe) refuses `stat` with EACCES and is a link: the system starts it.
function isFile(path, { stat, lstat }) {
  try {
    return stat(path, { throwIfNoEntry: false })?.isFile() === true;
  } catch (error) {
    return error.code === 'EACCES' && isLink(path, lstat);
  }
}

/**
 * The file Windows runs for a bare name, looked for in the absolute folders of PATH only, or null. A .cmd or .bat script is
 * taken only when `scripts`; else the search goes on. A folder or a file that cannot be examined is skipped (see isFile).
 */
function programOnPath(name, environment, scripts, fileSystem) {
  const named = EXTENSIONS.includes(extname(name).toLowerCase()) ? [name] : EXTENSIONS.map((extension) => name + extension);
  const candidates = scripts ? named : named.filter((candidate) => !isScript(candidate));
  const folders = String(variable(environment, 'PATH') ?? '').split(delimiter).map((folder) => folder.replace(/^"(.*)"$/, '$1')).filter(isAbsolute);
  for (const folder of folders) {
    const found = candidates.map((candidate) => join(folder, candidate)).find((path) => isFile(path, fileSystem));
    if (found) return found;
  }
  return null;
}

const notStarted = (error) => ({ status: null, stdout: '', stderr: '', error });

/** @implements {import('../../app/ports.mjs').ProcessRunner} */
export class NodeProcessRunner {
  /**
   * `fileSystem` is how the lookup of Windows examines a file (the tests make it fail).
   * @param {{ env?: NodeJS.ProcessEnv, maxOutput?: number, platform?: NodeJS.Platform, fileSystem?: { stat: typeof statSync, lstat: typeof lstatSync } }} [options]
   */
  constructor({ env = process.env, maxOutput = MAX_OUTPUT, platform = process.platform, fileSystem = { stat: statSync, lstat: lstatSync } } = {}) {
    this.env = env;
    this.maxOutput = maxOutput;
    this.platform = platform;
    this.fileSystem = fileSystem;
  }

  async run(command, args, { cwd, show = false } = {}) {
    let program = command;
    // a command that already holds a path says where it is
    if (this.platform === 'win32' && !/[\\/]/.test(command)) {
      program = programOnPath(command, this.env, SCRIPT_PROGRAMS.includes(command), this.fileSystem);
      if (!program) return notStarted(`spawn ${command} ENOENT`);
    }
    const script = this.platform === 'win32' && SCRIPT_PROGRAMS.includes(command) && isScript(program);
    // cmd.exe cannot carry a newline: refused, never split
    if (script && args.some((argument) => /[\r\n]/.test(argument))) return notStarted(`${command}: an argument with a newline cannot reach a .cmd script`);
    const options = { cwd, env: this.env, stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'] };
    let child;
    try {
      child = script ? this.#startScript(program, args, options) : spawn(program, args, options);
    } catch (error) {
      // the system refused to start it (a command line too long, a file that is not a program); anything else is a defect
      if (!error.syscall) throw error;
      return notStarted(error.message);
    }
    return this.#wait(child);
  }

  #startScript(script, args, options) {
    const line = [normalize(script).replace(CMD_META, '^$1'), ...args.map(escapeArgument)].join(' ');
    const shell = variable(this.env, 'COMSPEC') ?? join(variable(this.env, 'SYSTEMROOT') ?? 'C:\\Windows', 'System32', 'cmd.exe');
    return spawn(shell, ['/d', '/s', '/c', `"${line}"`], { ...options, windowsVerbatimArguments: true });
  }

  #wait(child) {
    const streams = { stdout: [], stderr: [] };
    let failure;
    for (const [name, chunks] of Object.entries(streams)) {
      let size = 0;
      child[name]?.on('data', (chunk) => {
        if (failure) return;
        const room = this.maxOutput - size;
        size += chunk.length;
        if (room > 0) chunks.push(chunk.subarray(0, room));
        if (size > this.maxOutput) {
          failure = `${name} overflowed: more than ${this.maxOutput} bytes`;
          child.kill();
          // a child of the program may hold the pipes: closed here, so that the end of the program is the end of the run
          child.stdout.destroy();
          child.stderr.destroy();
        }
      });
    }
    return new Promise((done) => {
      const answer = (status, error) => done({
        status,
        stdout: Buffer.concat(streams.stdout).toString('utf8'),
        stderr: Buffer.concat(streams.stderr).toString('utf8'),
        ...(error ? { error } : {}),
      });
      child.once('error', (error) => answer(null, error.message));
      child.once('close', (status, signal) => {
        if (failure) answer(null, failure);
        else answer(status, status === null ? `stopped by ${signal}` : undefined);
      });
    });
  }
}
