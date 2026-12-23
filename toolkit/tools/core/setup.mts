// Pure rules of `dezaign init`, `adopt` and `skills`: reading the options, choosing the agent tools, turning an agent file
// into the one of another tool. No I/O (app/setup does the files and the questions).
import { flagsOf, isDryRunFromNpm, isNpmOptionOn, npmDryRunLine, readArguments, valueOf } from './command-line.mjs';
import type { AcceptedArguments } from './command-line.mjs';
import { isDamaged } from './damaged.mjs';
import { PACKAGED_DESIGN_DIR } from './design-location.mjs';
import { DesignError } from './errors.mjs';
import { ARCHITECTURE_LAYOUT, LAYOUT, PRIVATE_FILES, SHOT_FOLDERS, UI_LAYOUT, cleanSegments, isPrivateName, joinPath, uiPath } from './layout.mjs';
import { keysFile, languageOf, textsFile } from './text-files.mjs';
import type { RawDesign } from '../../lib/core/design-config.js';

/** The agent tools the toolkit installs its agent for. */
export const AGENT_TOOLS = Object.freeze(['claude', 'codex'] as const);
export type AgentTool = (typeof AGENT_TOOLS)[number];

/** An agent file as its parts: the fields of its front matter and the text below. */
export interface Agent {
  fields: Record<string, string>;
  body: string;
}

const rootInsideError = () => new DesignError('setup-root-inside', '--root or --inside, not both');

const noDryRunError = (command: SetupCommand) =>
  new DesignError('setup-no-dry-run', `${command} has no dry run, and npm's dry-run option is on: nothing was written. To run it for real: run it again with npm's --no-dry-run option (before the command name with npx)`, { command });

export type SetupCommand = 'init' | 'adopt' | 'skills';

const PLACE_FLAGS = ['--root', '--inside', '--yes'] as const;
const INSTALL_VALUES = { '--agents': 'claude', '--dir': 'design' } as const;
const SETUP_HINT = 'dezaign help';

const SETUP_ARGUMENTS: Readonly<Record<SetupCommand, AcceptedArguments>> = Object.freeze({
  init: { flags: [...PLACE_FLAGS, '--empty', '--no-install'], values: INSTALL_VALUES, words: false, hint: SETUP_HINT },
  adopt: { flags: ['--dry-run', ...PLACE_FLAGS, '--no-install'], values: INSTALL_VALUES, words: false, hint: SETUP_HINT },
  skills: { values: { '--agents': INSTALL_VALUES['--agents'] }, words: false, hint: SETUP_HINT },
});

/**
 * The options of a setup command, all of them checked before the command does anything.
 * @param npmDryRun `npm_config_dry_run`: a dry run for `adopt`; `init` and `skills`, which have none, are refused
 * @returns `flags` and `values` without their dashes; `agents`: the tools named by --agents, null when they are to be found
 *   in the repository; `dryRunFromNpm`: the dry run comes from npm alone
 */
export function setupOptions(command: SetupCommand, args: string[], npmDryRun?: string) {
  const read = readArguments(args, SETUP_ARGUMENTS[command]);
  const flags = new Set(flagsOf(read).map((flag) => flag.slice(2)));
  if (flags.has('root') && flags.has('inside')) throw rootInsideError();
  const dryRunFromNpm = command === 'adopt' && isDryRunFromNpm(flags.has('dry-run'), npmDryRun);
  if (dryRunFromNpm) flags.add('dry-run');
  const values = { agents: valueOf(read, '--agents'), dir: valueOf(read, '--dir') };
  // an empty --agents "" finds the tools, as before
  const agents = values.agents ? namedAgentTools(values.agents) : null;
  if (command !== 'adopt' && isNpmOptionOn(npmDryRun)) throw noDryRunError(command);
  return { flags, values, agents, dryRunFromNpm };
}

