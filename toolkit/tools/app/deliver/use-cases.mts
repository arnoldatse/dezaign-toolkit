// The use cases of `dezaign deliver` (behavior of toolkit/tools/deliver.mjs of 0.1.x): `DeliverDesignUseCase` delivers parts of the design
// to the developers' repository as a branch and a pull request, `PullDesignUseCase` brings their version of the parts back (`deliver
// pull`; the command picks one of the two by the `pull` word of parseArguments). The rules (the request, the targets, the fingerprints,
// the summaries, every text said or asked) are in core/delivery.mts; the two use cases orchestrate them through the ports: the design
// folder and the package of the toolkit (ProjectFiles), a temporary clone (TempFolders, git through ProcessRunner), the questions
// (Prompt) and what they say (Output, line by line as it goes: the lines said before a refusal are said all the same). What both
// share (the request, the parts, the clone, git, the fingerprints, the baselines) is one class that is not exported.
// How a clone and a push sign in to a repository is GitSignIn (./sign-in.mts), one per run.
// Every refusal of 0.1.x (`deliver: <message>`, exit code 1) is a DesignError (./errors.mts). The temporary clone is removed however
// the run ends (0.1.x left it behind after a refusal, with the repository address it holds).
import { LAYOUT, joinPath, isReadablePath } from '../../core/layout.mjs';
import {
  NOTHING_TO_DELIVER_LINE, OTHER_TOOLKIT_LINE, PARTS, TOOLKIT_FOLDERS, alreadyDeliveredLine, alreadySameLine,
  baselineText, baselineUnreadLine, branchName, branchSentLine, candidateParts, changedSinceBaseline, checkRequest, cleanedBaseline, confirmPrompt, copyChanged, countLine, credentialsKeptLine, credentialsRemovedLine, deliverDryRunLine, deliveryBody, deliveryTitle,
  designFolder, differLines, differing, dryRunLines, emptiedLine, errorLinesOf, groupParts, hashInput, heldInDesign, hidesCredential, isEmptySummary, isDeliverable, isEmptiedByPull, isOwned, keptUnder, mayBeSameName, isToolkitRootFile, isYesAnswer, isoOf, nameKey,
  openNotes, ownedAndAbsent, parseArguments, pullDryRunLine, pullQuestion, pullRequestOpenedLine, pullStoppedLine, pulledLine, readingLine, replaceQuestion, same, sendingLine, sentNoPullRequestLine, skippedPart,
  stampOf, stillOpenQuestion, summaryOf, targetOf as coreTargetOf, waitingForMerge,
} from '../../core/delivery.mjs';
import { withCleanup } from '../shared/cleanup.mjs';
import type { Cleanup } from '../shared/cleanup.mjs';
import { checkUtf8, exists, filesUnder, parentOf, pathIn, readDesignAndText, readExistingBytes, unreadable, walkFiles } from '../shared/files.mjs';
import { byName } from '../shared/names.mjs';
import {
  baselineDamagedError, checkFailedError, copyChangedError, credentialInDesignError, folderInTheWayError, gitFailedError, gitMissingError, hiddenCredentialInDesignError, needsYesError, noLocalPartError, nothingToDoError, stoppedOpenError,
  partUnreachableError, stoppedPullError, stoppedReplaceError,
} from './errors.mjs';
import { GitSignIn } from './sign-in.mjs';
import { DesignError } from '../../core/errors.mjs';
import type { Baseline, Hashes, NpmDeliveryOptions, Summary } from '../../core/delivery.mjs';
import type { Change } from '../../core/journal.mjs';
import type { Delivery, DesignConfig } from '../../../lib/core/design-config.js';
import type { Clock, Output, PackageFiles, ProcessResult, ProcessRunner, ProjectFiles, Prompt, TempFolders } from '../ports.mjs';
import type { DesignChecker, Fingerprint, PrivateFiles, RepositoryResolver } from './ports.mjs';
import type { ReadChangesUseCase } from '../journal/use-cases.mjs';
import type { ListCommentsUseCase } from '../comments/use-cases.mjs';

/** What both use cases need: `design` is rooted at the design folder, `toolkitPackage` at the folder that holds `toolkit/`. */
export interface DeliveryPorts {
  design: ProjectFiles;
  /** the same design folder, for the files that hold a secret */
  privateFiles: PrivateFiles;
  toolkitPackage: PackageFiles;
  tempFolders: TempFolders;
  runner: ProcessRunner;
  prompt: Prompt;
  output: Output;
  clock: Clock;
  fingerprint: Fingerprint;
  repositories: RepositoryResolver;
}

