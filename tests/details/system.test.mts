// The small adapters: the clock, the console output, the terminal prompt, the file times and the temporary folders; and the
// contracts of their ports, run against the fake and the adapter (CR-16). The scripted fake of the process runner is in
// process-runner.test.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { MemoryFileTimes } from '../app/helpers/memory-file-times.mts';
import { MemoryTempFolders } from '../app/helpers/memory-project-files.mts';
import { RecordingOutput, ScriptedPrompt } from '../app/helpers/scripted-prompt.mts';
import { FsFileTimes } from '../../dist/toolkit/tools/details/fs/file-times.mjs';
import { FsTempFolders } from '../../dist/toolkit/tools/details/fs/temp-folders.mjs';
import { SystemClock } from '../../dist/toolkit/tools/details/system/clock.mjs';
import { ConsoleOutput } from '../../dist/toolkit/tools/details/system/output.mjs';
import { TerminalPrompt } from '../../dist/toolkit/tools/details/system/prompt.mjs';
import type { FileTimes, Prompt, TempFolders } from '../../dist/toolkit/tools/app/ports.mjs';

/** A stream with the members of a terminal that the prompt reads, which a test sets. */
type Terminal = PassThrough & { isTTY?: boolean; setRawMode?: (on: boolean) => unknown };

const collected = () => {
  const stream = new PassThrough() as Terminal;
  let text = '';
  stream.on('data', (chunk) => { text += chunk; });
  return { stream, text: () => text };
};

