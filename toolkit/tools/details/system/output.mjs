// The Output port (app/ports.mjs) on the console.
/** @implements {import('../../app/ports.mjs').Output} */
export class ConsoleOutput {
  /** @param {NodeJS.WritableStream} [stream] */
  constructor(stream = process.stdout) {
    this.stream = stream;
  }

  write(text) {
    this.stream.write(`${text}\n`);
  }
}
