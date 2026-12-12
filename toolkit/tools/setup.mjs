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

const TEMPLATE = join(PACKAGE, 'content');
const SOURCE_SKILLS = join(PACKAGE, '.agents', 'skills');
const SOURCE_AGENTS = join(PACKAGE, '.agents', 'agents');
const { version } = JSON.parse(await readFile(join(PACKAGE, 'package.json'), 'utf8'));
// the version written in the project's package.json (DEZAIGN_SPEC: another one, e.g. file:../dezaign-toolkit while testing)
const SPEC = process.env.DEZAIGN_SPEC ?? `^${version}`;
const TOOL_SCRIPTS = ['check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate', 'skills'];
const AGENT_TOOLS = ['claude', 'codex'];

// -- options: --flag, --name value
function options(args) {
  const flags = new Set();
  const values = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (['--agents', '--dir'].includes(arg)) values[arg.slice(2)] = args[(index += 1)];
    else if (arg.startsWith('--')) flags.add(arg.slice(2));
    else throw new Error(`unknown argument "${arg}" (dezaign help)`);
  }
  if (flags.has('root') && flags.has('inside')) throw new Error('--root or --inside, not both');
  return { flags, values };
}

const exists = (path) => existsSync(path);
const posix = (path) => path.split(sep).join('/');
const readJson = async (path, fallback) => JSON.parse(await readFile(path, 'utf8').catch(() => JSON.stringify(fallback)));
const writeJson = (path, data) => writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

// the repository's root: git's, else the folder that holds design.json's folder, else the current one
function repositoryRoot() {
  const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (git.status === 0 && git.stdout.trim()) return git.stdout.trim();
  return exists(join(process.cwd(), 'design.json')) ? dirname(process.cwd()) : process.cwd();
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
    add: (verb, path, note = '') => lines.push(`  ${verb.padEnd(9)} ${posix(relative(root, path)) || '.'}${note ? `  (${note})` : ''}`),
    say: () => console.log(lines.join('\n')),
  };
}

// -- the design: the example design of the package, without its screenshots nor its delivery records
async function copyTemplate(target, empty) {
  await cp(TEMPLATE, target, {
    recursive: true,
    filter: (source) => {
      const path = posix(relative(TEMPLATE, source));
      return !/(^|\/)(screenshots|\.delivery)(\/|$)/.test(path);
    },
  });
  for (const dir of ['ui/screenshots', 'architecture/screenshots']) await mkdir(join(target, dir), { recursive: true });
  await writeJson(join(target, 'comments.json'), { comments: [] });
  if (!empty) return;
  // no example: no page, component, wireframe, diagram nor document; the tokens, styles, spec and texts stay as a start
  for (const dir of ['ui/pages', 'ui/components', 'ui/wireframes', 'architecture/diagrams', 'architecture/docs', 'documents']) {
    await rm(join(target, dir), { recursive: true, force: true });
    await mkdir(join(target, dir), { recursive: true });
    await writeFile(join(target, dir, '.gitkeep'), '');
  }
  await rm(join(target, 'ui/components/.gitkeep'), { force: true });
  await writeFile(join(target, 'ui/components/index.js'), '// Registers every component. A new component adds its import here and its stylesheet in components.css.\n');
  await writeFile(join(target, 'ui/components/components.css'), '/* Every component stylesheet. A new component adds its line here and its import in index.js. */\n');
  for (const file of await readdir(join(target, 'ui/i18n'))) await writeJson(join(target, 'ui/i18n', file), {});
  const design = await readJson(join(target, 'design.json'), {});
  await writeJson(join(target, 'design.json'), { ...design, pages: [], components: [] });
}

// the application's name and the design owner, for design.json
async function describe(root, designDir) {
  const design = await readJson(join(designDir, 'design.json'), {});
  const project = await readJson(join(root, 'package.json'), null);
  const owner = spawnSync('git', ['config', 'user.name'], { encoding: 'utf8', cwd: root }).stdout?.trim();
  await writeJson(join(designDir, 'design.json'), { ...design, name: project?.name ?? basename(root), ...(owner ? { owner } : {}) });
}