/** The agent tools named by --agents (an error for an unknown name). */
export function namedAgentTools(agents: string): AgentTool[] {
  const named = agents.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  // `as`: widened to ask about any text
  const unknown = named.filter((name) => !(AGENT_TOOLS as readonly string[]).includes(name));
  if (unknown.length) throw new DesignError('setup-agent-tool', `unknown agent tool: ${unknown.join(', ')} (${AGENT_TOOLS.join(', ')})`, { unknown });
  return named as AgentTool[]; // checked just above
}

/** What each agent tool leaves in a repository (the names the command looks for, in this order). */
export const AGENT_TOOL_MARKERS = Object.freeze({ claude: Object.freeze(['.claude', 'CLAUDE.md']), codex: Object.freeze(['.codex', 'AGENTS.md']) } satisfies Record<AgentTool, readonly string[]>);

/** The agent tools found in a repository, from what it holds (`has` tells whether a name of AGENT_TOOL_MARKERS is there). */
export const foundAgentTools = (has: (name: string) => boolean) => AGENT_TOOLS.filter((tool) => AGENT_TOOL_MARKERS[tool].some(has));

/** An agent file (Markdown with a front matter, Claude Code's format) as its parts. */
export function parseAgent(text: string): Agent {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  const fields: Record<string, string> = {};
  for (const line of (match?.[1] ?? '').split(/\r?\n/)) {
    const field = /^([\w-]+):\s*(.*)$/.exec(line);
    // `!`: the pattern has both groups
    if (field) fields[field[1]!] = field[2]!.trim();
  }
  return { fields, body: (match?.[2] ?? text).trim() };
}

/** The same agent for Codex: one TOML file (name, description, developer_instructions); a reviewer that never writes is read-only. */
export function codexAgent({ fields, body }: Agent) {
  const readOnly = /\b(Edit|Write)\b/.test(fields.disallowedTools ?? '');
  const instructions = body.includes("'''") ? `"""\n${body.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"')}\n"""` : `'''\n${body}\n'''`;
  return [
    `# The ${fields.name} agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit's own file:`,
    '# run dezaign skills again after an update of the package rather than editing it.',
    `name = ${JSON.stringify(fields.name)}`,
    `description = ${JSON.stringify(fields.description ?? '')}`,
    ...(readOnly ? ['sandbox_mode = "read-only"'] : []),
    `developer_instructions = ${instructions}`,
    '',
  ].join('\n');
}

// -- what init, adopt and skills decide (texts and lists; app/setup does the files, the git and package manager calls and the questions)

/** The commands of the toolkit that get a script in the package.json of the project. */
export const TOOL_SCRIPTS = Object.freeze(['check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate', 'skills']);

/** Whether a file of the example design is copied (its screenshots, delivery records and private files are not); the path is from the design, with `/`. */
export const isTemplateFile = (path: string) => !path.split('/').some((name) => name === UI_LAYOUT.screenshots || name === LAYOUT.delivery || isPrivateName(name));

/** The folders made empty in the new design for the screenshots. */
export const SCREENSHOT_FOLDERS = Object.freeze([...new Set(Object.values(SHOT_FOLDERS))]);
/** The folders of the example that an empty design does not keep (each gets a .gitkeep). */
export const EXAMPLE_FOLDERS = Object.freeze([uiPath(UI_LAYOUT.pages), uiPath(UI_LAYOUT.components), LAYOUT.wireframes, LAYOUT.diagrams, LAYOUT.architectureDocs, LAYOUT.documents]);
/** The components index of an empty design. */
export const EMPTY_COMPONENTS_INDEX = '// Registers every component. A new component adds its import here and its stylesheet in components.css.\n// A component written in <id>.ts is imported as <id>.js: the local server compiles it.\n';
/** The components stylesheet of an empty design. */
export const EMPTY_COMPONENTS_CSS = '/* Every component stylesheet. A new component adds its line here and its import in index.js. */\n';

