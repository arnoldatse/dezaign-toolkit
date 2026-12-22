// The fake of the ProcessRunner port (toolkit/tools/app/ports.mjs): it records every call and answers from a script. The port promises an
// array of arguments, never a shell string, and the fake refuses anything else. A call the script does not know is a defect of the
// test (it throws), and a program that "is not installed" answers like the port says: status null and the reason in `error`.
// The contract of the port that the fake does not enforce, and the adapter of unit 3a must (the plan lists its contract suite): without `show`
// the program's standard input is empty and closed; with `show` the terminal is inherited; stdout and stderr are bounded (an overflow
// is status null and an `error`); there is no timeout, on purpose.

/** The answer of a program that is not installed (the port: status null, error says why). */
export const notInstalled = (command) => ({ status: null, stdout: '', stderr: '', error: `spawn ${command} ENOENT` });

/** @typedef {{ status?: number | null, stdout?: string, stderr?: string, error?: string }} Answer */
/**
 * @param {(call: { command: string, args: string[], cwd?: string, show?: boolean }, index: number) => Promise<Answer | undefined> | Answer | undefined} script
 *   the answer of each call (the call's index counts from 0); a missing field is '' (status 0 when only the texts are given)
 */
export class FakeProcessRunner {
  constructor(script) {
    this.script = script;
    /** @type {{ command: string, args: string[], cwd?: string, show?: boolean }[]} the calls, in order */
    this.calls = [];
  }

  async run(command, args, options = {}) {
    if (typeof command !== 'string' || !Array.isArray(args) || args.some((arg) => typeof arg !== 'string')) throw new TypeError('ProcessRunner: a program and an array of text arguments, never a shell string');
    const call = { command, args, ...options };
    this.calls.push(call);
    const answer = await this.script(call, this.calls.length - 1);
    if (!answer) throw new Error(`FakeProcessRunner: no answer for ${command} ${args.join(' ')}`);
    return { status: 0, stdout: '', stderr: '', ...answer };
  }
}
