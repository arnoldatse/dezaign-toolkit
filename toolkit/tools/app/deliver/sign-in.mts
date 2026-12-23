// How a delivery signs in to a repository (DT-116): the credential saved for its address, else git's own sign-in, else a
// question. One object per run: it keeps the credentials for that run only, and no result it gives back holds one. The rules
// and every text are in core/credentials.mts.
import {
  ENGLISH_ENVIRONMENT, NETWORK_ENVIRONMENT, NOT_IGNORED_LINE, PASSWORD_QUESTION, SAVED_LINE, TOKEN_QUESTION, TRACKED_MESSAGE, TRACKED_PATHSPEC, USER_NAME_QUESTION,
  credentialOf, gitSaidLine, helperArguments, helperEnvironment, ignoreRuleAddedLine, isNoRepository, kindAnswer, needsSignIn, notCheckedLine, notSavedLine,
  saveQuestion, savedCredential, savedRefusedLine, signInOrigin, signInQuestion, withPrivateRule, withSavedCredential, withoutSecret,
} from '../../core/credentials.mjs';
import { isYesAnswer } from '../../core/delivery.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { credentialsTrackedError, signInNeededError, signInRefusedError, signInStoppedError } from './errors.mjs';
import type { Credential } from '../../core/credentials.mjs';
import type { Output, ProcessResult, ProcessRunner, ProjectFiles, Prompt } from '../ports.mjs';
import type { PrivateFiles } from './ports.mjs';

/** `design` and `privateFiles` are rooted at the design folder. */
export interface SignInPorts {
  design: ProjectFiles;
  privateFiles: PrivateFiles;
  runner: ProcessRunner;
  prompt: Prompt;
  output: Output;
}

/** A credential this run already holds for an origin, and whether the file keeps it. */
interface Known {
  credential: Credential;
  fromFile: boolean;
}

const IGNORE_FILE = '.gitignore';
// git check-ignore: 0 ignored, 1 not ignored
const IGNORED = 0;
const NOT_IGNORED = 1;

export class GitSignIn {
  readonly design: ProjectFiles;
  readonly privateFiles: PrivateFiles;
  readonly runner: ProcessRunner;
  readonly prompt: Prompt;
  readonly output: Output;
  /** the text of the credentials file, read at the first address that needs it (undefined before) */
  #file: string | null | undefined;
  /** by origin: what git took in this run */
  readonly #accepted = new Map<string, Known>();
  /** the addresses of the repositories a question was asked for: one question each */
  readonly #asked = new Set<string>();
  /** by origin: the credentials typed in this run that git took */
  readonly #toOffer = new Map<string, Credential>();

  constructor({ design, privateFiles, runner, prompt, output }: SignInPorts) {
    this.design = design;
    this.privateFiles = privateFiles;
    this.runner = runner;
    this.prompt = prompt;
    this.output = output;
  }

  /**
   * Runs a git command that reaches the repository (`clone.url`), signed in when it must be. Rejects when git cannot sign in;
   * any other failure is in the result.
   * @param mayAsk whether a question can be asked (a terminal, and no --yes)
   */
  async run(clone: { cwd: string; url: string }, command: string[], mayAsk: boolean): Promise<ProcessResult> {
    const origin = signInOrigin(clone.url);
    if (origin === null) return this.runner.run('git', command, { cwd: clone.cwd });
    const known = this.#accepted.get(origin) ?? (await this.#saved(origin));
    const first = await this.#attempt(origin, clone.cwd, command, known?.credential);
    if (!first.refused) {
      if (known && first.result.status === 0) this.#accepted.set(origin, known);
      return first.result;
    }
    // a credential typed for this repository and then refused stops the run, as one from the file when nobody can be asked
    if (!mayAsk || this.#asked.has(clone.url)) {
      if (!known) throw signInNeededError(origin, first.said);
      throw signInRefusedError(origin, known.credential, known.fromFile, first.said);
    }
    if (known?.fromFile) this.output.write(savedRefusedLine(origin));
    this.output.write(gitSaidLine(first.said));
    this.#asked.add(clone.url);
    const credential = await this.#ask(origin);
    const second = await this.#attempt(origin, clone.cwd, command, credential);
    if (second.refused) throw signInRefusedError(origin, credential, false, second.said);
    if (second.result.status === 0) {
      this.#accepted.set(origin, { credential, fromFile: false });
      this.#toOffer.set(origin, credential);
    }
    return second.result;
  }

