// The write of a file that exists (details/fs/replace-file.mts): a temporary file takes its name, or the file is written
// directly where replacing would change more than the content.
import test, { describe, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { replaceFile } from '../../dist/toolkit/tools/details/fs/replace-file.mjs';
import { FsDesignFiles } from '../../dist/toolkit/tools/details/fs/design-files.mjs';
import { isTemporaryName } from '../../dist/toolkit/tools/core/layout.mjs';
import { FsTempFolders } from '../../dist/toolkit/tools/details/fs/temp-folders.mjs';

const using = (body: (folder: string, file: string, context: TestContext) => unknown) => async (context: TestContext) => {
  const folder = mkdtempSync(join(tmpdir(), 'dezaign-replace-'));
  writeFileSync(join(folder, 'a.txt'), 'old');
  try {
    await body(folder, join(folder, 'a.txt'), context);
  } finally {
    chmodSync(folder, 0o755);
    chmodSync(join(folder, 'a.txt'), 0o666);
    rmSync(folder, { recursive: true, force: true });
  }
};
// a rename that fails with `code` the first `times` times; `calls` keeps what each was asked to rename
const failing = (code: string, times = Infinity) => {
  const calls: string[] = [];
  const renaming = async (from: string, to: string) => {
    calls.push(from);
    if (calls.length <= times) throw Object.assign(new Error(code), { code });
    await rename(from, to);
  };
  return { calls, renaming };
};
// the direct write, which keeps the names in the folder when it starts
const spied = (folder: string) => {
  const found: string[][] = [];
  return { found, writeDirect: (path: string, text: string) => {
    found.push(readdirSync(folder).sort());
    return writeFile(path, text, 'utf8');
  } };
};
const identity = (path: string) => statSync(path, { bigint: true }).ino;
const basenameOf = (path: string) => path.slice(path.lastIndexOf(sep) + 1);

describe('replacing a file', () => {
  test('a file that exists is replaced by another one, with its mode and no temporary file left', using(async (folder, file) => {
    chmodSync(file, 0o640);
    const [mode, before] = [statSync(file).mode, identity(file)];
    await new FsDesignFiles(folder).write('a.txt', 'né');
    assert.equal(readFileSync(file, 'utf8'), 'né');
    assert.notEqual(identity(file), before);
    assert.equal(statSync(file).mode, mode);
    assert.deepEqual(readdirSync(folder), ['a.txt']);
  }));

  test('the temporary file has a name the delivery leaves out', using(async (_folder, file) => {
    const { calls, renaming } = failing('EPERM');
    await replaceFile(file, 'new', { rename: renaming });
    // `!`: a replaced file was renamed once at least
    assert.deepEqual([isTemporaryName(basenameOf(calls[0]!)), isTemporaryName('a.txt')], [true, false]);
  }));

  test('a rename that stays refused falls back to the direct write, after some tries and without the temporary file', using(async (folder, file) => {
    for (const code of ['EPERM', 'EBUSY', 'EACCES']) {
      const { calls, renaming } = failing(code);
      const { found, writeDirect } = spied(folder);
      await replaceFile(file, code, { rename: renaming, writeDirect });
      assert.deepEqual([readFileSync(file, 'utf8'), calls.length, found, readdirSync(folder)], [code, 5, [['a.txt']], ['a.txt']], code);
    }
  }));

  test('an operation the file system has not falls back at once', using(async (folder, file) => {
    for (const code of ['EXDEV', 'ENOTSUP', 'ENOSYS', 'EINVAL', 'UNKNOWN']) {
      const { calls, renaming } = failing(code);
      await replaceFile(file, code, { rename: renaming });
      assert.deepEqual([readFileSync(file, 'utf8'), calls.length, readdirSync(folder)], [code, 1, ['a.txt']], code);
    }
  }));

  test('a rename refused for a moment is tried again and replaces the file', using(async (folder, file) => {
    const before = identity(file);
    const { calls, renaming } = failing('EBUSY', 2);
    await replaceFile(file, 'new', { rename: renaming });
    assert.deepEqual([readFileSync(file, 'utf8'), calls.length, readdirSync(folder)], ['new', 3, ['a.txt']]);
    assert.notEqual(identity(file), before);
  }));

  test('another failure is thrown and leaves the old content, with no temporary file', using(async (folder, file) => {
    for (const code of ['ENOSPC', 'EDQUOT', 'EIO']) {
      const { calls, renaming } = failing(code);
      await assert.rejects(replaceFile(file, 'new', { rename: renaming }), { code });
      assert.deepEqual([readFileSync(file, 'utf8'), calls.length, readdirSync(folder)], ['old', 1, ['a.txt']], code);
    }
  }));

  test('a folder that cannot be written to, with a file that can: written directly', { skip: process.platform === 'win32' && 'needs POSIX rights' }, using(async (folder, file, context) => {
    // `!`: the test is skipped on Windows, and POSIX has user ids
    if (process.getuid!() === 0) return context.skip('root writes in every folder');
    chmodSync(folder, 0o555);
    await replaceFile(file, 'new');
    assert.deepEqual([readFileSync(file, 'utf8'), readdirSync(folder)], ['new', ['a.txt']]);
  }));

  test('a file known under two names is written directly: both names keep the same content', using(async (folder, file) => {
    linkSync(file, join(folder, 'b.txt'));
    const { calls, renaming } = failing('EPERM', 0);
    await replaceFile(file, 'new', { rename: renaming });
    assert.deepEqual([readFileSync(join(folder, 'b.txt'), 'utf8'), identity(file) === identity(join(folder, 'b.txt')), calls], ['new', true, []]);
  }));

  test('a link to a file stays a link: the file it leads to is replaced', using(async (folder, file, context) => {
    mkdirSync(join(folder, 'sub'));
    try {
      symlinkSync(file, join(folder, 'sub', 'link.txt'), 'file');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') return context.skip('the system refuses to make a link to a file');
      throw error;
    }
    await new FsDesignFiles(folder).write('sub/link.txt', 'new');
    assert.deepEqual([lstatSync(join(folder, 'sub', 'link.txt')).isSymbolicLink(), readFileSync(file, 'utf8'), readdirSync(folder).sort(), readdirSync(join(folder, 'sub'))], [true, 'new', ['a.txt', 'sub'], ['link.txt']]);
  }));

  test('a read-only file is refused with the error of a write, and stays', using(async (folder, file, context) => {
    if (process.getuid?.() === 0) return context.skip('root writes whatever the mode says');
    chmodSync(file, 0o444);
    await assert.rejects(replaceFile(file, 'new'), // `!`: a refusal of the system has a code
    (error) => ['EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code!));
    assert.deepEqual([readFileSync(file, 'utf8'), readdirSync(folder)], ['old', ['a.txt']]);
  }));

  test('a new file is made; a folder and a missing folder give the errors of a write; none goes through a temporary file', using(async (folder) => {
    const { calls, renaming } = failing('EPERM', 0);
    const write = (path: string) => replaceFile(path, 'x', { rename: renaming });
    await write(join(folder, 'new.txt'));
    assert.equal(readFileSync(join(folder, 'new.txt'), 'utf8'), 'x');
    mkdirSync(join(folder, 'sub'));
    await assert.rejects(write(join(folder, 'sub')), { code: 'EISDIR' });
    await assert.rejects(write(join(folder, 'no', 'x.txt')), { code: 'ENOENT' });
    assert.deepEqual(calls, []);
  }));

  test('a name as long as the system takes is still replaced', using(async (folder) => {
    const name = `${'n'.repeat(251)}.txt`;
    writeFileSync(join(folder, name), 'old');
    const before = identity(join(folder, name));
    await replaceFile(join(folder, name), 'new');
    assert.deepEqual([readFileSync(join(folder, name), 'utf8'), readdirSync(folder).sort()], ['new', ['a.txt', name]]);
    assert.notEqual(identity(join(folder, name)), before);
  }));
});

describe('a temporary folder', () => {
  const made = async () => {
    const work = await new FsTempFolders().make('dezaign-held-');
    await work.files.makeFolder('a/b/c/d');
    await work.files.write('a/b/c/d/e.txt', 'x');
    return { work, folder: work.files.locate(''), deep: join(work.files.locate(''), 'a', 'b', 'c', 'd') };
  };
  // a program that runs in the folder for `milliseconds`: Windows refuses to remove it meanwhile, the other systems do not
  const holding = async (cwd: string, milliseconds: number) => {
    const child = spawn(process.execPath, ['-e', `console.log(1); setTimeout(() => {}, ${milliseconds})`], { cwd, stdio: ['ignore', 'pipe', 'ignore'] });
    await new Promise((done) => child.stdout.once('data', done));
    return () => new Promise<void>((done) => {
      if (child.exitCode !== null || child.signalCode !== null) return done();
      child.once('exit', done);
      child.kill();
    });
  };

  test('is removed with what it holds, also while another program holds a folder of it for a moment', async () => {
    const { work, folder, deep } = await made();
    const release = await holding(deep, 600);
    try {
      await work.remove();
      assert.equal(statSync(folder, { throwIfNoEntry: false }), undefined);
    } finally {
      await release();
    }
  });

  // the folder is held by a running program (Windows), or by a folder that cannot be written to (the others, but root).
  // The waits are recorded and run at once: each try takes time of its own, much more on a loaded machine, so the upper
  // bound only refuses a wait with no end. The program that holds the folder lives longer than that bound.
  test('that stays held is given up after 5 seconds of waits in all, with the error of the system', async (context) => {
    if (process.getuid?.() === 0) return context.skip('root removes from every folder');
    const { work, folder, deep } = await made();
    let release = async () => {};
    let restore = () => {};
    try {
      if (process.platform === 'win32') release = await holding(deep, 60000);
      else chmodSync(join(folder, 'a', 'b'), 0o555);
      const delays: number[] = [];
      const real = globalThis.setTimeout;
      const spy = context.mock.method(globalThis, 'setTimeout', (done: () => void, wait: number) => {
        delays.push(wait);
        return real(done, 0);
      });
      restore = () => spy.mock.restore();
      const start = performance.now();
      await assert.rejects(work.remove(), // `!`: a refusal of the system has a code
      (error) => ['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code!));
      const elapsed = performance.now() - start;
      assert.equal(delays.reduce((sum, wait) => sum + wait, 0), 5000);
      assert.equal(elapsed < 30000, true, `${elapsed} ms`);
    } finally {
      restore();
      await release();
      if (process.platform !== 'win32') chmodSync(join(folder, 'a', 'b'), 0o755);
      await work.remove();
    }
  });
});
