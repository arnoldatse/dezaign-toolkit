// Installs the design in a repository, when the toolkit is used as a package (bin/dezaign.mjs, the commands dezaign-toolkit and dezaign):
//   init    creates design/ from the example design (content/ of the package), adds the scripts to a package.json (the
//           repository's own for a JavaScript project, else design/package.json), the .gitignore lines, the skills and
//           the review agent, a short note in AGENTS.md / CLAUDE.md, then runs npm install. It never overwrites a design
//           nor a script of the project, and never commits.
//   adopt   a design/ folder cloned from the toolkit (design/toolkit/ and design/content/) becomes this install: the
//           design moves up to design/, the copy of the toolkit goes.
//   skills  puts the skills and the review agent where each agent tool reads them (again, after an update):
//           skills in .agents/skills/ (Codex and the tools of the .agents/ convention) and .claude/skills/ (Claude Code);
//           the agent in .claude/agents/<name>.md (Claude Code) and .codex/agents/<name>.toml (Codex), or .agents/agents/
//           when no such tool is found. The skills and agents of the toolkit are replaced; nothing else is touched.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { PACKAGE } from './paths.mjs';
import {
  EMPTY_COMPONENTS_CSS, EMPTY_COMPONENTS_INDEX, EXAMPLE_FOLDERS, NOTE_FILES, SCREENSHOT_FOLDERS, adoptClash, adoptClashError, adoptStops, adoptSummary,
  adoptedCopies, agentFiles, agentNote, agentTargets, clonedToolkitError, defaultPlace, describedDesign, designDirOption, designExistsError, emptiedDesign,
  finishLines, foundAgentTools, isInsideAnswer, isTemplateFile, keptScriptsLine, missingIgnoreLines, namedAgentTools, newPackageJson,
  noToolLine, nothingToAdoptError, options as coreOptions, parseAgent, placeQuestion, reportLine, runCommand, scriptsNote, skillTargets, staleIgnoreLine,
  scriptChanges, wantedScripts, withAgentNote, withIgnoreBlock, withToolkit, withoutClonedRule,
} from './core/setup.mjs';
import { LAYOUT, UI_LAYOUT, uiPath } from './core/layout.mjs';
import { legacy, toLegacy } from './legacy-error.mjs';

const TEMPLATE = join(PACKAGE, 'content');
const SOURCE_SKILLS = join(PACKAGE, '.agents', 'skills');
const SOURCE_AGENTS = join(PACKAGE, '.agents', 'agents');
const { version } = JSON.parse(await readFile(join(PACKAGE, 'package.json'), 'utf8'));
// the version written in the project's package.json (DEZAIGN_SPEC: another one, e.g. file:../dezaign-toolkit while testing)
const SPEC = process.env.DEZAIGN_SPEC ?? `^${version}`;
// -- options: --flag, --name value
function options(args) {
  return legacy(() => coreOptions(args));
}

const exists = (path) => existsSync(path);
const posix = (path) => path.split(sep).join('/');
const readJson = async (path, fallback) => JSON.parse(await readFile(path, 'utf8').catch(() => JSON.stringify(fallback)));
const writeJson = (path, data) => writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

// the repository's root: git's, else the folder that holds design.json's folder, else the current one
function repositoryRoot() {
  const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (git.status === 0 && git.stdout.trim()) return git.stdout.trim();
  return exists(join(process.cwd(), LAYOUT.designFile)) ? dirname(process.cwd()) : process.cwd();
}

async function ask(flags, question, fallback) {
  if (flags.has('yes') || !process.stdin.isTTY) return fallback;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await prompt.question(`${question} `)).trim();
  prompt.close();
  return answer || fallback;
}

// a report of what was done, said at the end
function makeReport(root) {
  const lines = [];
  return {
    add: (verb, path, note = '') => lines.push(reportLine(verb, posix(relative(root, path)) || '.', note)),
    say: () => console.log(lines.join('\n')),
  };
}

