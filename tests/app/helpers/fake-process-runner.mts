// The fake of the ProcessRunner port (toolkit/tools/app/ports.mts): it records every call and answers from a script. The port promises an
// array of arguments, never a shell string, and the fake refuses anything else. A call the script does not know is a defect of the
// test (it throws), and a program that "is not installed" answers like the port says: status null and the reason in `error`.
// The contract of the port that the fake does not enforce, and the adapter of unit 3a must (the plan lists its contract suite): without `show`
// the program's standard input is empty and closed; with `show` the terminal is inherited; stdout and stderr are bounded (an overflow
// is status null and an `error`); there is no timeout, on purpose.
import type { ProcessResult, ProcessRunner, RunOptions } from '../../../dist/toolkit/tools/app/ports.mjs';

/** The answer of a program that is not installed (the port: status null, error says why). */
export const notInstalled = (command: string) => ({ status: null, stdout: '', stderr: '', error: `spawn ${command} ENOENT` });

export type Answer = Partial<ProcessResult>;
export type RunCall = { command: string; args: string[] } & RunOptions;
/** The answer of each call (the call's index counts from 0); a missing field is '' (status 0 when only the texts are given). */
export type Script = (call: RunCall, index: number) => Promise<Answer | undefined> | Answer | undefined;

export class FakeProcessRunner implements ProcessRunner {
  script: Script;
  /** the calls, in order */
  calls: RunCall[];

  constructor(script: Script) {
    this.script = script;
    this.calls = [];
  }

  async run(command: string, args: string[], options: RunOptions = {}) {
    if (typeof command !== 'string' || !Array.isArray(args) || args.some((arg) => typeof arg !== 'string')) throw new TypeError('ProcessRunner: a program and an array of text arguments, never a shell string');
    const call = { command, args, ...options };
    this.calls.push(call);
    const answer = await this.script(call, this.calls.length - 1);
    if (!answer) throw new Error(`FakeProcessRunner: no answer for ${command} ${args.join(' ')}`);
    return { status: 0, stdout: '', stderr: '', ...answer };
  }
}
