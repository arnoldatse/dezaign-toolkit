// The fake of the Prompt port (toolkit/tools/app/ports.mjs) and of the Output port: a prompt that answers from a list, and an output
// that keeps what was written. A prompt that is not interactive must never be asked (the port: a command reads `interactive` first), so
// the fake throws when it is; when the answers are used up it answers '' like an input that ended.

export class ScriptedPrompt {
  /** @param {string[]} answers @param {boolean} [interactive] */
  constructor(answers = [], interactive = true) {
    this.answers = [...answers];
    this.interactive = interactive;
    /** @type {string[]} the questions, exactly as written to the prompt */
    this.questions = [];
  }

  async ask(question) {
    if (!this.interactive) throw new Error(`Prompt: asked while not interactive: ${question}`);
    this.questions.push(question);
    return this.answers.shift() ?? '';
  }
}

export class RecordingOutput {
  constructor() {
    /** @type {string[]} the texts written, in order */
    this.lines = [];
  }

  write(text) {
    this.lines.push(text);
  }
}
