// The use cases of `dezaign init`, `adopt` and `skills` (behavior of toolkit/tools/setup.mjs of 0.1.x): installing the design in a
// repository when the toolkit is used as a package. The rules (the options, the scripts, the .gitignore lines, the agent files, the
// texts) are in core/setup.mts; this orchestrates them through the ports: the repository's files (ProjectFiles, rooted at the
// repository), the package of the toolkit (PackageFiles: its `content/` template, `.agents/skills` and `.agents/agents`), git and the
// package manager (ProcessRunner), the questions (Prompt) and what it says (Output, line by line as it goes). A refusal is the DesignError of
// core/setup.mts or, for the arguments, core/command-line.mts (the command printed its message and stopped). Where the repository
// is (git's top level, else the folder that holds design.json's folder) is found by the composition root, which roots `project`
// there.
// 0.1.x defects kept: `$&` and the like in the agent note or in the .gitignore text go through String.replace; a `scripts` of a
// package.json that is a text, a number or true stops `init` with the TypeError of the assignment, an array is written back as it was.
import { fileMissingError } from '../../core/errors.mjs';
import { LAYOUT, UI_LAYOUT, uiPath } from '../../core/layout.mjs';
import { parsedJson } from '../../core/tree.mjs';
import {
  ADOPT_QUESTION, ADOPT_STOPPED_LINE, AGENT_NOTE_REPORT, AGENT_TOOL_MARKERS, DONE_LINE, EMPTY_COMPONENTS_CSS, EMPTY_COMPONENTS_INDEX, EXAMPLE_FOLDERS, LOCK_FILE_NAMES,
  NOTE_FILES, REPORT_VERBS, SCREENSHOT_FOLDERS, adoptClash, adoptClashError, adoptDryRunLine, adoptStops, adoptSummary, adoptedCopies, adoptedNote,
  agentFiles, agentNote, agentTargets, askPrompt, checkScriptDir, checkedDesignDir, clonedToolkitError, defaultPlace, describedDesign, designDirOption, designExistsError, devDependenciesWithToolkit,
  dezaignCommand,
  designNote, emptiedDesign, emptiedTextFile, finishLines, foundAgentTools, installLine, installProblemLine, isInsideAnswer, isTemplateFile, keptScriptsLine, missingIgnoreLines,
  newPackageJson, noToolLine, nothingToAdoptError, packageManagerOf, parseAgent, placeQuestion, reportLine, runCommand, scriptChanges, scriptsNote, setupDirError, setupOptions,
  skillTargets, staleIgnoreLine, typescriptProjectLine, wantedScripts, withAgentNote, withIgnoreBlock, withoutClonedRule,
} from '../../core/setup.mjs';
import type { AgentTool, PackageManager } from '../../core/setup.mjs';
import type { RawDesign } from '../../../lib/core/design-config.js';
import type { Output, PackageFiles, ProcessRunner, ProjectFiles, Prompt } from '../ports.mjs';
import { checkUtf8, exists, jsonText, parentOf, pathIn, readExistingBytes } from '../shared/files.mjs';
import { byName } from '../shared/names.mjs';

/** What the install of the skills and of the agents needs. */
export interface AgentPorts {
  project: ProjectFiles;
  toolkitPackage: PackageFiles;
  output: Output;
}

/** What `init` and `adopt` need: `project` is rooted at the repository, `toolkitPackage` at the package. */
export interface DesignPorts extends AgentPorts {
  runner: ProcessRunner;
  prompt: Prompt;
  /** the version written in the project's package.json (`^<version>` or DEZAIGN_SPEC) */
  spec: string;
  /** DEZAIGN_SPEC asked for `spec`: it is written in the devDependencies whatever the package.json declares */
  explicit: boolean;
  /** the name of the repository's folder */
  projectName: string;
}

/** The folder of the design: `dir` as --dir wrote it (the texts show it), `path` as the file ports, the scripts and the .gitignore write it. */
interface Folder {
  dir: string;
  path: string;
}

/** The parts of a package.json the commands read and write, not checked. */
interface PackageJson {
  name?: string;
  scripts?: Record<string, unknown>;
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, string>;
  packageManager?: unknown;
}

/** What was done, said at the end. */
interface Report {
  add: (verb: string, path: string, note?: string) => void;
  say: () => void;
}

type Options = ReturnType<typeof setupOptions>;