// -- the design: the example design of the package, without its screenshots nor its delivery records
async function copyTemplate(target, empty) {
  await cp(TEMPLATE, target, {
    recursive: true,
    filter: (source) => {
      return isTemplateFile(posix(relative(TEMPLATE, source)));
    },
  });
  for (const dir of SCREENSHOT_FOLDERS) await mkdir(join(target, dir), { recursive: true });
  await writeJson(join(target, LAYOUT.commentsFile), { comments: [] });
  if (!empty) return;
  // no example: no page, component, wireframe, diagram nor document; the tokens, styles, spec and texts stay as a start
  for (const dir of EXAMPLE_FOLDERS) {
    await rm(join(target, dir), { recursive: true, force: true });
    await mkdir(join(target, dir), { recursive: true });
    await writeFile(join(target, dir, '.gitkeep'), '');
  }
  const components = join(target, uiPath(UI_LAYOUT.components));
  await rm(join(components, '.gitkeep'), { force: true });
  await writeFile(join(components, 'index.js'), EMPTY_COMPONENTS_INDEX);
  await writeFile(join(components, 'components.css'), EMPTY_COMPONENTS_CSS);
  const texts = join(target, uiPath(UI_LAYOUT.i18n));
  for (const file of await readdir(texts)) await writeJson(join(texts, file), {});
  const design = await readJson(join(target, LAYOUT.designFile), {});
  await writeJson(join(target, LAYOUT.designFile), emptiedDesign(design));
}

// the application's name and the design owner, for design.json
async function describe(root, designDir) {
  const design = await readJson(join(designDir, LAYOUT.designFile), {});
  const project = await readJson(join(root, 'package.json'), null);
  const owner = spawnSync('git', ['config', 'user.name'], { encoding: 'utf8', cwd: root }).stdout?.trim();
  await writeJson(join(designDir, LAYOUT.designFile), describedDesign(design, project?.name, basename(root), owner));
}

// -- the scripts: in the repository's package.json (prefixed design) or in design/package.json (their plain names)
async function addScripts({ root, dir, designDir, inside, report }) {
  const file = inside ? join(designDir, 'package.json') : join(root, 'package.json');
  const created = !exists(file);
  const data = await readJson(file, newPackageJson(inside, basename(root)));
  data.scripts ??= {};
  const { set, kept } = scriptChanges(data.scripts, wantedScripts(inside));
  for (const [name, command] of set) data.scripts[name] = command;
  data.devDependencies = withToolkit(data.devDependencies, SPEC);
  await writeJson(file, data);
  report.add(created ? 'created' : 'changed', file, scriptsNote(inside));
  if (kept.length) console.log(keptScriptsLine(kept));
  return { file, run: runCommand(inside, dir) };
}

// -- the .gitignore lines: the screenshots (never committed), and design/node_modules when design/ has its package.json
async function ignoreFiles({ root, dir, inside, report }) {
  const file = join(root, '.gitignore');
  const text = await readFile(file, 'utf8').catch(() => '');
  const lines = missingIgnoreLines(text, dir, inside);
  if (!lines.length) return;
  await writeFile(file, withIgnoreBlock(text, lines, inside), 'utf8');
  report.add(text ? 'changed' : 'created', file);
}

// -- the agent tools: those named (--agents), else those found in the repository
function agentTools(root, values) {
  if (values.agents) return legacy(() => namedAgentTools(values.agents));
  return foundAgentTools((name) => exists(join(root, name)));
}

async function installAgents(root, values, report) {
  const tools = agentTools(root, values);
  const skills = (await readdir(SOURCE_SKILLS, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const skillDirs = skillTargets(tools).map((path) => join(root, ...path.split('/')));
  for (const dir of skillDirs) {
    for (const name of skills) {
      await rm(join(dir, name), { recursive: true, force: true });
      await cp(join(SOURCE_SKILLS, name), join(dir, name), { recursive: true });
    }
    report.add('skills', dir, skills.join(', '));
  }
  const agents = agentFiles(await readdir(SOURCE_AGENTS).catch(() => []));
  for (const file of agents) {
    const text = await readFile(join(SOURCE_AGENTS, file), 'utf8');
    const agent = parseAgent(text);
    for (const [shown, content] of agentTargets(tools, file, text, agent)) {
      const path = join(root, ...shown.split('/'));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, 'utf8');
      report.add('agent', path);
    }
  }
  return tools;
}

// -- the note for the agents, in the instructions files the repository has (between markers, replaced on each run)
async function noteForAgents({ root, dir, inside, report }) {
  const note = agentNote(dir, inside);
  const files = NOTE_FILES.map((name) => join(root, name)).filter(exists);
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    const next = withAgentNote(text, note);
    if (next !== text) {
      await writeFile(file, next, 'utf8');
      report.add('changed', file, 'the note "Design" for the agents');
    }
  }
  return files.length;
}

