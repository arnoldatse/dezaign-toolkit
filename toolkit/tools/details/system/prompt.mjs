// The Prompt port (app/ports.mjs) on the terminal. An input that ends with no answer (Ctrl-D) answers ''; Ctrl-C stops the
// command, as it did in 0.1.x, and is never taken for an empty answer (an empty answer takes the default of a question).
import { createInterface } from 'node:readline';

const stop = () => process.exit(130);

/** @implements {import('../../app/ports.mjs').Prompt} */
export class TerminalPrompt {
  /**
   * @param {{ input?: NodeJS.ReadableStream & { isTTY?: boolean }, output?: NodeJS.WritableStream, interrupt?: () => void }} [streams]
   */
  constructor({ input = process.stdin, output = process.stdout, interrupt = stop } = {}) {
    this.input = input;
    this.output = output;
    this.interrupt = interrupt;
    this.interactive = Boolean(input.isTTY);
  }

  ask(question) {
    return new Promise((done) => {
      const lines = createInterface({ input: this.input, output: this.output });
      lines.on('SIGINT', () => {
        this.interrupt();
        lines.close();
      });
      lines.on('close', () => done(''));
      lines.question(question, (answer) => {
        done(answer);
        lines.close();
      });
    });
  }
}