export interface DeliverPorts extends DeliveryPorts {
  checker: DesignChecker;
  readChanges: ReadChangesUseCase;
  listComments: ListCommentsUseCase;
}

export interface DeliveryInput {
  /** the arguments after `deliver` */
  args: string[];
  /** the toolkit is installed as a package here */
  packaged: boolean;
  npm?: NpmDeliveryOptions | undefined;
}

export interface DeliveryResult {
  /** the branches sent */
  branches: string[];
}

/** A clone, alone in its temporary folder: its files and its absolute folder. */
interface Clone {
  files: ProjectFiles;
  cwd: string;
  /** the address of the repository, with the credentials it may hold */
  url: string;
}

/** Where a file of a part is here. */
interface Source {
  store: ProjectFiles;
  path: string;
}

/** Where a part goes, its repository resolved. */
type Target = ReturnType<typeof coreTargetOf> & { url: string };

/** The parts that travel together. */
interface Group {
  target: Target;
  parts: string[];
}

/** One run of a command. */
interface Run {
  flags: Set<string>;
  dryRunFromNpm: boolean;
  customMessage: string | null | undefined;
  pulling: boolean;
  asked: string[];
  config: DesignConfig;
  /** design.json as written: the ui part sends it so */
  designText: string;
  delivery: Delivery;
  branches: string[];
  changes: Change[];
  /** the credentials of this run */
  signIn: GitSignIn;
  /** whether a question about them can be asked: a terminal, and no --yes */
  mayAsk: boolean;
}

/** A run whose "delivery" is not checked yet. */
type UncheckedRun = Omit<Run, 'delivery'> & { delivery: DesignConfig['delivery'] | undefined };

/** The files of a part here (target path -> where it is) and the folders it owns in the developers' repository. */
interface PartFiles {
  files: Map<string, Source>;
  owned: string[];
}

/** What a delivery of a part works from. */
interface PlanItem extends PartFiles {
  part: string;
  remote: Hashes;
  local: Hashes;
}

type PartSummary = Summary & { part: string };

/** The branch sent and what its pull request says. */
interface Sent {
  branch: string;
  title: string;
  body: string;
}

/** What a pull changes: the targets that differ, and the ones of them it deletes here (as announced). */
interface Difference {
  deleted: string[];
  ours: Map<string, Source>;
  remote: Hashes;
  changed: string[];
}

const WORK_PREFIX = 'dezaign-deliver-';
// how many paths one git command is given: Windows limits the length of a command line
const PATHS_PER_COMMAND = 50;

/**
 * The command that opens the pull request: gh for GitHub, glab for GitLab, else null (the person opens it). The program and its array
 * of arguments, for the ProcessRunner. A value of design.json is the value of an option here, never a word alone.
 * `origin` is the URL of the remote `origin` of the clone.
 */
function pullRequestCommand(origin: string, base: string, branch: string, title: string, body: string): [string, string[]] | null {
  if (/github\.com/.test(origin)) return ['gh', ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body]];
  if (/gitlab/.test(origin)) return ['glab', ['mr', 'create', '--target-branch', base, '--source-branch', branch, '--title', title, '--description', body, '--yes']];
  return null;
}

/** What the two use cases share. */
class DeliveryWork {
  readonly design: ProjectFiles;
  readonly privateFiles: PrivateFiles;
  readonly toolkitPackage: PackageFiles;
  readonly tempFolders: TempFolders;
  readonly runner: ProcessRunner;
  readonly prompt: Prompt;
  readonly output: Output;
  readonly clock: Clock;
  readonly fingerprint: Fingerprint;
  readonly repositories: RepositoryResolver;

  constructor({ design, privateFiles, toolkitPackage, tempFolders, runner, prompt, output, clock, fingerprint, repositories }: DeliveryPorts) {
    this.design = design;
    this.privateFiles = privateFiles;
    this.toolkitPackage = toolkitPackage;
    this.tempFolders = tempFolders;
    this.runner = runner;
    this.prompt = prompt;
    this.output = output;
    this.clock = clock;
    this.fingerprint = fingerprint;
    this.repositories = repositories;
  }