  /**
   * Offers to save each credential typed in this run that git took. The delivery is done by then: a failure that saving may
   * meet is said, never thrown (core `notSavedLine`), and the next credential is offered.
   */
  async offerToSave(): Promise<void> {
    for (const [origin, credential] of this.#toOffer) {
      const git = await this.#tracking();
      if (git.tracked) return this.output.write(TRACKED_MESSAGE);
      if (git.unknown) return this.output.write(notCheckedLine(git.said));
      const at = { file: LAYOUT.credentials };
      try {
        await this.#offer(origin, credential, at);
      } catch (error) {
        const line = notSavedLine(at.file, error);
        if (line === null) throw error;
        this.output.write(line);
      }
    }
  }

  // `at.file`: the file being read or written, for the line of a failure
  async #offer(origin: string, credential: Credential, at: { file: string }) {
    const held = await this.design.readToEdit(LAYOUT.credentials);
    const replaces = held !== null && savedCredential(held, origin) !== null;
    if (isYesAnswer(await this.prompt.ask(saveQuestion(origin, this.design.locate(LAYOUT.credentials), replaces)))) await this.#save(origin, credential, at);
  }

  // one run of the command; `refused` is read on what git said as it is, what is given back holds no secret
  async #attempt(origin: string, cwd: string, command: string[], credential: Credential | undefined) {
    const raw = credential
      ? await this.runner.run('git', [...helperArguments(origin), ...command], { cwd, env: { ...NETWORK_ENVIRONMENT, ...helperEnvironment(credential) } })
      : await this.runner.run('git', command, { cwd, env: NETWORK_ENVIRONMENT });
    const clean = (text: string) => withoutSecret(text, credential ?? null);
    const result: ProcessResult = { ...raw, stdout: clean(raw.stdout), stderr: clean(raw.stderr) };
    return { result, said: result.stderr || result.stdout, refused: raw.status !== 0 && needsSignIn(raw.stderr || raw.stdout, origin) };
  }

  async #ask(origin: string): Promise<Credential> {
    const kind = kindAnswer(await this.prompt.ask(signInQuestion(origin)));
    if (!kind) throw signInStoppedError();
    const username = kind === 'password' ? await this.prompt.ask(USER_NAME_QUESTION) : '';
    const credential = credentialOf(kind, username, await this.prompt.askSecret(kind === 'token' ? TOKEN_QUESTION : PASSWORD_QUESTION));
    if (!credential) throw signInStoppedError();
    return credential;
  }

  async #saved(origin: string): Promise<Known | undefined> {
    if (this.#file === undefined) {
      const text = await this.design.readToEdit(LAYOUT.credentials);
      // a file git tracks is already in the history: it is not used (when git cannot tell, it is: it only goes to its origin)
      if (text !== null && (await this.#tracking()).tracked) throw credentialsTrackedError();
      this.#file = text;
    }
    const credential = this.#file === null ? null : savedCredential(this.#file, origin);
    return credential ? { credential, fromFile: true } : undefined;
  }

  // one of the two questions asked to git before a secret is used or saved; `none`: there is no repository here
  async #check(args: string[]) {
    const { status, stdout, stderr, error } = await this.runner.run('git', args, { cwd: this.design.locate(''), env: ENGLISH_ENVIRONMENT });
    return { status, stdout, said: stderr || (error ?? ''), none: isNoRepository(status, stderr) };
  }

  // any output: git tracks the file. `unknown`: git could not tell
  async #tracking() {
    const { status, stdout, said, none } = await this.#check(['ls-files', '--', TRACKED_PATHSPEC]);
    return { tracked: status === 0 && stdout.trim() !== '', unknown: status !== 0 && !none, said };
  }

  #ignoring() {
    return this.#check(['check-ignore', '--quiet', '--no-index', '--', LAYOUT.credentials]);
  }

  // nothing is saved in a file git would take: the rule is added in the design folder when it is missing, then asked again
  async #save(origin: string, credential: Credential, at: { file: string }) {
    const text = withSavedCredential(await this.design.readToEdit(LAYOUT.credentials), origin, credential);
    const first = await this.#ignoring();
    if (first.status !== IGNORED) {
      if (first.status !== NOT_IGNORED && !first.none) return this.output.write(notCheckedLine(first.said));
      at.file = IGNORE_FILE;
      await this.#addRule();
      at.file = LAYOUT.credentials;
      const second = await this.#ignoring();
      if (second.status === NOT_IGNORED) return this.output.write(NOT_IGNORED_LINE);
      if (second.status !== IGNORED && !second.none) return this.output.write(notCheckedLine(second.said));
    }
    await this.privateFiles.writePrivate(LAYOUT.credentials, text);
    this.output.write(SAVED_LINE);
  }

  async #addRule() {
    const rules = (await this.design.readToEdit(IGNORE_FILE)) ?? '';
    const added = withPrivateRule(rules);
    if (added === rules) return;
    await this.design.write(IGNORE_FILE, added);
    this.output.write(ignoreRuleAddedLine(this.design.locate(IGNORE_FILE)));
  }
}