/** The empty text of a text file of `i18n/` (keys.ts, <lang>.ts or a .json file), null for another file. */
export function emptiedTextFile(name: string) {
  if (name.endsWith('.json')) return '{}\n';
  if (name === UI_LAYOUT.textKeys) return keysFile([], '\n');
  const lang = languageOf(name, 'typed');
  return lang === null ? null : textsFile(lang, {}, [], '\n');
}

/** design.json of a new design: the name of the application and the design owner (when git knows one, undamaged) over the example's. */
export const describedDesign = (design: RawDesign, projectName: string | undefined, folderName: string, owner: string | undefined): RawDesign => ({ ...design, name: projectName ?? folderName, ...(owner && !isDamaged(owner) ? { owner } : {}) });
/** design.json of an empty design: no page, no component. */
export const emptiedDesign = (design: RawDesign): RawDesign => ({ ...design, pages: [], components: [] });

/** The package.json made when the project has none: for design/ (`inside`) or for the repository. */
export const newPackageJson = (inside: boolean, folderName: string) => (inside ? { name: `${folderName}-design`, private: true } : { name: folderName, private: true });

/**
 * The command a script of the project starts with. A script of the repository's package.json runs from the repository, where only
 * `design/` is found by itself: another folder is named with --content.
 * @param path the folder of the design (designDirPath), checked by checkScriptDir
 */
export const dezaignCommand = (inside: boolean, path: string) => (inside || path === PACKAGED_DESIGN_DIR ? 'dezaign' : `dezaign --content "${path}"`);

/** The scripts to add: `serve` and the commands by their names inside design/, `design` and `design:<command>` in the repository's package.json. */
export const wantedScripts = (inside: boolean, path: string): Record<string, string> => {
  const command = dezaignCommand(inside, path);
  const serveName = inside ? 'serve' : 'design';
  const prefix = inside ? '' : 'design:';
  return { [serveName]: `${command} serve`, ...Object.fromEntries(TOOL_SCRIPTS.map((name) => [`${prefix}${name}`, `${command} ${name}`])) };
};

/**
 * What the wanted scripts change in the `scripts` of a package.json: the ones to set (each as [name, command]), and the names of the
 * project's own scripts that are kept because their command differs. Only reads `existing` (the command sets the scripts, as 0.1.x
 * did: `scripts` that is a text, a number or true stops the command with the TypeError of the assignment).
 * @param existing the "scripts" of the project, not checked
 */
export function scriptChanges(existing: Record<string, unknown>, wanted: Record<string, string>) {
  const set: [string, string][] = [];
  const kept: string[] = [];
  for (const [name, command] of Object.entries(wanted)) {
    if (existing[name] && existing[name] !== command) kept.push(name);
    else set.push([name, command]);
  }
  return { set, kept };
}

/** The name of the toolkit among the dependencies of a package.json. */
export const TOOLKIT_PACKAGE = 'dezaign-toolkit';
/** The devDependencies with the toolkit at the version written. */
export const withToolkit = (devDependencies: Record<string, string> | undefined, spec: string) => ({ ...(devDependencies ?? {}), [TOOLKIT_PACKAGE]: spec });

// what a version or a tag of the registry is made of (what starts with a dot is a folder)
const REGISTRY_SPEC = /^(?!\.)[\w .+^~<>=|*,-]*$/;
const TARBALL_NAME = /\.(tgz|tar|tar\.gz)$/i;
// another package of the registry
const NPM_ALIAS = /^npm:/i;
const isRegistrySpec = (spec: string) => NPM_ALIAS.test(spec) || (REGISTRY_SPEC.test(spec) && !TARBALL_NAME.test(spec));

/**
 * Whether a declared toolkit stays as it is: it does not come from the registry (file:, link:, workspace:, catalog:, git, a URL,
 * a path).
 * @param declared the "dezaign-toolkit" of a list of dependencies, not checked
 * @param explicit a version was asked by DEZAIGN_SPEC: it is written whatever is declared
 */
export const keepsToolkit = (declared: unknown, explicit: boolean): declared is string => !explicit && typeof declared === 'string' && !isRegistrySpec(declared.trim());