// -- the scripts: in the repository's package.json (prefixed design) or in design/package.json (their plain names)
async function addScripts({ root, dir, designDir, inside, report }) {
  const file = inside ? join(designDir, 'package.json') : join(root, 'package.json');
  const created = !exists(file);
  const data = await readJson(file, inside ? { name: `${basename(root)}-design`, private: true } : { name: basename(root), private: true });
  const scripts = inside
    ? { serve: 'dezaign serve', ...Object.fromEntries(TOOL_SCRIPTS.map((name) => [name, `dezaign ${name}`])) }
    : { design: 'dezaign serve', ...Object.fromEntries(TOOL_SCRIPTS.map((name) => [`design:${name}`, `dezaign ${name}`])) };
  data.scripts ??= {};
  const kept = [];
  for (const [name, command] of Object.entries(scripts)) {
    if (data.scripts[name] && data.scripts[name] !== command) kept.push(name);
    else data.scripts[name] = command;
  }
  data.devDependencies = { ...(data.devDependencies ?? {}), 'dezaign-toolkit': SPEC };
  await writeJson(file, data);
  report.add(created ? 'created' : 'changed', file, `scripts ${inside ? 'serve, check…' : 'design, design:check…'} and the devDependency dezaign-toolkit`);
  if (kept.length) console.log(`Kept the project's own scripts ${kept.join(', ')} (dezaign <command> does the same).`);
  return { file, run: inside ? `cd ${dir} && npm run serve` : 'npm run design' };
}

// -- the .gitignore lines: the screenshots (never committed), and design/node_modules when design/ has its package.json
async function ignoreFiles({ root, dir, inside, report }) {
  const file = join(root, '.gitignore');
  const text = await readFile(file, 'utf8').catch(() => '');
  const lines = [`${dir}/*/screenshots/*`, ...(inside ? [`${dir}/node_modules/`] : [])].filter((line) => !text.split(/\r?\n/).includes(line));
  if (!lines.length) return;
  const block = `# Dezaign Toolkit: the screenshots made by dezaign shoot are never committed${inside ? '; the package of design/' : ''}\n${lines.join('\n')}\n`;
  await writeFile(file, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${text ? '\n' : ''}${block}`, 'utf8');
  report.add(text ? 'changed' : 'created', file);
}

// -- the agent tools: those named (--agents), else those found in the repository
function agentTools(root, values) {
  if (values.agents) {
    const named = values.agents.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    const unknown = named.filter((name) => !AGENT_TOOLS.includes(name));
    if (unknown.length) throw new Error(`unknown agent tool: ${unknown.join(', ')} (${AGENT_TOOLS.join(', ')})`);
    return named;
  }
  return [
    (exists(join(root, '.claude')) || exists(join(root, 'CLAUDE.md'))) && 'claude',
    (exists(join(root, '.codex')) || exists(join(root, 'AGENTS.md'))) && 'codex',
  ].filter(Boolean);
}

// an agent file (Markdown with a front matter, Claude Code's format) as its parts
function parseAgent(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  const fields = {};
  for (const line of (match?.[1] ?? '').split(/\r?\n/)) {
    const field = /^([\w-]+):\s*(.*)$/.exec(line);
    if (field) fields[field[1]] = field[2].trim();
  }
  return { fields, body: (match?.[2] ?? text).trim() };
}

// the same agent for Codex: one TOML file (name, description, developer_instructions); a reviewer that never writes is
// read-only
function codexAgent({ fields, body }) {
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

async function installAgents(root, values, report) {
  const tools = agentTools(root, values);
  const skills = (await readdir(SOURCE_SKILLS, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const skillDirs = [join(root, '.agents', 'skills'), ...(tools.includes('claude') ? [join(root, '.claude', 'skills')] : [])];
  for (const dir of skillDirs) {
    for (const name of skills) {
      await rm(join(dir, name), { recursive: true, force: true });
      await cp(join(SOURCE_SKILLS, name), join(dir, name), { recursive: true });
    }
    report.add('skills', dir, skills.join(', '));
  }
  const agents = (await readdir(SOURCE_AGENTS).catch(() => [])).filter((file) => file.endsWith('.md'));
  for (const file of agents) {
    const text = await readFile(join(SOURCE_AGENTS, file), 'utf8');
    const agent = parseAgent(text);
    const name = agent.fields.name ?? basename(file, '.md');
    const targets = [];
    if (tools.includes('claude')) targets.push([join(root, '.claude', 'agents', file), text]);
    if (tools.includes('codex')) targets.push([join(root, '.codex', 'agents', `${name}.toml`), codexAgent(agent)]);
    if (!targets.length) targets.push([join(root, '.agents', 'agents', file), text]);
    for (const [path, content] of targets) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, 'utf8');
      report.add('agent', path);
    }
  }
  return tools;
}

// -- the note for the agents, in the instructions files the repository has (between markers, replaced on each run)
async function noteForAgents({ root, dir, inside, report }) {
  const run = inside ? `in ${dir}/: npm run serve, npm run check, npm run shoot` : 'npm run design, npm run design:check, npm run design:shoot';
  const note = [
    '<!-- dezaign:start -->',
    '## Design',
    `The design is in \`${dir}/\` (Dezaign Toolkit, the npm package dezaign-toolkit: the toolkit itself is in node_modules, never copied here). Read the skills \`design-toolkit\` and \`design-prototyping\` before any design work and before implementing a screen. Commands: ${run} (or npx dezaign help).`,
    '<!-- dezaign:end -->',
  ].join('\n');
  const files = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'].map((name) => join(root, name)).filter(exists);
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    const next = /<!-- dezaign:start -->[\s\S]*?<!-- dezaign:end -->/.test(text) ? text.replace(/<!-- dezaign:start -->[\s\S]*?<!-- dezaign:end -->/, note) : `${text}${text.endsWith('\n') ? '' : '\n'}\n${note}\n`;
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
  const answer = await ask(flags, `Scripts and dependency: in the repository's package.json (a JavaScript project) or in ${dir}/package.json (any other)? [${isJs ? 'ROOT/inside' : 'root/INSIDE'}]`, isJs ? 'root' : 'inside');
  return answer.toLowerCase().startsWith('i');
}

