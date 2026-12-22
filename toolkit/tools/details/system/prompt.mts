// The Prompt port (app/ports.mts) on the terminal. An input that ends with no answer (Ctrl-D) answers ''; Ctrl-C stops the
// command, as it did in 0.1.x, and is never taken for an empty answer (an empty answer takes the default of a question).
import { createInterface } from 'node:readline';
import type { Prompt } from '../../app/ports.mjs';

/** Where the questions are read and written, and what Ctrl-C does. */
export interface PromptStreams {
  input?: NodeJS.ReadableStream & { isTTY?: boolean };
  output?: NodeJS.WritableStream;
  interrupt?: () => void;
}

const stop = () => process.exit(130);

export class TerminalPrompt implements Prompt {
  readonly input: NodeJS.ReadableStream & { isTTY?: boolean };
  readonly output: NodeJS.WritableStream;
  readonly interrupt: () => void;
  readonly interactive: boolean;

  constructor({ input = process.stdin, output = process.stdout, interrupt = stop }: PromptStreams = {}) {
    this.input = input;
    this.output = output;
    this.interrupt = interrupt;
    this.interactive = Boolean(input.isTTY);
  }

  ask(question: string): Promise<string> {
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