describe('the clock', () => {
  test('today is the UTC day of now', () => {
    const clock = new SystemClock(() => Date.UTC(2031, 2, 4, 23, 59, 59, 999));
    assert.deepEqual([clock.now(), clock.today()], [1930435199999, '2031-03-04']);
  });

  test('without a time of its own it is the system clock', () => {
    const before = Date.now();
    const clock = new SystemClock();
    const now = clock.now();
    assert.equal(now >= before && now <= Date.now(), true);
    assert.match(clock.today(), /^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('the output', () => {
  test('writes each text with a newline', () => {
    const out = collected();
    const output = new ConsoleOutput(out.stream);
    output.write('one');
    output.write('two\nlines %s');
    assert.equal(out.text(), 'one\ntwo\nlines %s\n');
  });

  test('a reader that closed early does not raise, as with console.log', async () => {
    const closed = new Writable({ write: (_chunk, _encoding, done) => done(Object.assign(new Error('broken pipe'), { code: 'EPIPE' })) });
    const output = new ConsoleOutput(closed);
    output.write('one');
    output.write('two');
    await new Promise((resolve) => setImmediate(resolve));
  });
});

describe('the prompt', () => {
  const terminal = (tty = true) => {
    const input = new PassThrough() as Terminal;
    input.isTTY = tty;
    const out = collected();
    let interrupts = 0;
    return { input, out, prompt: new TerminalPrompt({ input, output: out.stream, interrupt: () => { interrupts += 1; } }), interrupts: () => interrupts };
  };

  test('is interactive only on a terminal', () => {
    assert.equal(terminal(true).prompt.interactive, true);
    assert.equal(terminal(false).prompt.interactive, false);
  });

  test('writes the question as given and resolves the line without its newline', async () => {
    const { input, out, prompt } = terminal();
    const answer = prompt.ask('Go on? [y/N] ');
    input.write('yes\n');
    assert.equal(await answer, 'yes');
    assert.equal(out.text(), 'Go on? [y/N] ');
  });

  test('an input that ends with no answer resolves ""', async () => {
    const { input, prompt } = terminal();
    const answer = prompt.ask('? ');
    input.end();
    assert.equal(await answer, '');
  });

  test('a secret: the question and a newline are written, nothing of what is typed', async () => {
    const { input, out, prompt } = terminal();
    const answer = prompt.askSecret('Token (not shown): ');
    // typed key by key, with a correction
    for (const key of ['s', 'e', 'c', 'x', '\x7f', 'r', 'e', 't', '\r']) input.write(key);
    assert.equal(await answer, 'secret');
    assert.equal(out.text(), 'Token (not shown): \n');
  });

  test('a secret asked after a question and before another: each gets its own line', async () => {
    const { input, out, prompt } = terminal();
    const user = prompt.ask('User name: ');
    input.write('someone\n');
    assert.equal(await user, 'someone');
    const secret = prompt.askSecret('Password (not shown): ');
    input.write('pw %/@é\r\n');
    assert.equal(await secret, 'pw %/@é');
    const next = prompt.ask('Go on? ');
    input.write('y\n');
    assert.equal(await next, 'y');
    assert.equal(out.text(), 'User name: Password (not shown): \nGo on? ');
  });

  test('a secret on a real terminal: raw while it is typed, then given back', async () => {
    const { input, prompt } = terminal();
    const modes: boolean[] = [];
    input.setRawMode = (on) => { modes.push(on); return input; };
    const answer = prompt.askSecret('? ');
    assert.deepEqual(modes, [true]);
    input.write('s\r');
    assert.equal(await answer, 's');
    assert.deepEqual(modes, [true, false]);
  });

  test('an input that ends before a secret resolves ""', async () => {
    const { input, out, prompt } = terminal();
    const answer = prompt.askSecret('? ');
    input.end();
    assert.equal(await answer, '');
    assert.equal(out.text(), '? \n');
  });

  test('Ctrl-C while a secret is typed calls the interrupt once and shows nothing typed', async () => {
    const { input, out, prompt, interrupts } = terminal();
    const answer = prompt.askSecret('? ');
    input.write('abc');
    input.write('\u0003');
    assert.equal(await answer, '');
    assert.equal(interrupts(), 1);
    assert.equal(out.text(), '? \n');
  });

  test('Ctrl-C calls the interrupt once', async () => {
    const input = new PassThrough() as Terminal;
    input.isTTY = true;
    input.setRawMode = () => input;
    const out = collected();
    out.stream.isTTY = true;
    let interrupts = 0;
    const prompt = new TerminalPrompt({ input, output: out.stream, interrupt: () => { interrupts += 1; } });
    const answer = prompt.ask('? ');
    input.write('\u0003');
    assert.equal(await answer, '');
    assert.equal(interrupts, 1);
  });

  test('without an interrupt of its own, Ctrl-C stops the program with 130 and no answer', () => {
    const adapter = new URL('../../dist/toolkit/tools/details/system/prompt.mjs', import.meta.url).href;
    const code = `import { PassThrough } from 'node:stream';
import { TerminalPrompt } from ${JSON.stringify(adapter)};
const input = new PassThrough();
input.isTTY = true;
input.setRawMode = () => input;
const output = new PassThrough();
output.isTTY = true;
output.resume();
const answer = new TerminalPrompt({ input, output }).ask('? ');
input.write('\\u0003');
await answer;
process.stdout.write('answered');`;
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
    assert.deepEqual([run.status, run.stdout, run.stderr], [130, '', '']);
  });
});

describe('the file times', () => {
  test('the time of a file in milliseconds, null for what is not a file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dezaign-times-'));
    try {
      writeFileSync(join(dir, 'a'), 'x');
      utimesSync(join(dir, 'a'), new Date('2030-05-06T07:08:09.000Z'), new Date('2030-05-06T07:08:09.000Z'));
      const times = new FsFileTimes(dir);
      assert.equal(await times.modifiedAt('a'), statSync(join(dir, 'a')).mtimeMs);
      assert.equal(await times.modifiedAt('a'), 1904281689000);
      assert.deepEqual([await times.modifiedAt(''), await times.modifiedAt('nope'), await times.modifiedAt('a/x')], [null, null, null]);
      await assert.rejects(times.modifiedAt('../a'), { message: 'Path not allowed: ../a' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// -- the contracts
const NOON = 1904281689000;
const TIMES: [string, () => { times: FileTimes; cleanup: () => void }][] = [
  ['the fake FileTimes', () => ({ times: new MemoryFileTimes({ a: NOON }), cleanup: () => {} })],
  ['the adapter FsFileTimes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dezaign-times-'));
    writeFileSync(join(dir, 'a'), 'x');
    mkdirSync(join(dir, 'sub'));
    utimesSync(join(dir, 'a'), new Date(NOON), new Date(NOON));
    return { times: new FsFileTimes(dir), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
  }],
];
for (const [name, make] of TIMES) {
  test(`${name}: the time of a file, null without one, a refused path`, async () => {
    const made = make();
    try {
      assert.deepEqual([await made.times.modifiedAt('a'), await made.times.modifiedAt('nope'), await made.times.modifiedAt('sub'), await made.times.modifiedAt('a/x')], [NOON, null, null, null]);
      await assert.rejects(made.times.modifiedAt('../a'), { message: 'Path not allowed: ../a' });
    } finally {
      made.cleanup();
    }
  });
}

test('the adapter FsFileTimes: another error than "nothing there" rejects', async () => {
  await assert.rejects(new FsFileTimes(tmpdir()).modifiedAt('a\u0000b'), { code: 'ERR_INVALID_ARG_VALUE' });
});

for (const [name, make] of [['the fake TempFolders', () => new MemoryTempFolders()], ['the adapter FsTempFolders', () => new FsTempFolders()]] satisfies [string, () => TempFolders][]) {
  test(`${name}: a new empty folder per call, written and read, removed twice without error`, async () => {
    const temp = make();
    const [one, two] = [await temp.make('dezaign-unit-'), await temp.make('dezaign-unit-')];
    try {
      assert.deepEqual([await one.files.list(''), await two.files.list('')], [[], []]);
      assert.notEqual(one.files.locate(''), two.files.locate(''));
      assert.match(basename(one.files.locate('')), /^dezaign-unit-/);
      await one.files.write('a', 'z');
      assert.deepEqual([await one.files.read('a'), await two.files.read('a')], ['z', null]);
    } finally {
      await one.remove();
      await one.remove();
      await two.remove();
    }
  });
}

const promptOf = (lines: string) => {
  const input = new PassThrough();
  input.end(lines);
  return new TerminalPrompt({ input, output: collected().stream });
};
for (const [name, make] of [['the fake Prompt', (answer) => new ScriptedPrompt(answer)], ['the adapter TerminalPrompt', (answer) => promptOf(answer.map((line) => `${line}\n`).join(''))]] satisfies [string, (answers: string[]) => Prompt][]) {
  test(`${name}: a line without its newline, "" when nothing is left, interactive is a boolean`, async () => {
    assert.equal(await make(['yes']).ask('? '), 'yes');
    assert.equal(await make([]).ask('? '), '');
    assert.equal(typeof make([]).interactive, 'boolean');
  });

  test(`${name}: a secret is a line like another, "" when nothing is left`, async () => {
    assert.equal(await make(['s3cret']).askSecret('? '), 's3cret');
    assert.equal(await make([]).askSecret('? '), '');
  });
}

test('the output, fake and adapter: the texts in the order they were written', () => {
  const out = collected();
  const [fake, adapter] = [new RecordingOutput(), new ConsoleOutput(out.stream)];
  for (const output of [fake, adapter]) {
    output.write('one');
    output.write('two');
  }
  assert.deepEqual(fake.lines, ['one', 'two']);
  assert.equal(out.text(), 'one\ntwo\n');
});

describe('the temporary folders', () => {
  test('makes a new empty folder per call, removed with everything in it, twice without error', async () => {
    const temp = new FsTempFolders();
    const one = await temp.make('dezaign-unit-');
    const two = await temp.make('dezaign-unit-');
    try {
      const folder = one.files.locate('');
      assert.equal(basename(folder).startsWith('dezaign-unit-'), true);
      assert.notEqual(folder, two.files.locate(''));
      await one.files.makeFolder('x');
      await one.files.write('x/y', 'z');
      await one.remove();
      await one.remove();
      assert.equal(existsSync(folder), false);
      assert.deepEqual(await two.files.list(''), []);
    } finally {
      await two.remove();
    }
  });
});