async function finish({ root, dir, designDir, inside, flags, values, report }) {
  const scripts = await addScripts({ root, dir, designDir, inside, report });
  await ignoreFiles({ root, dir, inside, report });
  const tools = await installAgents(root, values, report);
  const noted = await noteForAgents({ root, dir, inside, report });
  if (!flags.has('no-install')) npmInstall(dirname(scripts.file));
  console.log('\nDone:');
  report.say();
  console.log(`\nNext: ${scripts.run}, then open http://localhost:4300/`);
  if (!tools.length) console.log('No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.');
  if (!noted) console.log('No AGENTS.md nor CLAUDE.md here: tell your agents the design is in design/ and to read the skills design-toolkit and design-prototyping.');
  console.log('Nothing was committed: look at the change (git status), then commit it.');
}

// -- the commands
export async function init(args) {
  const { flags, values } = options(args);
  const root = repositoryRoot();
  const dir = (values.dir ?? 'design').replace(/[\\/]+$/, '');
  const designDir = join(root, dir);
  if (exists(join(designDir, 'toolkit')) && exists(join(designDir, 'content', 'design.json'))) throw new Error(`${dir}/ holds a toolkit cloned from its repository: npx dezaign-toolkit adopt turns it into this install`);
  if (exists(designDir)) throw new Error(`${dir}/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)`);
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
  const dir = (values.dir ?? 'design').replace(/[\\/]+$/, '');
  const designDir = join(root, dir);
  const content = join(designDir, 'content');
  if (!exists(join(content, 'design.json')) || !exists(join(designDir, 'toolkit'))) throw new Error(`no toolkit cloned in ${dir}/ (${dir}/toolkit/ and ${dir}/content/design.json): nothing to adopt`);
  const entries = await readdir(content);
  const clash = entries.filter((name) => exists(join(designDir, name)) && name !== 'content');
  if (clash.length) throw new Error(`${dir}/ already has ${clash.join(', ')} next to content/: move them first`);
  // what goes: the copy of the toolkit and its repository files; the design stays, one level up
  const copies = (await readdir(designDir)).filter((name) => name !== 'content' && /^(toolkit|\.agents|node_modules|README.*\.md|LICENSE|package(-lock)?\.json|pnpm-lock\.yaml|\.gitignore|\.gitattributes)$/.test(name));
  console.log(`${dir}/content/ (${entries.join(', ')}) moves to ${dir}/;\nremoved from ${dir}/: ${copies.join(', ')} (the toolkit comes from the package from now on).`);
  if (flags.has('dry-run')) return console.log('Dry run: nothing changed.');
  if ((await ask(flags, 'Go on? [y/N]', flags.has('yes') ? 'y' : 'n')).toLowerCase()[0] !== 'y' && !flags.has('yes')) return console.log('Stopped: nothing changed.');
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
  const cleaned = ignore.split(/\r?\n/).filter((line) => line.trim() !== `${dir}/content/*/screenshots/*`).join('\n');
  if (cleaned !== ignore.replace(/\r\n/g, '\n')) await writeFile(ignoreFile, cleaned, 'utf8');
  if (cleaned.includes(`${dir}/content/`)) console.log(`.gitignore still names ${dir}/content/: look at those lines.`);
  await finish({ root, dir, designDir, inside, flags, values, report });
}

export async function skills(args) {
  const { values } = options(args);
  const root = repositoryRoot();
  const report = makeReport(root);
  const tools = await installAgents(root, values, report);
  report.say();
  if (!tools.length) console.log('No agent tool found: --agents claude,codex puts the review agent where yours reads it.');
}