/** What the end of an install needs: where the scripts go, the flags, the report, the agents and the package manager. */
interface Finish {
  inside: boolean;
  flags: Options['flags'];
  report: Report;
  agents: PreparedAgents;
  manager: PackageManager;
}

/** The agent tools and the review agents of the package, read and checked before anything is written. */
interface PreparedAgents {
  tools: AgentTool[];
  files: { file: string; text: string; agent: ReturnType<typeof parseAgent> }[];
}

export interface SetupInput {
  /** the arguments after the command */
  args: string[];
  /** `npm_config_dry_run`: set when `--dry-run` was given to npm itself */
  npmDryRun?: string | undefined;
}

export interface Installed {
  scriptsFile: string;
  tools: AgentTool[];
  noted: number;
}

export interface InitResult extends Installed {
  dir: string;
}

export interface AdoptResult {
  /** false for a dry run and when the owner answered no */
  adopted: boolean;
}

export interface InstallSkillsResult {
  /** the agent tools the skills went to */
  tools: AgentTool[];
}

const TEMPLATE = 'content';
const SOURCE_SKILLS = '.agents/skills';
const SOURCE_AGENTS = '.agents/agents';
const PACKAGE_JSON = 'package.json';
// the repository's own, only looked for: never read nor written
const TSCONFIG_JSON = 'tsconfig.json';

// a JSON file written with LF endings (a design.json or a package.json written again keeps no CRLF: 0.1.x wrote it so)
const writeJsonLf = (files: ProjectFiles, path: string, data: unknown) => files.write(path, jsonText(data));
// the text of a JSON file, or the fallback when there is no such file (0.1.x: a file that cannot be read gave the fallback). Every
// file read here is written back or copied: it must be UTF-8
const readJson = async <T,>(files: ProjectFiles, path: string, fallback: T): Promise<T> => parsedJson(path, (await files.readToEdit(path)) ?? JSON.stringify(fallback));

/** Copies a folder of one tree into another, bytes untouched, empty folders included; `accept` judges each path below the copied folder. */
// CR-59: every listed file of the toolkit is copied on purpose, so an unreadable one stops the setup
async function copyTree(from: ProjectFiles, fromPath: string, to: ProjectFiles, toPath: string, accept: (path: string) => boolean = () => true, below = '') {
  await to.makeFolder(toPath);
  for (const entry of (await from.list(fromPath)).sort(byName)) {
    const shown = below ? `${below}/${entry.name}` : entry.name;
    if (!accept(shown)) continue;
    if (entry.folder) await copyTree(from, `${fromPath}/${entry.name}`, to, `${toPath}/${entry.name}`, accept, shown);
    else await to.writeBytes(`${toPath}/${entry.name}`, await readExistingBytes(from, `${fromPath}/${entry.name}`));
  }
}

// a file or a folder, whichever it is (0.1.x: rm recursive and force). `kind` follows links, so a broken one is "nothing there":
// it goes through removeFile, which removes the link and does nothing when there is nothing
async function removeAny(files: ProjectFiles, path: string) {
  if ((await files.kind(path)) === 'folder') await files.removeFolder(path);
  else await files.removeFile(path);
}

// a report of what was done, said at the end
function makeReport(output: Output): Report {
  const lines: string[] = [];
  return {
    add: (verb: string, path: string, note = '') => lines.push(reportLine(verb, path, note)),
    say: () => output.write(lines.join('\n')),
  };
}

/** The skills and the review agent, put where each agent tool reads them. */
class AgentInstall {
  readonly project: ProjectFiles;
  readonly toolkitPackage: PackageFiles;
  readonly output: Output;

  constructor({ project, toolkitPackage, output }: AgentPorts) {
    this.project = project;
    this.toolkitPackage = toolkitPackage;
    this.output = output;
  }

  // the agent tools: those named (--agents), else those found in the repository
  async tools(named: Options['agents']) {
    if (named) return named;
    const found = new Set<string>();
    for (const name of Object.values(AGENT_TOOL_MARKERS).flat()) if (await exists(this.project, name)) found.add(name);
    return foundAgentTools((name) => found.has(name));
  }

  // refused here (a missing or damaged agent file), nothing has been written yet; `named` was checked with the arguments
  async prepare(named: Options['agents']): Promise<PreparedAgents> {
    const tools = await this.tools(named);
    const files: PreparedAgents['files'] = [];
    for (const file of agentFiles((await this.toolkitPackage.list(SOURCE_AGENTS)).sort(byName).map((entry) => entry.name))) {
      const text = await this.toolkitPackage.readToEdit(`${SOURCE_AGENTS}/${file}`);
      if (text === null) throw fileMissingError(`${SOURCE_AGENTS}/${file}`);
      files.push({ file, text, agent: parseAgent(text) });
    }
    return { tools, files };
  }