/** The version to write for the toolkit: the declared one when it is kept (keepsToolkit), else `written`. */
export const toolkitSpec = (declared: unknown, written: string, explicit: boolean) => (keepsToolkit(declared, explicit) ? declared : written);

/**
 * The devDependencies to write for the toolkit, or null when the one "dependencies" declares is kept: none is added. With an
 * explicit version, that of "dependencies" stays as it is and the asked one is added to the devDependencies.
 * @param dependencies the "dependencies" of the package.json, not checked
 * @param written the version to write when no declared one is kept
 */
export function devDependenciesWithToolkit(dependencies: Record<string, unknown> | undefined, devDependencies: Record<string, string> | undefined, written: string, explicit: boolean) {
  if (keepsToolkit(dependencies?.[TOOLKIT_PACKAGE], explicit)) return null;
  return withToolkit(devDependencies, toolkitSpec(devDependencies?.[TOOLKIT_PACKAGE], written, explicit));
}

/** The package managers that can install what the package.json asks. */
export const PACKAGE_MANAGERS = Object.freeze(['npm', 'pnpm', 'yarn', 'bun'] as const);
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/** The lock files that show a package manager other than npm (the names the command looks for). */
export const LOCK_FILES = Object.freeze({ pnpm: Object.freeze(['pnpm-lock.yaml']), yarn: Object.freeze(['yarn.lock']), bun: Object.freeze(['bun.lock', 'bun.lockb']) } satisfies Partial<Record<PackageManager, readonly string[]>>);
/** Every one of those names. */
export const LOCK_FILE_NAMES: readonly string[] = Object.freeze(Object.values(LOCK_FILES).flat());

/**
 * The package manager of the folder of a package.json: the one its "packageManager" names (`<name>@<version>`), else the one of
 * its lock file (pnpm, yarn, then bun), else npm.
 * @param declared the "packageManager" of the package.json, not checked
 * @param has tells whether a name of LOCK_FILES is in that folder
 */
export function packageManagerOf(declared: unknown, has: (name: string) => boolean): PackageManager {
  const name = typeof declared === 'string' ? declared.split('@', 1)[0] : undefined;
  const named = PACKAGE_MANAGERS.find((manager) => manager === name);
  if (named) return named;
  return PACKAGE_MANAGERS.find((manager) => manager !== 'npm' && LOCK_FILES[manager].some(has)) ?? 'npm';
}

/** The note of the report for the package.json; `added`: false when the toolkit it declares elsewhere is kept. */
export const scriptsNote = (inside: boolean, added = true) => `scripts ${inside ? 'serve, check…' : 'design, design:check…'}${added ? ' and the devDependency dezaign-toolkit' : ''}`;
/** The command that starts the design. */
export const runCommand = (inside: boolean, dir: string) => (inside ? `cd ${dir} && npm run serve` : 'npm run design');
/** The line saying which scripts of the project were kept; `command` is that of dezaignCommand. */
export const keptScriptsLine = (kept: string[], command: string) => `Kept the project's own scripts ${kept.join(', ')} (${command} <command> does the same).`;

/** A line of the report of what was done: the verb, the path (from the repository, with `/`), and a note. */
export const reportLine = (verb: string, shown: string, note = '') => `  ${verb.padEnd(9)} ${shown}${note ? `  (${note})` : ''}`;