  // -- the request: the arguments checked against design.json "delivery"
  async open({ args, packaged, npm }: DeliveryInput): Promise<Run> {
    const { flags, customMessage, pulling, asked, dryRunFromNpm } = parseArguments(args, npm);
    const { config, text: designText } = await readDesignAndText(this.design);
    const { delivery } = config;
    checkRequest({ delivery, asked, pulling, packaged });
    // `as`: checkRequest refused a request with no "delivery"
    const mayAsk = this.prompt.interactive && !flags.has('--yes');
    return { flags, dryRunFromNpm, customMessage, pulling, asked, config, designText, delivery, branches: [], changes: [], signIn: new GitSignIn(this), mayAsk } satisfies UncheckedRun as Run;
  }

  // a part with nothing here is not sent (it would empty the developers' copy); asked by its name, it is an error
  async selectParts(run: Run) {
    const all = run.asked.includes('all');
    const parts: string[] = [];
    for (const part of candidateParts(run.asked, run.config.features)) {
      if (part === 'toolkit' || (await exists(this.design, part))) parts.push(part);
      else if (!all || run.asked.includes(part)) throw noLocalPartError(part, run.pulling);
      else this.output.write(skippedPart(part, run.pulling));
    }
    if (!parts.length) throw nothingToDoError(run.pulling ? 'pull' : 'deliver');
    return parts;
  }

  // the parts that go to the same repository and branch travel together: one clone, one branch, one pull request
  groupsOf(run: Run, parts: string[]) {
    return groupParts(parts, (part) => this.targetOf(run, part));
  }

  // each group of parts in a clone of its repository, each clone in a temporary folder of its own that is removed afterwards:
  // the files of a clone are confined to it, so that a link of one repository never reaches another (its address may hold a token).
  // A folder that cannot be removed does not stop the repositories after it: its error is thrown once they are done.
  async inClones(run: Run, groups: Group[], each: (group: Group, clone: Clone) => Promise<void>) {
    // filled by the removals that fail; withCleanup reads it after the work, so their errors are thrown then, after the work's
    const notRemoved: Cleanup[] = [];
    await withCleanup(async () => {
      for (const group of groups) {
        const work = await this.tempFolders.make(WORK_PREFIX);
        const remove = () => work.remove().catch((error: unknown) => void notRemoved.push(() => Promise.reject(error)));
        await withCleanup(async () => {
          const clone = { files: work.files, cwd: work.files.locate(''), url: group.target.url };
          this.output.write(readingLine(group.target.repository, group.target.base, group.parts));
          // `--`: the address of the repository (design.json) is never taken for an option
          await this.signedInOk(run, clone, 'clone', '--quiet', '--depth', '1', '--branch', group.target.base, '--', group.target.url, clone.cwd);
          await each(group, clone);
        }, [remove]);
      }
    }, notRemoved);
  }

  // -- where each part goes: its repository, branch, folder and path (design.json "delivery", "parts" overriding the top level)
  targetOf(run: Run, part: string): Target {
    const target = coreTargetOf(run.delivery, part);
    return { ...target, url: target.local ? this.repositories.resolve(target.repository) : target.repository };
  }

  readonly designFolderOf = (run: Run, part: string) => designFolder(run.delivery, run.delivery.parts?.[part] ?? {});

  async confirm(run: Run, question: string) {
    if (run.flags.has('--yes')) return true;
    if (!this.prompt.interactive) throw needsYesError(question);
    return isYesAnswer(await this.prompt.ask(confirmPrompt(question)));
  }

  // -- git
  async gitOk(clone: Clone, ...command: string[]) {
    return this.#outputOf(clone, command, await this.runner.run('git', command, { cwd: clone.cwd }));
  }

  // a command that reaches the repository (clone, push): the only ones given a credential, and no other runs their hooks with it
  async signedInOk(run: Run, clone: Clone, ...command: string[]) {
    return this.#outputOf(clone, command, await run.signIn.run(clone, command, run.mayAsk));
  }