  async install(prepared: PreparedAgents, report: Report) {
    await this.#installSkills(prepared.tools, report);
    await this.#installAgents(prepared, report);
    return prepared.tools;
  }

  async #installSkills(tools: AgentTool[], report: Report) {
    const skills = (await this.toolkitPackage.list(SOURCE_SKILLS)).filter((entry) => entry.folder).sort(byName).map((entry) => entry.name);
    for (const dir of skillTargets(tools)) {
      for (const name of skills) {
        await removeAny(this.project, `${dir}/${name}`);
        await copyTree(this.toolkitPackage, `${SOURCE_SKILLS}/${name}`, this.project, `${dir}/${name}`);
      }
      report.add(REPORT_VERBS.skills, dir, skills.join(', '));
    }
  }

  async #installAgents({ tools, files }: PreparedAgents, report: Report) {
    for (const { file, text, agent } of files) {
      for (const [shown, content] of agentTargets(tools, file, text, agent)) {
        await this.project.makeFolder(parentOf(shown));
        await this.project.write(shown, content);
        report.add(REPORT_VERBS.agent, shown);
      }
    }
  }
}

/** The steps `init` and `adopt` share: the design, its scripts, the .gitignore, the note for the agents, the install. */
class DesignInstall {
  readonly project: ProjectFiles;
  readonly toolkitPackage: PackageFiles;
  readonly runner: ProcessRunner;
  readonly prompt: Prompt;
  readonly output: Output;
  readonly spec: string;
  readonly explicit: boolean;
  readonly projectName: string;
  readonly agents: AgentInstall;

  constructor(ports: DesignPorts) {
    this.project = ports.project;
    this.toolkitPackage = ports.toolkitPackage;
    this.runner = ports.runner;
    this.prompt = ports.prompt;
    this.output = ports.output;
    this.spec = ports.spec;
    this.explicit = ports.explicit;
    this.projectName = ports.projectName;
    this.agents = new AgentInstall(ports);
  }

  async ask(flags: Options['flags'], question: string, fallback: string) {
    if (flags.has('yes') || !this.prompt.interactive) return fallback;
    const answer = (await this.prompt.ask(askPrompt(question))).trim();
    return answer || fallback;
  }

  // the design: the example design of the package, without its screenshots, its delivery records nor its private files
  async copyTemplate(target: string, empty: boolean) {
    await copyTree(this.toolkitPackage, TEMPLATE, this.project, target, isTemplateFile);
    for (const dir of SCREENSHOT_FOLDERS) await this.project.makeFolder(pathIn(target, dir));
    await writeJsonLf(this.project, pathIn(target, LAYOUT.commentsFile), { comments: [] });
    if (empty) await this.#empty(target);
  }

