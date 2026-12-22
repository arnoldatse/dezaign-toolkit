// The use cases of `dezaign deliver` (behavior of toolkit/tools/deliver.mjs of 0.1.x): `DeliverDesignUseCase` delivers parts of the design
// to the developers' repository as a branch and a pull request, `PullDesignUseCase` brings their version of the parts back (`deliver
// pull`; the command picks one of the two by the `pull` word of parseArguments). The rules (the request, the targets, the fingerprints,
// the summaries, every text said or asked) are in core/delivery.mjs; the two use cases orchestrate them through the ports: the design
// folder and the package of the toolkit (ProjectFiles), a temporary clone (TempFolders, git through ProcessRunner), the questions
// (Prompt) and what they say (Output, line by line as it goes: the lines said before a refusal are said all the same). What both
// share (the request, the parts, the clone, git, the fingerprints, the baselines) is one class that is not exported.
// Every refusal of 0.1.x (`deliver: <message>`, exit code 1) is a DesignError (./errors.mjs). 0.1.x behavior kept: a refusal that
// ended the process inside the `try` of the clone leaves the temporary clone where it is (KEEPS_CLONE); any other failure removes it.
import { DesignError } from '../../core/errors.mjs';
import { LAYOUT, joinPath } from '../../core/layout.mjs';
import {
  DELIVER_DRY_RUN_LINE, NOTHING_TO_DELIVER_LINE, OTHER_TOOLKIT_LINE, PULL_DRY_RUN_LINE, PULL_QUESTION, TOOLKIT_FOLDERS, alreadyDeliveredLine, alreadySameLine,
  baselineText, branchName, branchSentLine, candidateParts, changedSinceBaseline, checkRequest, confirmPrompt, copyChanged, countLine, deliveryBody, deliveryTitle,
  designFolder, differLines, differing, dryRunLines, errorLinesOf, groupParts, hashInput, isEmptySummary, isOwned, isToolkitRootFile, isYesAnswer, isoOf,
  openNotes, parseArguments, pullRequestOpenedLine, pulledLine, readingLine, replaceQuestion, same, sendingLine, sentNoPullRequestLine, skippedPart,
  stampOf, stillOpenQuestion, summaryOf, targetOf as coreTargetOf, waitingForMerge,
} from '../../core/delivery.mjs';
import { withCleanup } from '../shared/cleanup.mjs';
import { exists, parentOf, pathIn, readDesign, readExistingBytes, unreadable, walkFiles } from '../shared/files.mjs';
import { byName } from '../shared/names.mjs';
import {
  KEEPS_CLONE, checkFailedError, copyChangedError, gitFailedError, gitMissingError, needsYesError, noLocalPartError, nothingToDoError, stoppedOpenError,
  stoppedPullError, stoppedReplaceError,
} from './errors.mjs';

/** @typedef {import('../ports.mjs').ProjectFiles} ProjectFiles */
/** @typedef {import('../ports.mjs').PackageFiles} PackageFiles */
/** @typedef {import('../ports.mjs').TempFolders} TempFolders */
/** @typedef {import('../ports.mjs').ProcessRunner} ProcessRunner */
/** @typedef {import('../ports.mjs').Prompt} Prompt */
/** @typedef {import('../ports.mjs').Output} Output */
/** @typedef {import('../ports.mjs').Clock} Clock */
/** @typedef {import('./ports.mjs').Fingerprint} Fingerprint */
/** @typedef {import('./ports.mjs').DesignChecker} DesignChecker */
/** @typedef {import('./ports.mjs').RepositoryResolver} RepositoryResolver */
/** @typedef {import('../journal/use-cases.mjs').ReadChangesUseCase} ReadChangesUseCase (type only: the use case is injected) */
/** @typedef {import('../comments/use-cases.mjs').ListCommentsUseCase} ListCommentsUseCase (type only: the use case is injected) */
/**
 * What both use cases need: `design` is rooted at the design folder, `toolkitPackage` at the folder that holds `toolkit/`.
 * @typedef {{ design: ProjectFiles, toolkitPackage: PackageFiles, tempFolders: TempFolders, runner: ProcessRunner, prompt: Prompt, output: Output,
 *   clock: Clock, fingerprint: Fingerprint, repositories: RepositoryResolver }} DeliveryPorts
 */