  #outputOf({ url }: Clone, command: string[], result: ProcessResult) {
    if (result.error !== undefined) throw gitMissingError(result.error);
    if (result.status !== 0) throw gitFailedError(command, result.stderr || result.stdout, url);
    return result.stdout.trim();
  }

  // once every repository is done, so that no question comes between a push and its record: the credentials git accepted
  async offerToSave(run: Run) {
    if (run.mayAsk && !run.flags.has('--dry-run')) await run.signIn.offerToSave();
  }

  // -- what a part is: its files here (target path -> where it is) and the folders it owns in the developers' repository (a file in
  // them that is not sent anymore is removed)
  async partFiles(run: Run, part: string): Promise<PartFiles> {
    const { folder, path } = this.targetOf(run, part);
    const files = new Map<string, Source>();
    const owned: string[] = [];
    // CR-59: every listed file of the design is read on purpose, so an unreadable one stops the delivery rather than being left out
    const addTree = async (store: ProjectFiles, sourceDir: string, targetDir: string) => {
      owned.push(targetDir);
      for (const file of (await walkFiles(store, sourceDir)).filter(isDeliverable)) files.set(pathIn(targetDir, file.slice(sourceDir.length + 1)), { store, path: file });
    };
    if (part === 'toolkit') {
      for (const name of TOOLKIT_FOLDERS) await addTree(this.toolkitPackage, name, pathIn(folder, name));
      for (const entry of (await this.toolkitPackage.list('')).sort(byName)) if (isToolkitRootFile(entry.name)) files.set(pathIn(folder, entry.name), { store: this.toolkitPackage, path: entry.name });
    } else {
      await addTree(this.design, part, path);
      if (part === 'ui') for (const name of [LAYOUT.designFile, LAYOUT.commentsFile]) if (await exists(this.design, name)) files.set(pathIn(this.designFolderOf(run, part), name), { store: this.design, path: name });
    }
    return { files, owned };
  }

  // a file removed, then the folders it leaves empty (git keeps none: one would stand in the way of a file of its name, or keep the
  // old letter case of a renamed folder); never a root of the part (`roots`), which the next run needs
  async removeAndPrune(store: ProjectFiles, path: string, roots: readonly string[]) {
    await store.removeFile(path);
    for (let folder = parentOf(path); isOwned(roots, folder) && !(await store.list(folder)).length; folder = parentOf(folder)) {
      try {
        await store.removeFolder(folder);
      } catch (error) {
        // this removal only tidies: a folder the system keeps (another program is in it: it has a `code`) stays, and the run goes on.
        // Where their file needs its place, #replace removes it again and lets the failure stop the pull
        if (!(error instanceof Error && 'code' in error)) throw error;
        return;
      }
    }
  }

  // A file's fingerprint; a text file's line endings do not count (git may write CRLF on one side, LF on the other)
  async hash(store: ProjectFiles, path: string) {
    return this.fingerprint.sha1(hashInput(await readExistingBytes(store, path)));
  }

  async hashes(map: Map<string, Source>) {
    const out: Hashes = {};
    for (const [target, { store, path }] of map) out[target] = await this.hash(store, path);
    return out;
  }

  // What the developers' repository holds for a part now, read from the clone
  // CR-59: the same for the developers' copy: an unreadable file stops the run, none is left out in silence
  async remoteState(run: Run, part: string, clone: Clone) {
    const { files: ours, owned } = await this.partFiles(run, part);
    const state: Hashes = {};
    for (const dir of owned) {
      await this.#refuseUnreachable(part, clone, dir);
      for (const file of (await walkFiles(clone.files, dir)).filter(isDeliverable)) state[file] = await this.hash(clone.files, file);
    }
    for (const target of ours.keys()) if (!isOwned(owned, target) && (await exists(clone.files, target))) state[target] = await this.hash(clone.files, target);
    return state;
  }

  // What cannot be reached must not read as nothing there: a pull would remove our files. Each folder from the root of the clone
  // down to the part's must be a folder, or be absent (as in 0.1.x, where it empties the part).
  async #refuseUnreachable(part: string, clone: Clone, dir: string) {
    let parent = '';
    for (const name of dir.split('/')) {
      const path = pathIn(parent, name);
      // a name the ports refuse: the walk of the part says so
      if (!isReadablePath(path)) return;
      if ((await clone.files.kind(path)) !== 'folder') {
        // nothing below is there either
        if (!(await this.#isThere(clone, parent, name))) return;
        throw partUnreachableError(part, path);
      }
      parent = path;
    }
  }

  // Whether `parent` lists something by that name that is not to be taken for nothing: the name itself, or the name in another
  // letter case that is no folder (the system of the person may open it under ours, a real folder of that case it would have)
  async #isThere(clone: Clone, parent: string, name: string) {
    for (const entry of await clone.files.list(parent)) {
      if (entry.name === name) return true;
      if (mayBeSameName(entry.name, name) && (await clone.files.kind(pathIn(parent, entry.name))) !== 'folder') return true;
    }
    return false;
  }

  // -- the baseline: what this repository last saw of the developers' copy and what it delivered
  readonly baselineFile = (part: string) => `${LAYOUT.delivery}/${part}.json`;

  async readBaseline(part: string): Promise<Baseline | null> {
    const text = (await this.design.read(this.baselineFile(part))) ?? 'null';
    try {
      return JSON.parse(text);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw baselineDamagedError(part, error);
    }
  }

  async writeBaseline(run: Run, part: string, before: Hashes, delivered: Hashes, branch: string | null = null) {
    const { repository, base } = this.targetOf(run, part);
    await this.design.makeFolder(LAYOUT.delivery);
    await this.design.write(this.baselineFile(part), baselineText({ repository, base, branch, updated: isoOf(this.clock.now()), before, delivered }));
  }

  // the baselines an earlier version wrote with the credentials of the repository address: cleaned whatever part is asked, even when
  // nothing is sent then. Every file is read before the first write (CR-72). `asked`: the parts this run sends or pulls
  async cleanBaselines(run: Run, asked: string[]) {
    if (run.flags.has('--dry-run')) return;
    const cleaned: { part: string; text: string }[] = [];
    for (const part of PARTS) {
      await this.#tidy(asked.includes(part), (code) => baselineUnreadLine(part, code), async () => {
        const kept = await this.design.read(this.baselineFile(part));
        if (kept === null) return;
        const text = cleanedBaseline(kept);
        if (text === kept) return;
        await checkUtf8(this.design, this.baselineFile(part));
        cleaned.push({ part, text });
      });
    }
    for (const { part, text } of cleaned) {
      await this.#tidy(asked.includes(part), (code) => credentialsKeptLine(part, code), async () => {
        await this.design.write(this.baselineFile(part), text);
        this.output.write(credentialsRemovedLine(part));
      });
    }
  }

  // the record of a part this run neither sends nor pulls is only tidied: a system that refuses it is said and does not stop the run.
  // That of an asked part stops it here: it could not be written after the branch is sent either
  async #tidy(isAsked: boolean, refusedLine: (code: string) => string, work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      if (isAsked || error instanceof DesignError || !(error instanceof Error && 'code' in error)) throw error;
      this.output.write(refusedLine(String(error.code)));
    }
  }
}