function npmInstall(cwd) {
  console.log(`npm install in ${cwd}…`);
  const result = spawnSync('npm', ['install'], { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) console.log('npm install did not finish: run it again there.');
}

// where the scripts go: --root, --inside, else the question (default: the repository's package.json when it has one)
async function placeOf(root, dir, flags) {
  if (flags.has('root')) return false;
  if (flags.has('inside')) return true;
  const isJs = exists(join(root, 'package.json'));
  return isInsideAnswer(await ask(flags, placeQuestion(dir, isJs), defaultPlace(isJs)));
}

async function finish({ root, dir, designDir, inside, flags, values, report }) {
  const scripts = await addScripts({ root, dir, designDir, inside, report });
  await ignoreFiles({ root, dir, inside, report });
  const tools = await installAgents(root, values, report);
  const noted = await noteForAgents({ root, dir, inside, report });
  if (!flags.has('no-install')) npmInstall(dirname(scripts.file));
  console.log('\nDone:');
  report.say();
  for (const line of finishLines(scripts.run, tools, noted)) console.log(line);
}

// -- the commands
export async function init(args) {
  const { flags, values } = options(args);
  const root = repositoryRoot();
  const dir = designDirOption(values.dir);
  const designDir = join(root, dir);
  if (exists(join(designDir, 'toolkit')) && exists(join(designDir, 'content', LAYOUT.designFile))) throw toLegacy(clonedToolkitError(dir));
  if (exists(designDir)) throw toLegacy(designExistsError(dir));
  const inside = await placeOf(root, dir, flags);
  const report = makeReport(root);
  await copyTemplate(designDir, flags.has('empty'));
  await describe(root, designDir);
  report.add('created', designDir, flags.has('empty') ? 'the design, empty' : 'the design, with its example pages: delete them once you have yours');
  await finish({ root, dir, designDir, inside, flags, values, report });
}

export async function adopt(args) {
  const { flags, values } = options(args);
  const root = repositoryRoot();
  const dir = designDirOption(values.dir);
  const designDir = join(root, dir);
  const content = join(designDir, 'content');
  if (!exists(join(content, LAYOUT.designFile)) || !exists(join(designDir, 'toolkit'))) throw toLegacy(nothingToAdoptError(dir));
  const entries = await readdir(content);
  const clash = adoptClash(entries, (name) => exists(join(designDir, name)));
  if (clash.length) throw toLegacy(adoptClashError(dir, clash));
  // what goes: the copy of the toolkit and its repository files; the design stays, one level up
  const copies = adoptedCopies(await readdir(designDir));
  console.log(adoptSummary(dir, entries, copies));
  if (flags.has('dry-run')) return console.log('Dry run: nothing changed.');
  if (adoptStops(await ask(flags, 'Go on? [y/N]', flags.has('yes') ? 'y' : 'n'), flags.has('yes'))) return console.log('Stopped: nothing changed.');
  const inside = await placeOf(root, dir, flags);
  const report = makeReport(root);
  for (const name of entries) await rename(join(content, name), join(designDir, name));
  await rm(content, { recursive: true, force: true });
  for (const name of copies) await rm(join(designDir, name), { recursive: true, force: true });
  report.add('moved', designDir, `the design, from ${dir}/content/`);
  for (const name of copies) report.add('removed', join(designDir, name));
  // the rule of the cloned layout for the screenshots matches nothing anymore: it goes (finish adds the new one)
  const ignoreFile = join(root, '.gitignore');
  const ignore = await readFile(ignoreFile, 'utf8').catch(() => '');
  const { text: cleaned, changed } = withoutClonedRule(ignore, dir);
  if (changed) await writeFile(ignoreFile, cleaned, 'utf8');
  if (cleaned.includes(`${dir}/content/`)) console.log(staleIgnoreLine(dir));
  await finish({ root, dir, designDir, inside, flags, values, report });
}

export async function skills(args) {
  const { values } = options(args);
  const root = repositoryRoot();
  const report = makeReport(root);
  const tools = await installAgents(root, values, report);
  report.say();
  if (!tools.length) console.log(noToolLine());
}
