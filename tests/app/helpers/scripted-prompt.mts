// The fake of the Prompt port (toolkit/tools/app/ports.mts) and of the Output port: a prompt that answers from a list, and an output
// that keeps what was written. A prompt that is not interactive must never be asked (the port: a command reads `interactive` first), so
// the fake throws when it is; when the answers are used up it answers '' like an input that ended.
import type { Output, Prompt } from '../../../dist/toolkit/tools/app/ports.mjs';

export class ScriptedPrompt implements Prompt {
  answers: string[];
  interactive: boolean;
  /** the questions, exactly as written to the prompt */
  questions: string[];
  /** the questions whose answer must not be shown */
  secrets: string[];

  constructor(answers: readonly string[] = [], interactive: boolean = true) {
    this.answers = [...answers];
    this.interactive = interactive;
    this.questions = [];
    this.secrets = [];
  }

  /** a secret: recorded and answered as a question; `secrets` keeps which questions were asked this way */
  async askSecret(question: string) {
    this.secrets.push(question);
    return this.ask(question);
  }

  async ask(question: string) {
    if (!this.interactive) throw new Error(`Prompt: asked while not interactive: ${question}`);
    this.questions.push(question);
    return this.answers.shift() ?? '';
  }
}

export class RecordingOutput implements Output {
  /** the texts written, in order */
  lines: string[];

  constructor() {
    this.lines = [];
  }

  write(text: string) {
    this.lines.push(text);
  }
}
