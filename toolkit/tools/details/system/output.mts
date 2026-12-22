// The Output port (app/ports.mts) on the console. It writes through a Console, which ignores the errors of its
// stream as console.log does: a reader that closes early (`comments all | head -1`) does not stop the command.
import { Console } from 'node:console';
import type { Output } from '../../app/ports.mjs';

export class ConsoleOutput implements Output {
  readonly console: Console;

  constructor(stream: NodeJS.WritableStream = process.stdout) {
    this.console = new Console({ stdout: stream });
  }

  write(text: string): void {
    this.console.log('%s', text);
  }
}
