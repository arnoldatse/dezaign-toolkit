// The Output port (app/ports.mjs) on the console. It writes through a Console, which ignores the errors of its
// stream as console.log does: a reader that closes early (`comments all | head -1`) does not stop the command.
import { Console } from 'node:console';

/** @implements {import('../../app/ports.mjs').Output} */
export class ConsoleOutput {
  /** @param {NodeJS.WritableStream} [stream] */
  constructor(stream = process.stdout) {
    this.console = new Console({ stdout: stream });
  }

  write(text) {
    this.console.log('%s', text);
  }
}