/** @typedef {{ files: ProjectFiles, base: string, cwd: string }} Clone a clone in the temporary folder: its files, its folder below them, its absolute folder */
/** @typedef {{ store: ProjectFiles, path: string }} Source where a file of a part is here */

const WORK_PREFIX = 'dezaign-deliver-';

/** Whether a failure leaves the temporary clone where it is (the refusals 0.1.x ended the process with inside the `try`). */
const keepsClone = (error) => error instanceof DesignError && KEEPS_CLONE.includes(error.code);

/**
 * The command that opens the pull request: gh for GitHub, glab for GitLab, else null (the person opens it). The program and its array
 * of arguments, for the ProcessRunner. A value of design.json is the value of an option here, never a word alone.
 * @param {string} origin the URL of the remote `origin` of the clone
 * @returns {[string, string[]] | null}
 */
function pullRequestCommand(origin, base, branch, title, body) {
  if (/github\.com/.test(origin)) return ['gh', ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body]];
  if (/gitlab/.test(origin)) return ['glab', ['mr', 'create', '--target-branch', base, '--source-branch', branch, '--title', title, '--description', body, '--yes']];
  return null;
}

/** What the two use cases share. */
class DeliveryWork {
  /** @param {DeliveryPorts} ports */
  constructor({ design, toolkitPackage, tempFolders, runner, prompt, output, clock, fingerprint, repositories }) {
    this.design = design;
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
  async open({ args, packaged }) {
    const { flags, customMessage, pulling, asked } = parseArguments(args);
    const config = await readDesign(this.design);
    const { delivery } = config;
    checkRequest({ delivery, asked, pulling, packaged });
    return { flags, customMessage, pulling, asked, config, delivery, branches: [], changes: [] };
  }

  // a part with nothing here is not sent (it would empty the developers' copy); asked by its name, it is an error
  async selectParts(run) {
    const all = run.asked.includes('all');
    const parts = [];
    for (const part of candidateParts(run.asked, run.config.features)) {
      if (part === 'toolkit' || (await exists(this.design, part))) parts.push(part);
      else if (!all || run.asked.includes(part)) throw noLocalPartError(part, run.pulling);
      else this.output.write(skippedPart(part, run.pulling));
    }
    if (!parts.length) throw nothingToDoError(run.pulling ? 'pull' : 'deliver');
    return parts;
  }

  // the parts that go to the same repository and branch travel together: one clone, one branch, one pull request
  groupsOf(run, parts) {
    return groupParts(parts, (part) => this.targetOf(run, part));
  }

  // each group of parts in a clone of its repository, in a temporary folder that is removed afterwards (not after the refusals of KEEPS_CLONE)
  async inClones(groups, each) {
    const work = await this.tempFolders.make(WORK_PREFIX);
    await withCleanup(async () => {
      for (const [index, group] of groups.entries()) {
        const base = `repository-${index}`;
        const clone = { files: work.files, base, cwd: work.files.locate(base) };
        this.output.write(readingLine(group.target.repository, group.target.base, group.parts));
        // `--`: the address of the repository (design.json) is never taken for an option
        await this.gitOk(work.files.locate(''), 'clone', '--quiet', '--depth', '1', '--branch', group.target.base, '--', group.target.url, clone.cwd);
        await each(group, clone);
      }
    }, [({ failed, error }) => (failed && keepsClone(error) ? undefined : work.remove())]);
  }

  // -- where each part goes: its repository, branch, folder and path (design.json "delivery", "parts" overriding the top level)
  targetOf(run, part) {
    const target = coreTargetOf(run.delivery, part);
    return { ...target, url: target.local ? this.repositories.resolve(target.repository) : target.repository };
  }

  designFolderOf = (run, part) => designFolder(run.delivery, run.delivery.parts?.[part] ?? {});

  async confirm(run, question) {
    if (run.flags.has('--yes')) return true;
    if (!this.prompt.interactive) throw needsYesError(question);
    return isYesAnswer(await this.prompt.ask(confirmPrompt(question)));
  }

  // -- git
  async git(cwd, command) {
    const result = await this.runner.run('git', command, { cwd });
    if (result.error !== undefined) throw gitMissingError(result.error);
    return result;
  }

  async gitOk(cwd, ...command) {
    const result = await this.git(cwd, command);
    if (result.status !== 0) throw gitFailedError(command, result.stderr || result.stdout);
    return result.stdout.trim();
  }

  // -- what a part is: its files here (target path -> where it is) and the folders it owns in the developers' repository (a file in
  // them that is not sent anymore is removed)
  async partFiles(run, part) {
    const { folder, path } = this.targetOf(run, part);
    /** @type {Map<string, Source>} */
    const files = new Map();
    const owned = [];
    const addTree = async (store, sourceDir, targetDir) => {
      owned.push(targetDir);
      for (const file of await walkFiles(store, sourceDir)) files.set(pathIn(targetDir, file.slice(sourceDir.length + 1)), { store, path: file });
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

  // A file's fingerprint; a text file's line endings do not count (git may write CRLF on one side, LF on the other)
  async hash(store, path) {
    return this.fingerprint.sha1(hashInput(await readExistingBytes(store, path)));
  }

  async hashes(map) {
    const out = {};
    for (const [target, { store, path }] of map) out[target] = await this.hash(store, path);
    return out;
  }

  // What the developers' repository holds for a part now, read from the clone
  async remoteState(run, part, clone) {
    const { files: ours, owned } = await this.partFiles(run, part);
    const state = {};
    const at = (target) => `${clone.base}/${target}`;
    for (const dir of owned) for (const file of await walkFiles(clone.files, at(dir))) state[file.slice(clone.base.length + 1)] = await this.hash(clone.files, file);
    for (const target of ours.keys()) if (!isOwned(owned, target) && (await exists(clone.files, at(target)))) state[target] = await this.hash(clone.files, at(target));
    return state;
  }

  // -- the baseline: what this repository last saw of the developers' copy and what it delivered
  baselineFile = (part) => `${LAYOUT.delivery}/${part}.json`;

  async readBaseline(part) {
    return JSON.parse((await this.design.read(this.baselineFile(part))) ?? 'null');
  }

  async writeBaseline(run, part, before, delivered, branch = null) {
    const { repository, base } = this.targetOf(run, part);
    await this.design.makeFolder(LAYOUT.delivery);
    await this.design.write(this.baselineFile(part), baselineText({ repository, base, branch, updated: isoOf(this.clock.now()), before, delivered }));
  }
}

/** Delivers parts of the design to the developers' repository: a branch of their repository and, when it can, its pull request. */
export class DeliverDesignUseCase {
  /**
   * @param {DeliveryPorts & { checker: DesignChecker, readChanges: ReadChangesUseCase, listComments: ListCommentsUseCase }} ports
   */
  constructor({ checker, readChanges, listComments, ...ports }) {
    this.work = new DeliveryWork(ports);
    this.checker = checker;
    this.readChanges = readChanges;
    this.listComments = listComments;
  }

  /**
   * @param {{ args: string[], packaged: boolean }} input the arguments after `deliver` (parts, --dry-run, --yes, --no-pr, --message
   *   <text>); `packaged`: the toolkit is installed as a package here
   * @returns {Promise<{ branches: string[] }>} the branches sent (none for a dry run or nothing to send)
   */
  async execute({ args, packaged }) {
    const run = await this.work.open({ args, packaged });
    const parts = await this.work.selectParts(run);
    const groups = this.work.groupsOf(run, parts);
    await this.#ensureCheckPasses(parts);
    await this.#confirmOpenWork(run, parts);
    await this.work.inClones(groups, (group, clone) => this.#deliver(run, group, clone));
    return { branches: run.branches };
  }

  // 1. nothing broken goes out
  async #ensureCheckPasses(parts) {
    if (!parts.some((part) => part !== 'toolkit')) return;
    const check = await this.checker.run();
    if (!check.passed) throw checkFailedError(errorLinesOf(check.output));
  }

  // 2. what is still open (said, and asked about). A journal or a comments file that cannot be read counts for none, as in 0.1.x
  // (which hid every failure; a defect that is not a problem of the data is thrown now).
  async #confirmOpenWork(run, parts) {
    if (!parts.includes('ui')) return;
    run.changes = (await this.readChanges.execute().catch(unreadable)) ?? [];
    const comments = ((await this.listComments.execute().catch(unreadable)) ?? []).filter((comment) => comment.status === 'open');
    const notes = openNotes(run.changes, comments);
    if (notes.length && !(await this.work.confirm(run, stillOpenQuestion(notes)))) throw stoppedOpenError();
  }

  // 3. the parts of a group go to a branch of the developers' repository
  async #deliver(run, group, clone) {
    const plan = await this.#plan(run, group, clone);
    await this.#noteOtherToolkit(group, clone);
    if (!plan.length) return;
    const summary = this.#summaryOf(run, plan);
    if (!summary) return;
    const sent = await this.#sendBranch(run, group, clone, plan, summary);
    await this.#openPullRequest(run, group.target, clone, sent);
  }

  // what each part would change in the developers' copy; a part delivered already, or whose copy changed, is left out or refused
  async #plan(run, { parts }, clone) {
    const plan = [];
    for (const part of parts) {
      const item = await this.#planPart(run, part, clone);
      if (item) plan.push(item);
    }
    return plan;
  }