/** Delivers parts of the design to the developers' repository: a branch of their repository and, when it can, its pull request. */
export class DeliverDesignUseCase {
  readonly work: DeliveryWork;
  readonly checker: DesignChecker;
  readonly readChanges: ReadChangesUseCase;
  readonly listComments: ListCommentsUseCase;

  constructor({ checker, readChanges, listComments, ...ports }: DeliverPorts) {
    this.work = new DeliveryWork(ports);
    this.checker = checker;
    this.readChanges = readChanges;
    this.listComments = listComments;
  }

  /**
   * `args`: the arguments after `deliver` (parts, --dry-run, --yes, --no-pr, --message <text>).
   * Gives the branches sent (none for a dry run or nothing to send).
   */
  async execute(input: DeliveryInput): Promise<DeliveryResult> {
    const run = await this.work.open(input);
    const parts = await this.work.selectParts(run);
    const groups = this.work.groupsOf(run, parts);
    await this.work.cleanBaselines(run, parts);
    this.#refuseCredential(run, parts);
    await this.#ensureCheckPasses(parts);
    await this.#confirmOpenWork(run, parts);
    await this.work.inClones(run, groups, (group, clone) => this.#deliver(run, group, clone));
    await this.work.offerToSave(run);
    return { branches: run.branches };
  }

  // the ui part sends design.json as it is: no credential goes with it, whatever the options
  #refuseCredential(run: Run, parts: string[]) {
    if (!parts.includes('ui')) return;
    const { passwords, names } = heldInDesign(run.config);
    const keys = [...passwords, ...names];
    if (keys.length) throw credentialInDesignError(keys);
    if (hidesCredential(run.designText, run.config)) throw hiddenCredentialInDesignError();
  }

