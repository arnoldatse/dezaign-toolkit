// The Prompt port (app/ports.mts) on the terminal. An input that ends with no answer (Ctrl-D) answers ''; Ctrl-C stops the
// command, as it did in 0.1.x, and is never taken for an empty answer (an empty answer takes the default of a question).
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import type { ReadLineOptions } from 'node:readline';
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
    return this.#line(question, { input: this.input, output: this.output });
  }

  // readline writes what is typed to its output: one that drops everything, so the question is written here. `terminal`: the
  // input is read key by key, so the terminal does not echo it either. No history: the secret is not kept
  async askSecret(question: string): Promise<string> {
    this.output.write(question);
    const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
    const answer = await this.#line('', { input: this.input, output: hidden, terminal: true, historySize: 0 });
    // the Enter that was typed is not shown either
    this.output.write('\n');
    return answer;
  }

  #line(question: string, options: ReadLineOptions): Promise<string> {
    return new Promise((done) => {
      const lines = createInterface(options);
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