  // no example: no page, component, wireframe, diagram nor document; the tokens, styles, spec and texts stay as a start
  async #empty(target: string) {
    for (const dir of EXAMPLE_FOLDERS) {
      await this.project.removeFolder(pathIn(target, dir));
      await this.project.makeFolder(pathIn(target, dir));
      await this.project.write(pathIn(target, `${dir}/.gitkeep`), '');
    }
    const components = pathIn(target, uiPath(UI_LAYOUT.components));
    await this.project.removeFile(`${components}/.gitkeep`);
    await this.project.write(`${components}/${UI_LAYOUT.componentsIndexTyped}`, EMPTY_COMPONENTS_INDEX);
    await this.project.write(`${components}/${UI_LAYOUT.componentsStyles}`, EMPTY_COMPONENTS_CSS);
    const texts = pathIn(target, uiPath(UI_LAYOUT.i18n));
    for (const { name } of (await this.project.list(texts)).sort(byName)) {
      const empty = emptiedTextFile(name);
      if (empty !== null) await this.project.write(`${texts}/${name}`, empty);
    }
    const designFile = pathIn(target, LAYOUT.designFile);
    await writeJsonLf(this.project, designFile, emptiedDesign(await readJson<RawDesign>(this.project, designFile, {})));
  }

  // the application's name and the design owner, for design.json
  async describe(target: string) {
    const designFile = pathIn(target, LAYOUT.designFile);
    const design = await readJson<RawDesign>(this.project, designFile, {});
    const project = await readJson<PackageJson | null>(this.project, PACKAGE_JSON, null);
    const owner = (await this.runner.run('git', ['config', 'user.name'], { cwd: this.project.locate('') })).stdout.trim();
    await writeJsonLf(this.project, designFile, describedDesign(design, project?.name, this.projectName, owner));
  }

  // the scripts: in the repository's package.json (prefixed design) or in design/package.json (their plain names)
  async addScripts({ dir, path }: Folder, inside: boolean, report: Report) {
    const file = inside ? pathIn(path, PACKAGE_JSON) : PACKAGE_JSON;
    const created = !(await exists(this.project, file));
    const data = await readJson<PackageJson>(this.project, file, newPackageJson(inside, this.projectName));
    data.scripts ??= {};
    const { set, kept } = scriptChanges(data.scripts, wantedScripts(inside, path));
    for (const [name, command] of set) data.scripts[name] = command;
    const devDependencies = devDependenciesWithToolkit(data.dependencies, data.devDependencies, this.spec, this.explicit);
    if (devDependencies) data.devDependencies = devDependencies;
    await writeJsonLf(this.project, file, data);
    report.add(created ? REPORT_VERBS.created : REPORT_VERBS.changed, file, scriptsNote(inside, devDependencies !== null));
    if (kept.length) this.output.write(keptScriptsLine(kept, dezaignCommand(inside, path)));
    return { file, run: runCommand(inside, dir) };
  }

  // the .gitignore lines: the screenshots and the private files (never committed), and design/node_modules when design/ has its
  // package.json
  async ignoreFiles(path: string, inside: boolean, report: Report) {
    const text = (await this.project.readToEdit('.gitignore')) ?? '';
    const lines = missingIgnoreLines(text, inside, path);
    if (!lines.length) return;
    await this.project.write('.gitignore', withIgnoreBlock(text, lines, inside));
    report.add(text ? REPORT_VERBS.changed : REPORT_VERBS.created, '.gitignore');
  }

  // the note for the agents, in the instructions files the repository has (between markers, replaced on each run)
  async noteForAgents(dir: string, inside: boolean, report: Report) {
    const note = agentNote(dir, inside);
    const files: string[] = [];
    for (const name of NOTE_FILES) if (await exists(this.project, name)) files.push(name);
    for (const file of files) {
      const text = (await this.project.readToEdit(file)) ?? '';
      const next = withAgentNote(text, note);
      if (next !== text) {
        await this.project.write(file, next);
        report.add(REPORT_VERBS.changed, file, AGENT_NOTE_REPORT);
      }
    }
    return files.length;
  }

  // the package manager of the package.json that will be written: `source` is where its content is now, `folders` those where a
  // lock file says something of it, the first that holds one decides (asked before adopt moves or removes anything)
  async packageManager(source: string, folders: string[]) {
    const data = await readJson<PackageJson | null>(this.project, source, null);
    const found = await this.#lockFiles(folders);
    return packageManagerOf(data?.packageManager, (name) => found.includes(name));
  }

  async #lockFiles(folders: string[]) {
    for (const folder of folders) {
      const found: string[] = [];
      for (const name of LOCK_FILE_NAMES) if (await exists(this.project, pathIn(folder, name))) found.push(name);
      if (found.length) return found;
    }
    return [];
  }

  // no other manager is tried when this one is missing or fails: npm in a pnpm project would break its install
  async installPackages(manager: PackageManager, cwd: string) {
    this.output.write(installLine(manager, cwd));
    const result = await this.runner.run(manager, ['install'], { cwd, show: true });
    if (result.status !== 0) this.output.write(installProblemLine(manager, cwd, result.status, result.error));
  }

  // every file of the repository the install writes back or copies from, refused before anything is copied, moved or written:
  // the package.json must be JSON (when there is one), and all of them UTF-8
  async refuseUnusable(packageFile: string) {
    await readJson<PackageJson | null>(this.project, packageFile, null);
    for (const file of ['.gitignore', ...NOTE_FILES]) await checkUtf8(this.project, file);
  }

  // where the scripts go, refused before anything is written when the scripts cannot name the folder
  async placeOf({ dir, path }: Folder, flags: Options['flags']) {
    const inside = await this.#chosenPlace(dir, flags);
    checkScriptDir(dir, path, inside);
    return inside;
  }

  // --root, --inside, else the question (default: the repository's package.json when it has one)
  async #chosenPlace(dir: string, flags: Options['flags']) {
    if (flags.has('root')) return false;
    if (flags.has('inside')) return true;
    const isJs = await exists(this.project, PACKAGE_JSON);
    return isInsideAnswer(await this.ask(flags, placeQuestion(dir, isJs), defaultPlace(isJs)));
  }

  async finish(folder: Folder, { inside, flags, report, agents, manager }: Finish): Promise<Installed> {
    const scripts = await this.addScripts(folder, inside, report);
    await this.ignoreFiles(folder.path, inside, report);
    const tools = await this.agents.install(agents, report);
    const noted = await this.noteForAgents(folder.dir, inside, report);
    if (!flags.has('no-install')) await this.installPackages(manager, this.project.locate(parentOf(scripts.file)));
    this.output.write(DONE_LINE);
    report.say();
    const typescriptLine = (await exists(this.project, TSCONFIG_JSON)) ? typescriptProjectLine(folder.path) : undefined;
    for (const line of finishLines(folder.path, scripts.run, tools, noted, typescriptLine)) this.output.write(line);
    return { scriptsFile: scripts.file, tools, noted };
  }
}