/** A folder path as a .gitignore pattern names it: `[ ] * ?`, and a `#` or `!` at its start, are taken as written. */
export const ignorePatternPath = (path: string) => path.replace(/[[\]*?]/g, '\\$&').replace(/^[#!]/, '\\$&');
/**
 * The .gitignore lines the design needs and the text has not got, made from `path` (designDirPath): git applies no rule that
 * starts with `./` or holds `\\`, as the value of --dir may. The folder is escaped (ignorePatternPath).
 */
export function missingIgnoreLines(text: string, inside: boolean, path: string) {
  const folder = ignorePatternPath(path);
  const needed = [joinPath(folder, `*/${ARCHITECTURE_LAYOUT.screenshots}/*`), joinPath(folder, `**/${PRIVATE_FILES}`), ...(inside ? [joinPath(folder, 'node_modules/')] : [])];
  const written = text.split(/\r?\n/);
  return needed.filter((line) => !written.includes(line));
}
/** The .gitignore with the block of the missing lines added (after a blank line). */
export function withIgnoreBlock(text: string, lines: string[], inside: boolean) {
  const block = `# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (${PRIVATE_FILES}) are never committed${inside ? '; the package of design/' : ''}\n${lines.join('\n')}\n`;
  return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${text ? '\n' : ''}${block}`;
}
/** The .gitignore of a cloned design (`path`: designDirPath) without the rule of the cloned layout (it matches nothing once adopted); `changed` tells whether a line went. */
export function withoutClonedRule(ignore: string, path: string) {
  const text = ignore.split(/\r?\n/).filter((line) => line.trim() !== `${path}/content/*/${ARCHITECTURE_LAYOUT.screenshots}/*`).join('\n');
  return { text, changed: text !== ignore.replace(/\r\n/g, '\n') };
}
/** The line telling that the .gitignore still names the cloned layout. */
export const staleIgnoreLine = (path: string) => `.gitignore still names ${path}/content/: look at those lines.`;

/** The names of the skills folders of the toolkit are copied to: the .agents/ convention, and Claude Code's own. */
export const skillTargets = (tools: AgentTool[]) => ['.agents/skills', ...(tools.includes('claude') ? ['.claude/skills'] : [])];
/** The agent files of the package among the names of its folder. */
export const agentFiles = (names: string[]) => names.filter((file) => file.endsWith('.md'));
/** Where an agent file goes, from the repository: [path with `/`, content], for each tool found (else the .agents/ convention). */
export function agentTargets(tools: AgentTool[], file: string, text: string, agent: Agent) {
  const name = agent.fields.name ?? file.slice(0, -'.md'.length);
  const targets: [string, string][] = [];
  if (tools.includes('claude')) targets.push([`.claude/agents/${file}`, text]);
  if (tools.includes('codex')) targets.push([`.codex/agents/${name}.toml`, codexAgent(agent)]);
  if (!targets.length) targets.push([`.agents/agents/${file}`, text]);
  return targets;
}

/** The note for the agents, put between markers in the instructions files of the repository. */
export function agentNote(dir: string, inside: boolean) {
  const run = inside ? `in ${dir}/: npm run serve, npm run check, npm run shoot` : 'npm run design, npm run design:check, npm run design:shoot';
  return [
    '<!-- dezaign:start -->',
    '## Design',
    `The design is in \`${dir}/\` (Dezaign Toolkit, the npm package dezaign-toolkit: the toolkit itself is in node_modules, never copied here). Read the skills \`design-toolkit\` and \`design-prototyping\` before any design work and before implementing a screen. Commands: ${run} (or npx dezaign help).`,
    '<!-- dezaign:end -->',
  ].join('\n');
}
/** The instructions files that may hold the note. */
export const NOTE_FILES = Object.freeze(['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);
/** A file's text with the note: the note between its markers replaced, else added at the end. */
export function withAgentNote(text: string, note: string) {
  const markers = /<!-- dezaign:start -->[\s\S]*?<!-- dezaign:end -->/;
  return markers.test(text) ? text.replace(markers, note) : `${text}${text.endsWith('\n') ? '' : '\n'}\n${note}\n`;
}

/** The question about where the scripts go, with its default answer. */
export const placeQuestion = (dir: string, isJs: boolean) => `Scripts and dependency: in the repository's package.json (a JavaScript project) or in ${dir}/package.json (any other)? [${isJs ? 'ROOT/inside' : 'root/INSIDE'}]`;
/** Whether the answer chooses design/package.json (it starts with i). */
export const isInsideAnswer = (answer: string) => answer.toLowerCase().startsWith('i');
/** The answer when nobody is asked. */
export const defaultPlace = (isJs: boolean) => (isJs ? 'root' : 'inside');

/** The end of the advice about a tsconfig.json of the project, shared with `migrate`. */
export const TSCONFIG_ADVICE_END = '(if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';

/** What `init` and `adopt` say when the repository has a tsconfig.json of its own: its type check would read the design. */
export const typescriptProjectLine = (dir: string) => `This project has a tsconfig.json: if it covers ${dir}/, add "${dir}" to its "exclude" ${TSCONFIG_ADVICE_END}`;

/**
 * What `init` and `adopt` say after its report, from what was found (`dir`: the folder of the design, as its path; `noted`: how many instructions files have the note;
 * `typescriptLine`: the line of typescriptProjectLine, when the repository has a tsconfig.json).
 */
export function finishLines(dir: string, run: string, tools: AgentTool[], noted: number, typescriptLine?: string) {
  return [
    `\nNext: ${run}, then open http://localhost:4300/`,
    ...(!tools.length ? ['No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.'] : []),
    ...(!noted ? [`No AGENTS.md nor CLAUDE.md here: tell your agents the design is in ${dir}/ and to read the skills design-toolkit and design-prototyping.`] : []),
    ...(typescriptLine ? [typescriptLine] : []),
    'Nothing was committed: look at the change (git status), then commit it.',
  ];
}
/** What `skills` says when no agent tool is found. */
export const noToolLine = () => 'No agent tool found: --agents claude,codex puts the review agent where yours reads it.';

/** The folder name asked by --dir, without its closing slashes (design by default). It is the text the messages and the note for the agents show; the scripts and the .gitignore lines use its path (designDirPath). */
export const designDirOption = (value: string | undefined) => (value ?? PACKAGED_DESIGN_DIR).replace(/[\\/]+$/, '');

/** The folder name asked by --dir as a path of the file ports: `/` for `\\`, no empty segment, no `.` ('' is the root of the repository). */
export const designDirPath = (dir: string) => cleanSegments(dir.replace(/\\/g, '/'));

/** The refusal of a --dir that is not a folder inside the repository. */
export const setupDirError = (dir: string) => new DesignError('setup-dir', `--dir ${dir}: a folder inside the repository is needed (no absolute path, no drive letter, no ..)`, { dir });

/**
 * The path of the folder asked by --dir (`designDirPath`); refuses a value that leaves the repository (an absolute path, a drive
 * letter, a UNC path, a `..` segment) before anything is read or written.
 * @param dir the value of designDirOption
 */
export function checkedDesignDir(dir: string) {
  if (/^[\\/]|^[A-Za-z]:/.test(dir) || dir.split(/[\\/]/).includes('..')) throw setupDirError(dir);
  return designDirPath(dir);
}

// The characters of a folder a script can name between double quotes and that both cmd and sh leave as written. No escape works in
// both, so any other name is refused.
const SCRIPT_PATH = /^[\p{L}\p{M}\p{N} ._\-+@(),&'/]+$/u;

/** The refusal of a --dir whose name a script of the repository's package.json cannot hold. */
export const scriptDirError = (dir: string) => new DesignError('setup-script-dir', `--dir ${dir}: the scripts of the repository's package.json cannot name this folder (only letters, digits, spaces and . _ - + @ ( ) , & ' /): choose another name, or --inside`, { dir });

/**
 * Refuses, for the scripts of the repository's package.json, a folder whose name they cannot hold.
 * @param dir the value of designDirOption, as the message shows it
 * @param path the folder as the script writes it (designDirPath)
 */
export function checkScriptDir(dir: string, path: string, inside: boolean): void {
  if (!inside && !SCRIPT_PATH.test(path)) throw scriptDirError(dir);
}

/** The errors of `init` and `adopt` (the message is the text printed). */
export const clonedToolkitError = (dir: string) => new DesignError('setup-cloned-toolkit', `${dir}/ holds a toolkit cloned from its repository: npx dezaign-toolkit adopt turns it into this install`, { dir });
export const designExistsError = (dir: string) => new DesignError('setup-design-exists', `${dir}/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)`, { dir });
export const nothingToAdoptError = (dir: string) => new DesignError('setup-nothing-to-adopt', `no toolkit cloned in ${dir}/ (${dir}/toolkit/ and ${dir}/content/design.json): nothing to adopt`, { dir });
export const adoptClashError = (dir: string, clash: string[]) => new DesignError('setup-adopt-clash', `${dir}/ already has ${clash.join(', ')} next to content/: move them first`, { dir, clash });

/** What goes from a cloned design/: the copy of the toolkit and its repository files (`content` stays: it is what moves up). */
export const adoptedCopies = (names: string[]) => names.filter((name) => name !== 'content' && (/^(toolkit|\.agents|node_modules|README.*\.md|LICENSE|package(-lock)?\.json|\.gitignore|\.gitattributes)$/.test(name) || LOCK_FILE_NAMES.includes(name)));
/** The entries of content/ that would clash with what design/ holds already. */
export const adoptClash = (entries: string[], hasInDesign: (name: string) => boolean) => entries.filter((name) => hasInDesign(name) && name !== 'content');
/** What `adopt` is about to do. */
export const adoptSummary = (dir: string, entries: string[], copies: string[]) => `${dir}/content/ (${entries.join(', ')}) moves to ${dir}/;\nremoved from ${dir}/: ${copies.join(', ')} (the toolkit comes from the package from now on).`;
/** Whether the answer to "Go on?" stops `adopt` (anything but y, unless --yes). */
export const adoptStops = (answer: string, yes: boolean) => answer.toLowerCase()[0] !== 'y' && !yes;

// -- what the commands say and ask beyond the lines above (the texts of 0.1.x, one function per line)

/** The verbs of the report of what was done (the first column of a report line). */
export const REPORT_VERBS = Object.freeze({ created: 'created', changed: 'changed', skills: 'skills', agent: 'agent', moved: 'moved', removed: 'removed' });
/** The note of the report line of the new design. */
export const designNote = (empty: boolean) => (empty ? 'the design, empty' : 'the design, with its example pages: delete them once you have yours');
/** The note of the report line of an instructions file that got the note for the agents. */
export const AGENT_NOTE_REPORT = 'the note "Design" for the agents';
/** The note of the report line of an adopted design. */
export const adoptedNote = (dir: string) => `the design, from ${dir}/content/`;
/** A question as it is asked on the terminal (the answer is typed after the space). */
export const askPrompt = (question: string) => `${question} `;
/** The question of `adopt`. */
export const ADOPT_QUESTION = 'Go on? [y/N]';
const ADOPT_DRY_RUN_LINE = 'Dry run: nothing changed.';
/** The last line of a dry run of `adopt`. */
export const adoptDryRunLine = (fromNpm: boolean) => (fromNpm ? npmDryRunLine('nothing changed', 'adopt') : ADOPT_DRY_RUN_LINE);
/** The line when the owner stops `adopt`. */
export const ADOPT_STOPPED_LINE = 'Stopped: nothing changed.';
/** The line before the packages are installed in a folder. */
export const installLine = (manager: PackageManager, cwd: string) => `${manager} install in ${cwd}…`;
/**
 * The line when the install failed.
 * @param status the exit code of the package manager, null when it did not start or was stopped
 * @param error then why (it is not installed, a signal)
 */
export const installProblemLine = (manager: PackageManager, cwd: string, status: number | null, error?: string) => (status === null && error
  ? `${manager} install could not run (${error}): install ${manager} if it is missing, then run ${manager} install in ${cwd}.`
  : `${manager} install did not finish: run it again there.`);
/** The line before the report of what was done. */
export const DONE_LINE = '\nDone:';