  async #planPart(run, part, clone) {
    const { files, owned } = await this.work.partFiles(run, part);
    const remote = await this.work.remoteState(run, part, clone);
    const baseline = await this.work.readBaseline(part);
    // the developers' copy must be the one this repository last saw (before its last delivery was merged, or after)
    if (copyChanged(baseline, remote)) throw copyChangedError(part, changedSinceBaseline(remote, baseline));
    const theirs = Object.keys(remote).length;
    if (!baseline && theirs && !run.flags.has('--dry-run') && !(await this.work.confirm(run, replaceQuestion(part, theirs)))) throw stoppedReplaceError();
    const local = await this.work.hashes(files);
    // delivered already and not merged yet: no second branch for the same content
    if (waitingForMerge(baseline, local, remote)) {
      this.work.output.write(alreadyDeliveredLine(part, baseline.branch));
      return null;
    }
    return { part, files, owned, remote, local };
  }

  // the toolkit sent with the design would be a surprise: only said when theirs differs
  async #noteOtherToolkit({ parts, target }, clone) {
    if (parts.includes('toolkit')) return;
    const theirs = joinPath(clone.base, target.folder, 'toolkit/lib/runtime.js');
    if (!(await exists(clone.files, theirs))) return;
    if ((await this.work.hash(clone.files, theirs)) !== (await this.work.hash(this.work.toolkitPackage, 'toolkit/lib/runtime.js'))) this.work.output.write(OTHER_TOOLKIT_LINE);
  }

  // the counts of each part, said; null when there is nothing to send, or it is a dry run (its lines are said)
  #summaryOf(run, plan) {
    const { output } = this.work;
    const summary = plan.map(({ part, local, remote }) => ({ part, ...summaryOf(local, remote) }));
    for (const item of summary) output.write(countLine(item.part, item));
    if (summary.every(isEmptySummary)) return void output.write(NOTHING_TO_DELIVER_LINE);
    if (run.flags.has('--dry-run')) {
      for (const item of summary) dryRunLines(item.part, item).forEach((line) => output.write(line));
      return void output.write(DELIVER_DRY_RUN_LINE);
    }
    return summary;
  }

  // 4. the branch: the part's files replace the developers' copy
  async #sendBranch(run, { parts }, clone, plan, summary) {
    const { output } = this.work;
    const done = run.changes.filter((change) => change.status === 'done');
    const branch = branchName(parts, stampOf(isoOf(this.work.clock.now())), done);
    await this.work.gitOk(clone.cwd, 'checkout', '--quiet', '-b', branch);
    await this.#writeInClone(clone, plan);
    await this.work.gitOk(clone.cwd, 'add', '--all'); // the clone holds nothing else than what was just written
    const title = deliveryTitle(run.customMessage, parts, done);
    const body = deliveryBody(run.asked, summary, done);
    await this.work.gitOk(clone.cwd, 'commit', '--quiet', '-m', title, '-m', body);
    output.write(sendingLine(branch));
    await this.work.gitOk(clone.cwd, 'push', '--quiet', '-u', 'origin', branch);
    run.branches.push(branch);
    for (const { part, remote, local } of plan) await this.work.writeBaseline(run, part, remote, local, branch);
    return { branch, title, body };
  }

  async #writeInClone(clone, plan) {
    for (const { files, owned, remote, local } of plan) {
      for (const targetPath of Object.keys(remote)) if (!(targetPath in local) && isOwned(owned, targetPath)) await clone.files.removeFile(`${clone.base}/${targetPath}`);
      for (const [targetPath, source] of files) {
        const there = `${clone.base}/${targetPath}`;
        await clone.files.makeFolder(parentOf(there));
        await clone.files.writeBytes(there, await readExistingBytes(source.store, source.path));
      }
    }
  }

  // 5. the pull request: gh (GitHub) or glab (GitLab) when installed, else the way to open it
  async #openPullRequest(run, target, clone, { branch, title, body }) {
    const { output } = this.work;
    if (run.flags.has('--no-pr')) return output.write(sentNoPullRequestLine(branch, target.repository));
    const origin = await this.work.gitOk(clone.cwd, 'remote', 'get-url', 'origin');
    const tool = pullRequestCommand(origin, target.base, branch, title, body);
    const created = tool && (await this.work.runner.run(tool[0], tool[1], { cwd: clone.cwd }));
    if (created && created.status === 0) return output.write(pullRequestOpenedLine(created.stdout));
    return output.write(branchSentLine(branch, target.base, tool ? tool[0] : null, target.repository));
  }
}