  // 1. nothing broken goes out
  async #ensureCheckPasses(parts: string[]) {
    if (!parts.some((part) => part !== 'toolkit')) return;
    const check = await this.checker.run();
    if (!check.passed) throw checkFailedError(errorLinesOf(check.output));
  }

  // 2. what is still open (said, and asked about). A journal or a comments file that cannot be read counts for none, as in 0.1.x
  // (which hid every failure; a defect that is not a problem of the data is thrown now).
  async #confirmOpenWork(run: Run, parts: string[]) {
    if (!parts.includes('ui')) return;
    run.changes = (await this.readChanges.execute().catch(unreadable)) ?? [];
    const comments = ((await this.listComments.execute().catch(unreadable)) ?? []).filter((comment) => comment.status === 'open');
    const notes = openNotes(run.changes, comments);
    if (notes.length && !(await this.work.confirm(run, stillOpenQuestion(notes)))) throw stoppedOpenError();
  }

  // 3. the parts of a group go to a branch of the developers' repository
  async #deliver(run: Run, group: Group, clone: Clone) {
    const plan = await this.#plan(run, group, clone);
    await this.#noteOtherToolkit(group, clone);
    if (!plan.length) return;
    const summary = this.#summaryOf(run, plan);
    if (!summary) return;
    const sent = await this.#sendBranch(run, group, clone, plan, summary);
    await this.#openPullRequest(run, group.target, clone, sent);
  }

  // what each part would change in the developers' copy; a part delivered already, or whose copy changed, is left out or refused
  async #plan(run: Run, { parts }: Group, clone: Clone) {
    const plan: PlanItem[] = [];
    for (const part of parts) {
      const item = await this.#planPart(run, part, clone);
      if (item) plan.push(item);
    }
    return plan;
  }

  async #planPart(run: Run, part: string, clone: Clone): Promise<PlanItem | null> {
    const { files, owned } = await this.work.partFiles(run, part);
    const remote = await this.work.remoteState(run, part, clone);
    const baseline = await this.work.readBaseline(part);
    // the developers' copy must be the one this repository last saw (before its last delivery was merged, or after)
    // `!` below: a copy that changed, or a delivery that waits, means there is a baseline
    if (copyChanged(baseline, remote)) throw copyChangedError(part, changedSinceBaseline(remote, baseline!));
    const theirs = Object.keys(remote).length;
    if (!baseline && theirs && !run.flags.has('--dry-run') && !(await this.work.confirm(run, replaceQuestion(part, theirs)))) throw stoppedReplaceError();
    const local = await this.work.hashes(files);
    // delivered already and not merged yet: no second branch for the same content
    if (waitingForMerge(baseline, local, remote)) {
      this.work.output.write(alreadyDeliveredLine(part, baseline!.branch));
      return null;
    }
    return { part, files, owned, remote, local };
  }

  // the toolkit sent with the design would be a surprise: only said when theirs differs
  async #noteOtherToolkit({ parts, target }: Group, clone: Clone) {
    if (parts.includes('toolkit')) return;
    const theirs = joinPath(target.folder, 'toolkit/lib/runtime.js');
    if (!(await exists(clone.files, theirs))) return;
    if ((await this.work.hash(clone.files, theirs)) !== (await this.work.hash(this.work.toolkitPackage, 'toolkit/lib/runtime.js'))) this.work.output.write(OTHER_TOOLKIT_LINE);
  }

  // the counts of each part, said; null when there is nothing to send, or it is a dry run (its lines are said)
  #summaryOf(run: Run, plan: PlanItem[]): PartSummary[] | undefined {
    const { output } = this.work;
    const summary = plan.map(({ part, local, remote }) => ({ part, ...summaryOf(local, remote) }));
    for (const item of summary) output.write(countLine(item.part, item));
    if (summary.every(isEmptySummary)) return void output.write(NOTHING_TO_DELIVER_LINE);
    if (run.flags.has('--dry-run')) {
      for (const item of summary) dryRunLines(item.part, item).forEach((line) => output.write(line));
      return void output.write(deliverDryRunLine(run.dryRunFromNpm));
    }
    return summary;
  }

  // 4. the branch: the part's files replace the developers' copy
  async #sendBranch(run: Run, { parts }: Group, clone: Clone, plan: PlanItem[], summary: PartSummary[]): Promise<Sent> {
    const { output } = this.work;
    const done = run.changes.filter((change) => change.status === 'done');
    const branch = branchName(parts, stampOf(isoOf(this.work.clock.now())), done);
    await this.work.gitOk(clone, 'checkout', '--quiet', '-b', branch);
    await this.#writeInClone(clone, plan);
    await this.work.gitOk(clone, 'add', '--all'); // the clone holds nothing else than what was just written
    const title = deliveryTitle(run.customMessage, parts, done);
    const body = deliveryBody(run.asked, summary, done);
    await this.work.gitOk(clone, 'commit', '--quiet', '-m', title, '-m', body);
    output.write(sendingLine(branch));
    await this.work.signedInOk(run, clone, 'push', '--quiet', '-u', 'origin', branch);
    run.branches.push(branch);
    for (const { part, remote, local } of plan) await this.work.writeBaseline(run, part, remote, local, branch);
    return { branch, title, body };
  }

  // every removal, staged, before the first write: where letter case does not count (core.ignorecase), git keeps the name its index
  // already holds, so a file renamed by its case only would be sent under its old name, or not at all (a folder too, unless it keeps
  // something the delivery does not remove: docs/ARCHITECTURE.md)
  async #writeInClone(clone: Clone, plan: PlanItem[]) {
    const removed = new Set<string>();
    for (const { owned, remote, local } of plan) {
      for (const targetPath of ownedAndAbsent(Object.keys(remote), local, owned)) {
        await this.work.removeAndPrune(clone.files, targetPath, owned);
        removed.add(nameKey(targetPath));
      }
    }
    if (removed.size) await this.work.gitOk(clone, 'add', '--all');
    for (const { files } of plan) {
      for (const [targetPath, source] of files) {
        await clone.files.makeFolder(parentOf(targetPath));
        await clone.files.writeBytes(targetPath, await readExistingBytes(source.store, source.path));
      }
    }
    if (!removed.size) return;
    const again = await this.#removedAndIgnored(clone, plan, removed);
    for (let at = 0; at < again.length; at += PATHS_PER_COMMAND) await this.work.gitOk(clone, '--literal-pathspecs', 'add', '--force', '--', ...again.slice(at, at + PATHS_PER_COMMAND));
  }

  // The paths written again that left the index and that their .gitignore covers: only `add --force` puts them back. Nothing else is
  // forced: what they ignore stays unsent, and `add` refuses a path named through a link, which `add --all` takes. A list too long
  // for the runner is an error of the run, never read cut short
  async #removedAndIgnored(clone: Clone, plan: PlanItem[], removed: ReadonlySet<string>) {
    const listed = await this.work.gitOk(clone, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard');
    const ignored = new Set(listed.split('\0').map(nameKey));
    const written = new Set(plan.flatMap(({ files }) => [...files.keys()]));
    return [...written].filter((path) => removed.has(nameKey(path)) && ignored.has(nameKey(path)));
  }

  // 5. the pull request: gh (GitHub) or glab (GitLab) when installed, else the way to open it
  async #openPullRequest(run: Run, target: Target, clone: Clone, { branch, title, body }: Sent) {
    const { output } = this.work;
    if (run.flags.has('--no-pr')) return output.write(sentNoPullRequestLine(branch, target.repository));
    const origin = await this.work.gitOk(clone, 'remote', 'get-url', 'origin');
    const tool = pullRequestCommand(origin, target.base, branch, title, body);
    const created = tool && (await this.work.runner.run(tool[0], tool[1], { cwd: clone.cwd }));
    if (created && created.status === 0) return output.write(pullRequestOpenedLine(created.stdout));
    return output.write(branchSentLine(branch, target.base, tool ? tool[0] : null, target.repository));
  }
}