/** Creates design/ from the example design of the package, with the scripts, the .gitignore lines, the skills and the review agent. */
export class InitUseCase {
  readonly install: DesignInstall;

  constructor(ports: DesignPorts) {
    this.install = new DesignInstall(ports);
  }

  /**
   * `args`: the arguments after `init` (--empty, --root, --inside, --dir <name>, --agents <tools>, --yes, --no-install).
   *   A --dir that leaves the repository (an absolute path, a drive letter, a `..`) is the `setup-dir` error, before anything is read or
   *   written; one that is the repository itself (`.`) is refused as 0.1.x did: `setup-design-exists`. A folder the scripts of the
   *   repository's package.json cannot name is the `setup-script-dir` error, before anything is written. So is a package.json,
   *   .gitignore or agent instructions file of the repository that is not UTF-8 (`file-not-utf8`, before anything is copied),
   *   and a package.json of the repository that is not JSON (`file-not-json`, with --inside too: its name is copied).
   *   What is wrong in the arguments (an unknown one, a value missing, an unknown --agents tool) and npm's dry run, which `init`
   *   does not have, are refused first of all.
   */
  async execute({ args, npmDryRun }: SetupInput): Promise<InitResult> {
    const { flags, values, agents: named } = setupOptions('init', args, npmDryRun);
    const dir = designDirOption(values.dir);
    const path = checkedDesignDir(dir);
    const { project, output } = this.install;
    if ((await exists(project, pathIn(path, 'toolkit'))) && (await exists(project, pathIn(path, `content/${LAYOUT.designFile}`)))) throw clonedToolkitError(dir);
    if (await exists(project, path)) throw designExistsError(dir);
    const inside = await this.install.placeOf({ dir, path }, flags);
    // the repository's package.json even with --inside: its name is copied into design.json
    await this.install.refuseUnusable(PACKAGE_JSON);
    const agents = await this.install.agents.prepare(named);
    const manager = await this.install.packageManager(inside ? pathIn(path, PACKAGE_JSON) : PACKAGE_JSON, [inside ? path : '']);
    const report = makeReport(output);
    await this.install.copyTemplate(path, flags.has('empty'));
    await this.install.describe(path);
    report.add(REPORT_VERBS.created, path, designNote(flags.has('empty')));
    return { dir, ...(await this.install.finish({ dir, path }, { inside, flags, report, agents, manager })) };
  }
}

/** Turns a design/ folder cloned from the toolkit (design/toolkit/ and design/content/) into this install. */
export class AdoptUseCase {
  readonly install: DesignInstall;

  constructor(ports: DesignPorts) {
    this.install = new DesignInstall(ports);
  }