/** Brings the developers' version of parts back here, replacing ours (after asking). */
export class PullDesignUseCase {
  /** @param {DeliveryPorts} ports */
  constructor(ports) {
    this.work = new DeliveryWork(ports);
  }

  /**
   * @param {{ args: string[], packaged: boolean }} input the arguments after `deliver`, `pull` first (parts, --dry-run, --yes)
   * @returns {Promise<{ branches: string[] }>} always none (a pull sends nothing)
   */
  async execute({ args, packaged }) {
    const run = await this.work.open({ args, packaged });
    const parts = await this.work.selectParts(run);
    const groups = this.work.groupsOf(run, parts);
    await this.work.inClones(groups, async ({ parts: grouped }, clone) => {
      for (const part of grouped) await this.#pull(run, part, clone);
    });
    return { branches: run.branches };
  }

  // the developers' version of a part replaces ours
  async #pull(run, part, clone) {
    const { output } = this.work;
    const { owned, files: ours } = await this.work.partFiles(run, part);
    const remote = await this.work.remoteState(run, part, clone);
    const local = await this.work.hashes(ours);
    if (same(remote, local)) {
      await this.work.writeBaseline(run, part, remote, remote);
      return output.write(alreadySameLine(part));
    }
    const changed = differing(remote, local);
    output.write(differLines(part, changed));
    if (run.flags.has('--dry-run')) return output.write(PULL_DRY_RUN_LINE);
    if (!(await this.work.confirm(run, PULL_QUESTION))) throw stoppedPullError();
    await this.#replace(run, part, clone, { owned, ours, remote, changed });
    await this.work.writeBaseline(run, part, remote, remote);
    return output.write(pulledLine(part));
  }

  async #replace(run, part, clone, { owned, ours, remote, changed }) {
    for (const target of changed) {
      const here = this.#localOf(run, part, ours, target);
      if (remote[target]) {
        await here.store.makeFolder(parentOf(here.path));
        await here.store.writeBytes(here.path, await readExistingBytes(clone.files, `${clone.base}/${target}`));
      } else if (isOwned(owned, target)) await here.store.removeFile(here.path);
    }
  }

  // where a file of the developers' repository goes here
  #localOf(run, part, ours, target) {
    if (ours.has(target)) return ours.get(target);
    const { folder, path } = this.work.targetOf(run, part);
    if (part === 'toolkit') return { store: this.work.toolkitPackage, path: target.slice(folder ? folder.length + 1 : 0) };
    return { store: this.work.design, path: `${part}/${target.slice(path.length + 1)}` };
  }
}