/** Brings the developers' version of parts back here, replacing ours (after asking). */
export class PullDesignUseCase {
  readonly work: DeliveryWork;

  constructor(ports: DeliveryPorts) {
    this.work = new DeliveryWork(ports);
  }

  /**
   * `args`: the arguments after `deliver`, `pull` first (parts, --dry-run, --yes).
   * Gives no branch (a pull sends nothing).
   */
  async execute(input: DeliveryInput): Promise<DeliveryResult> {
    const run = await this.work.open(input);
    const parts = await this.work.selectParts(run);
    const groups = this.work.groupsOf(run, parts);
    await this.work.cleanBaselines(run, parts);
    await this.work.inClones(run, groups, async ({ parts: grouped }, clone) => {
      for (const part of grouped) await this.#pull(run, part, clone);
    });
    await this.work.offerToSave(run);
    return { branches: run.branches };
  }

  // the developers' version of a part replaces ours
  async #pull(run: Run, part: string, clone: Clone) {
    const { output } = this.work;
    const { owned, files: ours } = await this.work.partFiles(run, part);
    const remote = await this.work.remoteState(run, part, clone);
    const local = await this.work.hashes(ours);
    if (same(remote, local)) return this.#alreadySame(run, part, remote);
    const changed = differing(remote, local);
    const deleted = ownedAndAbsent(changed, remote, owned);
    output.write(differLines(part, changed, deleted));
    if (isEmptiedByPull(remote, owned, deleted)) output.write(emptiedLine(part, owned));
    const difference = { deleted, ours, remote, changed };
    await this.#refuseFoldersInTheWay(run, part, difference);
    if (run.flags.has('--dry-run')) return output.write(pullDryRunLine(run.dryRunFromNpm));
    if (!(await this.work.confirm(run, pullQuestion(deleted.length)))) throw stoppedPullError();
    try {
      await this.#replace(run, part, clone, difference);
    } catch (error) {
      output.write(pullStoppedLine(part));
      throw error;
    }
    await this.work.writeBaseline(run, part, remote, remote);
    return output.write(pulledLine(part));
  }

  // nothing to bring back: only the baseline is written, which a dry run leaves as it is (0.1.x wrote it then too)
  async #alreadySame(run: Run, part: string, remote: Hashes) {
    const { output } = this.work;
    if (run.flags.has('--dry-run')) {
      output.write(alreadySameLine(part));
      return output.write(pullDryRunLine(run.dryRunFromNpm));
    }
    await this.work.writeBaseline(run, part, remote, remote);
    return output.write(alreadySameLine(part));
  }

  // before anything is asked or removed: a folder here where their version has a file must hold nothing but what the pull deletes
  async #refuseFoldersInTheWay(run: Run, part: string, { deleted, ours, remote, changed }: Difference) {
    const gone = deleted.map((target) => this.#localOf(run, part, ours, target).path);
    for (const target of changed.filter((name) => remote[name] !== undefined)) await this.#checkFolderAt(part, target, this.#localOf(run, part, ours, target), gone);
  }

  // whether a folder is at the place of their file; refused when it holds more than `gone`
  async #checkFolderAt(part: string, target: string, { store, path }: Source, gone: string[]) {
    if ((await store.kind(path)) !== 'folder') return false;
    const kept = keptUnder(await filesUnder(store, path), gone);
    if (kept.length) throw folderInTheWayError(part, target, kept.map((file) => `${target}${file.slice(path.length)}`));
    return true;
  }

  // every deletion before the first write: where letter case does not count, a file renamed by its case only (page.md, Page.md) is one
  // file, and deleting the old name after writing the new one would lose it
  async #replace(run: Run, part: string, clone: Clone, { deleted, ours, remote, changed }: Difference) {
    const roots = part === 'toolkit' ? TOOLKIT_FOLDERS : [part];
    for (const target of deleted) {
      const here = this.#localOf(run, part, ours, target);
      await this.work.removeAndPrune(here.store, here.path, roots);
    }
    for (const target of changed) {
      // a file they do not have is deleted above, or kept (design.json, a root file of the package)
      if (remote[target] === undefined) continue;
      const here = this.#localOf(run, part, ours, target);
      // a folder left there holds no file any more (read again just before it is removed)
      if (await this.#checkFolderAt(part, target, here, [])) await here.store.removeFolder(here.path);
      await here.store.makeFolder(parentOf(here.path));
      await here.store.writeBytes(here.path, await readExistingBytes(clone.files, target));
    }
  }

  // where a file of the developers' repository goes here
  #localOf(run: Run, part: string, ours: Map<string, Source>, target: string): Source {
    // `!`: `has` comes first
    if (ours.has(target)) return ours.get(target)!;
    const { folder, path } = this.work.targetOf(run, part);
    if (part === 'toolkit') return { store: this.work.toolkitPackage, path: target.slice(folder ? folder.length + 1 : 0) };
    return { store: this.work.design, path: `${part}/${target.slice(path.length + 1)}` };
  }
}