  /**
   * `args`: the arguments after `adopt` (--dry-run, --yes, --root, --inside, --dir <name>, --agents <tools>, --no-install).
   * Gives `adopted: false` for a dry run (asked, or by npm's own option) and when the owner answered no. What is wrong in the
   * arguments (an unknown one, a value missing, an unknown --agents tool) is refused first of all. A --dir that leaves the
   * repository, or is the repository itself, is the `setup-dir` error, before anything is read or written. A folder the
   * scripts of the repository's package.json cannot name is the `setup-script-dir` error, after the summary and the answer,
   * before anything is moved or written. So is a package.json (the one of content/ with --inside), .gitignore or agent
   * instructions file that is not UTF-8 (`file-not-utf8`), and that package.json when it is not JSON (`file-not-json`); a dry
   * run announces neither.
   */
  async execute({ args, npmDryRun }: SetupInput): Promise<AdoptResult> {
    const { flags, values, agents: named, dryRunFromNpm } = setupOptions('adopt', args, npmDryRun);
    const { project, output } = this.install;
    const dir = designDirOption(values.dir);
    const path = checkedDesignDir(dir);
    if (path === '') throw setupDirError(dir);
    const { entries, copies } = await this.#whatMoves(dir, path);
    output.write(adoptSummary(dir, entries, copies));
    if (flags.has('dry-run')) {
      output.write(adoptDryRunLine(dryRunFromNpm));
      return { adopted: false };
    }
    if (adoptStops(await this.install.ask(flags, ADOPT_QUESTION, flags.has('yes') ? 'y' : 'n'), flags.has('yes'))) {
      output.write(ADOPT_STOPPED_LINE);
      return { adopted: false };
    }
    const inside = await this.install.placeOf({ dir, path }, flags);
    // with --inside, the package.json of content/ becomes the design's own
    const packageSource = inside ? `${path}/content/${PACKAGE_JSON}` : PACKAGE_JSON;
    await this.install.refuseUnusable(packageSource);
    const agents = await this.install.agents.prepare(named);
    // before the move: it removes the lock files of design/; that of content/ stays, so it is looked for first
    const manager = await this.install.packageManager(packageSource, inside ? [`${path}/content`, path] : ['']);
    const report = makeReport(output);
    await this.#move(dir, path, entries, copies, report);
    await this.#forgetClonedRule(path);
    await this.install.finish({ dir, path }, { inside, flags, report, agents, manager });
    return { adopted: true };
  }

  // what moves up (the entries of content/) and what goes (the copy of the toolkit and its repository files); refuses a clash
  async #whatMoves(dir: string, path: string) {
    const { project } = this.install;
    const content = `${path}/content`;
    if (!(await exists(project, `${content}/${LAYOUT.designFile}`)) || !(await exists(project, `${path}/toolkit`))) throw nothingToAdoptError(dir);
    const entries = (await project.list(content)).sort(byName).map((entry) => entry.name);
    const clash: string[] = [];
    for (const name of entries) if (await exists(project, `${path}/${name}`)) clash.push(name);
    const clashing = adoptClash(entries, (name) => clash.includes(name));
    if (clashing.length) throw adoptClashError(dir, clashing);
    return { entries, copies: adoptedCopies((await project.list(path)).sort(byName).map((entry) => entry.name)) };
  }

  async #move(dir: string, path: string, entries: string[], copies: string[], report: Report) {
    const { project } = this.install;
    const content = `${path}/content`;
    for (const name of entries) await project.move(`${content}/${name}`, `${path}/${name}`);
    await project.removeFolder(content);
    for (const name of copies) await removeAny(project, `${path}/${name}`);
    report.add(REPORT_VERBS.moved, path, adoptedNote(dir));
    for (const name of copies) report.add(REPORT_VERBS.removed, `${path}/${name}`);
  }

  // the rule of the cloned layout for the screenshots matches nothing anymore: it goes (finish adds the new one)
  async #forgetClonedRule(path: string) {
    const { project, output } = this.install;
    const ignore = (await project.readToEdit('.gitignore')) ?? '';
    const { text: cleaned, changed } = withoutClonedRule(ignore, path);
    if (changed) await project.write('.gitignore', cleaned);
    if (cleaned.includes(`${path}/content/`)) output.write(staleIgnoreLine(path));
  }
}

/** Puts the skills and the review agent where each agent tool reads them (again, after an update). */
export class InstallSkillsUseCase {
  readonly agents: AgentInstall;

  constructor(ports: AgentPorts) {
    this.agents = new AgentInstall(ports);
  }

  /**
   * `args`: the arguments after `skills` (--agents <tools>). Gives the agent tools the skills went to. What is wrong in the
   * arguments and npm's dry run, which `skills` does not have, are refused before anything is read.
   */
  async execute({ args, npmDryRun }: SetupInput): Promise<InstallSkillsResult> {
    const { agents: named } = setupOptions('skills', args, npmDryRun);
    const report = makeReport(this.agents.output);
    const tools = await this.agents.install(await this.agents.prepare(named), report);
    report.say();
    if (!tools.length) this.agents.output.write(noToolLine());
    return { tools };
  }
}
