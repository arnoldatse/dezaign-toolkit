// The use cases of `init`, `adopt` and `skills` on an in-memory repository and package (behavior of toolkit/tools/setup.mjs of 0.1.x):
// exact texts and files (CR-03), errors with their codes (CR-10), what is asked and when, and the order of what is written (CR-17).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdoptUseCase, InitUseCase, InstallSkillsUseCase } from '../../dist/toolkit/tools/app/setup/use-cases.mjs';
import { AGENT, BINARY, world, packageFiles } from './helpers/setup-world.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';
import { AGENT_TOOL_MARKERS } from '../../dist/toolkit/tools/core/setup.mjs';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

type World = ReturnType<typeof world>;
type PackageScripts = { scripts: Record<string, string> };
// a `!` on a text below: the test has just made or written the file, and a missing one fails the test
const init = (w: World, ...args: string[]) => new InitUseCase(w).execute({ args });
const adopt = (w: World, ...args: string[]) => new AdoptUseCase(w).execute({ args });
const skills = (w: World, ...args: string[]) => new InstallSkillsUseCase(w).execute({ args });
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const SCRIPT_NAMES = ['check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate', 'skills'];
const plainScripts = Object.fromEntries(SCRIPT_NAMES.map((name) => [name, `dezaign ${name}`]));
const prefixedScripts = Object.fromEntries(SCRIPT_NAMES.map((name) => [`design:${name}`, `dezaign ${name}`]));
const NO_AGENT_TOOL = 'No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.';
const noNoteFile = (dir: string) => `No AGENTS.md nor CLAUDE.md here: tell your agents the design is in ${dir}/ and to read the skills design-toolkit and design-prototyping.`;
const NO_NOTE_FILE = noNoteFile('design');
const COMMIT_LINE = 'Nothing was committed: look at the change (git status), then commit it.';
const typescriptLine = (dir: string) => `This project has a tsconfig.json: if it covers ${dir}/, add "${dir}" to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.`;
const NEXT_INSIDE = '\nNext: cd design && npm run serve, then open http://localhost:4300/';
const SCREENSHOT_RULE = '# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed';
const IGNORE_INSIDE = `${SCREENSHOT_RULE}; the package of design/\ndesign/*/screenshots/*\ndesign/**/.dezaign-*\ndesign/node_modules/\n`;
const IGNORE_ROOT = `${SCREENSHOT_RULE}\ndesign/*/screenshots/*\ndesign/**/.dezaign-*\n`;
const PLACE_QUESTION = (choice: string) => `Scripts and dependency: in the repository's package.json (a JavaScript project) or in design/package.json (any other)? [${choice}] `;
const NOTE = '<!-- dezaign:start -->\n## Design\nThe design is in `design/` (Dezaign Toolkit, the npm package dezaign-toolkit: the toolkit itself is in node_modules, never copied here). Read the skills `design-toolkit` and `design-prototyping` before any design work and before implementing a screen. Commands: in design/: npm run serve, npm run check, npm run shoot (or npx dezaign help).\n<!-- dezaign:end -->';

test('init copies the example design without its screenshots nor its delivery records, byte for byte, and says what it did', async () => {
  const w = world();
  const result = await init(w, '--yes');
  assert.deepEqual(result, { dir: 'design', scriptsFile: 'design/package.json', tools: [], noted: 0 });
  assert.deepEqual(w.output.lines, [
    'npm install in R:/repo/design…',
    '\nDone:',
    [
      '  created   design  (the design, with its example pages: delete them once you have yours)',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
      '  skills    .agents/skills  (design-prototyping, design-toolkit)',
      '  agent     .agents/agents/design-guardian.md',
    ].join('\n'),
    NEXT_INSIDE,
    NO_AGENT_TOOL,
    NO_NOTE_FILE,
    COMMIT_LINE,
  ]);
  assert.deepEqual(w.project.paths(), [
    '.agents/agents/design-guardian.md',
    '.agents/skills/design-prototyping/SKILL.md',
    '.agents/skills/design-toolkit/SKILL.md',
    '.agents/skills/design-toolkit/references/a.md',
    '.gitignore',
    'design/architecture/diagrams/d.json',
    'design/architecture/docs/a.md',
    'design/comments.json',
    'design/design.json',
    'design/documents/readme.md',
    'design/package.json',
    'design/ui/assets/logo.bin',
    'design/ui/components/.gitkeep',
    'design/ui/components/card/card.css',
    'design/ui/components/components.css',
    'design/ui/components/index.js',
    'design/ui/i18n/en.json',
    'design/ui/i18n/fr.json',
    'design/ui/pages/home/page.md',
    'design/ui/tokens/tokens.css',
    'design/ui/wireframes/w.json',
  ]);
  assert.deepEqual(w.project.files.get('design/ui/assets/logo.bin'), BINARY);
  // the folders of the screenshots exist and are empty
  assert.deepEqual([await w.project.kind('design/ui/screenshots'), await w.project.kind('design/architecture/screenshots')], ['folder', 'folder']);
  assert.equal(w.project.text('design/comments.json'), '{\n  "comments": []\n}\n');
  assert.equal(w.project.text('design/design.json'), json({ name: 'my-app', pages: [{ id: 'home' }], components: [{ id: 'card' }], languages: ['en', 'fr'], owner: 'Ada Lovelace' }));
  assert.equal(w.project.text('.gitignore'), IGNORE_INSIDE);
  assert.equal(w.project.text('.agents/agents/design-guardian.md'), AGENT);
});

test('init --empty empties typed texts in their own format, never as JSON', async () => {
  const keys = "export const StringKeys = {\n  'hello': 'hello',\n} as const;\n";
  const w = world({ package: { ...packageFiles(), 'content/ui/i18n/keys.ts': keys, 'content/ui/i18n/en.ts': 'typed', 'content/ui/i18n/fr.ts': 'typed', 'content/ui/i18n/notes.md': 'mine' } });
  await init(w, '--empty', '--yes', '--no-install');
  assert.equal(w.project.text('design/ui/i18n/keys.ts'), 'export const StringKeys = {\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n');
  assert.equal(w.project.text('design/ui/i18n/en.ts'), "import type { StringsType } from './keys.js';\nconst en: StringsType = {\n};\nexport default en;\n");
  assert.equal(w.project.text('design/ui/i18n/en.json'), '{}\n');
  assert.equal(w.project.text('design/ui/i18n/fr.ts'), "import type { StringsType } from './keys.js';\nconst fr: StringsType = {\n};\nexport default fr;\n");
  assert.equal(w.project.text('design/ui/i18n/notes.md'), 'mine');
});

test('init puts the scripts and the dependency in design/package.json when the repository has none', async () => {
  const w = world();
  await init(w, '--yes');
  assert.equal(w.project.text('design/package.json'), json({
    name: 'my-app-design',
    private: true,
    scripts: { serve: 'dezaign serve', ...plainScripts },
    devDependencies: { 'dezaign-toolkit': '^9.9.9' },
  }));
});

test('init --empty keeps the tokens, the styles and the texts, drops the example, and empties design.json of its pages and components', async () => {
  const w = world();
  await init(w, '--empty', '--yes', '--no-install');
  assert.equal(w.output.lines[1], [
    '  created   design  (the design, empty)',
    '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
    '  created   .gitignore',
    '  skills    .agents/skills  (design-prototyping, design-toolkit)',
    '  agent     .agents/agents/design-guardian.md',
  ].join('\n'));
  assert.deepEqual(w.project.paths().filter((path) => path.startsWith('design/')), [
    'design/architecture/diagrams/.gitkeep',
    'design/architecture/docs/.gitkeep',
    'design/comments.json',
    'design/design.json',
    'design/documents/.gitkeep',
    'design/package.json',
    'design/ui/assets/logo.bin',
    'design/ui/components/components.css',
    'design/ui/components/index.ts',
    'design/ui/i18n/en.json',
    'design/ui/i18n/fr.json',
    'design/ui/pages/.gitkeep',
    'design/ui/tokens/tokens.css',
    'design/ui/wireframes/.gitkeep',
  ]);
  assert.equal(w.project.text('design/ui/components/index.ts'), '// Registers every component. A new component adds its import here and its stylesheet in components.css.\n// A component written in <id>.ts is imported as <id>.js: the local server compiles it.\n');
  assert.equal(w.project.text('design/ui/components/components.css'), '/* Every component stylesheet. A new component adds its line here and its import in index.ts. */\n');
  assert.equal(w.project.text('design/ui/i18n/en.json'), '{}\n');
  assert.equal(w.project.text('design/ui/i18n/fr.json'), '{}\n');
  assert.equal(w.project.text('design/ui/pages/.gitkeep'), '');
  assert.equal(w.project.text('design/design.json'), json({ name: 'my-app', pages: [], components: [], languages: ['en', 'fr'], owner: 'Ada Lovelace' }));
});

test('init names the design after the package.json of the repository, or its folder, and gives it an owner only when git knows one', async () => {
  const named = world({ project: { 'package.json': '{"name":"shop","version":"1.0.0"}\n' } });
  await init(named, '--yes', '--no-install');
  assert.equal((JSON.parse(named.project.text('design/design.json')!) as DesignConfig).name, 'shop');
  const unnamed = world({ project: { 'package.json': '{"version":"1.0.0"}\n' }, owner: '' });
  await init(unnamed, '--yes', '--no-install');
  assert.deepEqual(JSON.parse(unnamed.project.text('design/design.json')!), { name: 'my-app', pages: [{ id: 'home' }], components: [{ id: 'card' }], languages: ['en', 'fr'] });
  // git is not installed: no owner either
  const noGit = world({ owner: null });
  await init(noGit, '--yes', '--no-install');
  assert.equal('owner' in JSON.parse(noGit.project.text('design/design.json')!), false);
  assert.deepEqual(noGit.runner.calls[0], { command: 'git', args: ['config', 'user.name'], cwd: 'R:/repo' });
});

test('init puts the scripts in the package.json of a JavaScript project, prefixed, and keeps its own scripts', async () => {
  const w = world({ project: { 'package.json': json({ name: 'shop', scripts: { check: 'eslint .', test: 'node --test' }, devDependencies: { vitest: '1' } }) } });
  const result = await init(w, '--yes', '--no-install');
  assert.equal(result.scriptsFile, 'package.json');
  assert.deepEqual(JSON.parse(w.project.text('package.json')!), {
    name: 'shop',
    scripts: { check: 'eslint .', test: 'node --test', design: 'dezaign serve', ...prefixedScripts },
    devDependencies: { vitest: '1', 'dezaign-toolkit': '^9.9.9' },
  });
  assert.equal(w.project.paths().includes('design/package.json'), false);
  assert.equal(w.output.lines[1], [
    '  created   design  (the design, with its example pages: delete them once you have yours)',
    '  changed   package.json  (scripts design, design:check… and the devDependency dezaign-toolkit)',
    '  created   .gitignore',
    '  skills    .agents/skills  (design-prototyping, design-toolkit)',
    '  agent     .agents/agents/design-guardian.md',
  ].join('\n'));
  assert.equal(w.output.lines.at(-4), '\nNext: npm run design, then open http://localhost:4300/');
  assert.equal(w.project.text('.gitignore'), IGNORE_ROOT);
});

test('init says which scripts of the project it kept, when their command differs from the toolkit\'s', async () => {
  const w = world({ project: { 'package.json': json({ name: 'shop', scripts: { 'design:check': 'my check', 'design:shoot': 'dezaign shoot' } }) } });
  await init(w, '--yes', '--no-install');
  assert.equal(w.output.lines[0], "Kept the project's own scripts design:check (dezaign <command> does the same).");
  assert.equal((JSON.parse(w.project.text('package.json')!) as PackageScripts).scripts['design:check'], 'my check');
  assert.equal((JSON.parse(w.project.text('package.json')!) as PackageScripts).scripts['design:shoot'], 'dezaign shoot');
});

test('init asks where the scripts go only when somebody can answer, and --root and --inside decide without asking', async () => {
  const js = { 'package.json': '{"name":"shop"}\n' };
  // not interactive: the default, with no question
  const quiet = world({ project: js });
  await init(quiet, '--no-install');
  assert.deepEqual(quiet.prompt.questions, []);
  assert.equal(quiet.project.paths().includes('design/package.json'), false);
  // interactive, an empty answer: the default (root for a JavaScript project)
  const asked = world({ project: js, interactive: true, answers: [''] });
  await init(asked, '--no-install');
  assert.deepEqual(asked.prompt.questions, [PLACE_QUESTION('ROOT/inside')]);
  assert.equal(asked.project.paths().includes('design/package.json'), false);
  // interactive, an answer that starts with i
  const inside = world({ project: js, interactive: true, answers: ['  Inside '] });
  await init(inside, '--no-install');
  assert.equal(inside.project.paths().includes('design/package.json'), true);
  // --yes does not ask even when somebody could answer
  const yes = world({ interactive: true });
  await init(yes, '--yes', '--no-install');
  assert.deepEqual(yes.prompt.questions, []);
  // a project that is not JavaScript: the default is inside, and the question says so
  const other = world({ interactive: true, answers: ['root'] });
  await init(other, '--no-install');
  assert.deepEqual(other.prompt.questions, [PLACE_QUESTION('root/INSIDE')]);
  assert.equal(other.project.paths().includes('package.json'), true);
  assert.equal(other.project.paths().includes('design/package.json'), false);
  // the options decide: no question
  const forced = world({ project: js, interactive: true });
  await init(forced, '--inside', '--no-install');
  assert.deepEqual(forced.prompt.questions, []);
  assert.equal(forced.project.paths().includes('design/package.json'), true);
  const rooted = world({ interactive: true });
  await init(rooted, '--root', '--no-install');
  assert.deepEqual(rooted.prompt.questions, []);
  assert.equal(rooted.project.paths().includes('package.json'), true);
});

test('init runs npm install where the package.json it wrote is, shows its output, and says when it did not finish', async () => {
  const inside = world();
  await init(inside, '--yes');
  assert.deepEqual(inside.runner.calls.at(-1), { command: 'npm', args: ['install'], cwd: 'R:/repo/design', show: true });
  const root = world({ project: { 'package.json': '{"name":"shop"}\n' }, install: { status: 1 } });
  await init(root, '--yes');
  assert.deepEqual(root.runner.calls.at(-1), { command: 'npm', args: ['install'], cwd: 'R:/repo', show: true });
  assert.deepEqual(root.output.lines.slice(0, 3), ['npm install in R:/repo…', 'npm install did not finish: run it again there.', '\nDone:']);
  const missing = world({ install: { status: null, error: 'spawn npm ENOENT' } });
  await init(missing, '--yes');
  assert.equal(missing.output.lines[1], 'npm install could not run (spawn npm ENOENT): install npm if it is missing, then run npm install in R:/repo/design.');
  const skipped = world();
  await init(skipped, '--yes', '--no-install');
  assert.deepEqual(skipped.runner.calls.map((call) => call.command), ['git']);
});

const installs = (w: World) => w.runner.calls.filter((call) => call.command !== 'git');
const installIn = (command: string, cwd: string) => ({ command, args: ['install'], cwd, show: true });

test('init installs with the package manager of the folder of the package.json it writes: "packageManager" first, else the lock file', async () => {
  for (const [files, manager] of [
    [{ 'package.json': '{"packageManager":"yarn@4.0.0"}', 'pnpm-lock.yaml': '' }, 'yarn'],
    [{ 'package.json': '{}', 'pnpm-lock.yaml': '' }, 'pnpm'],
    [{ 'package.json': '{}', 'yarn.lock': '' }, 'yarn'],
    [{ 'package.json': '{}', 'bun.lock': '' }, 'bun'],
    [{ 'package.json': '{}', 'bun.lockb': '' }, 'bun'],
    [{ 'package.json': '{}', 'sub/pnpm-lock.yaml': '' }, 'npm'],
  ] satisfies [Record<string, string>, string][]) {
    const w = world({ project: files });
    await init(w, '--yes', '--root');
    assert.deepEqual(installs(w), [installIn(manager, 'R:/repo')]);
    assert.equal(w.output.lines[0], `${manager} install in R:/repo…`);
  }
  // design/package.json is written: the files of the repository's root say nothing about it
  const inside = world({ project: { 'package.json': '{"packageManager":"pnpm@10.0.0"}', 'pnpm-lock.yaml': '' } });
  await init(inside, '--yes', '--inside');
  assert.deepEqual(installs(inside), [installIn('npm', 'R:/repo/design')]);
});

test('a package manager that is missing or fails is named, and no other one is run', async () => {
  for (const [install, line] of [
    [{ status: 1 }, 'pnpm install did not finish: run it again there.'],
    [{ status: null, error: 'spawn pnpm ENOENT' }, 'pnpm install could not run (spawn pnpm ENOENT): install pnpm if it is missing, then run pnpm install in R:/repo.'],
  ] satisfies [{ status: number | null; error?: string }, string][]) {
    const w = world({ project: { 'package.json': '{}', 'pnpm-lock.yaml': '' }, install });
    await init(w, '--yes', '--root');
    assert.deepEqual(installs(w), [installIn('pnpm', 'R:/repo')]);
    assert.deepEqual(w.output.lines.slice(0, 3), ['pnpm install in R:/repo…', line, '\nDone:']);
  }
});

type Manifest = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
const written = (w: World) => JSON.parse(w.project.text('package.json')!) as Manifest;
const manifest = (data: Manifest) => world({ project: { 'package.json': JSON.stringify(data) } });
const note = (w: World) => w.output.lines.join('\n').split('\n').find((line) => line.startsWith('  changed   package.json'));
const ADDED_NOTE = '  changed   package.json  (scripts design, design:check… and the devDependency dezaign-toolkit)';

test('a declared toolkit that does not come from the registry is kept, in "dependencies" too, unless DEZAIGN_SPEC asked a version', async () => {
  const linked = manifest({ devDependencies: { 'dezaign-toolkit': 'file:../dz', other: '1' } });
  await init(linked, '--yes', '--root', '--no-install');
  assert.deepEqual(written(linked).devDependencies, { 'dezaign-toolkit': 'file:../dz', other: '1' });
  assert.equal(note(linked), ADDED_NOTE);

  const old = manifest({ devDependencies: { 'dezaign-toolkit': '^0.1.0' } });
  await init(old, '--yes', '--root', '--no-install');
  assert.deepEqual(written(old).devDependencies, { 'dezaign-toolkit': '^9.9.9' });

  const runtime = manifest({ dependencies: { 'dezaign-toolkit': 'workspace:*' } });
  await init(runtime, '--yes', '--root', '--no-install');
  assert.deepEqual([written(runtime).dependencies, written(runtime).devDependencies], [{ 'dezaign-toolkit': 'workspace:*' }, undefined]);
  assert.equal(note(runtime), '  changed   package.json  (scripts design, design:check…)');

  const registry = manifest({ dependencies: { 'dezaign-toolkit': '^0.1.0' } });
  await init(registry, '--yes', '--root', '--no-install');
  assert.deepEqual(written(registry).devDependencies, { 'dezaign-toolkit': '^9.9.9' });

  for (const data of [{ devDependencies: { 'dezaign-toolkit': 'file:../dz' } }, { dependencies: { 'dezaign-toolkit': 'file:../dz' } }]) {
    const asked = world({ project: { 'package.json': JSON.stringify(data) }, explicit: true });
    await init(asked, '--yes', '--root', '--no-install');
    assert.deepEqual(written(asked).devDependencies, { 'dezaign-toolkit': '^9.9.9' });
    assert.deepEqual(written(asked).dependencies, data.dependencies);
    assert.equal(note(asked), ADDED_NOTE);
  }
});

test('init chooses the agent tools it finds in the repository and writes the note for the agents, once', async () => {
  const w = world({ project: { '.claude/settings.json': '{}', 'AGENTS.md': '# Rules\n', 'CLAUDE.md': '# Claude\nline' } });
  const result = await init(w, '--yes', '--no-install');
  assert.deepEqual(result, { dir: 'design', scriptsFile: 'design/package.json', tools: ['claude', 'codex'], noted: 2 });
  assert.equal(w.project.text('AGENTS.md'), `# Rules\n\n${NOTE}\n`);
  assert.equal(w.project.text('CLAUDE.md'), `# Claude\nline\n\n${NOTE}\n`);
  assert.deepEqual(w.project.paths().filter((path) => /^\.(claude|codex|agents)\//.test(path)), [
    '.agents/skills/design-prototyping/SKILL.md',
    '.agents/skills/design-toolkit/SKILL.md',
    '.agents/skills/design-toolkit/references/a.md',
    '.claude/agents/design-guardian.md',
    '.claude/settings.json',
    '.claude/skills/design-prototyping/SKILL.md',
    '.claude/skills/design-toolkit/SKILL.md',
    '.claude/skills/design-toolkit/references/a.md',
    '.codex/agents/design-guardian.toml',
  ]);
  assert.equal(w.project.text('.claude/agents/design-guardian.md'), AGENT);
  assert.equal(w.project.text('.codex/agents/design-guardian.toml'), [
    "# The design-guardian agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit's own file:",
    '# run dezaign skills again after an update of the package rather than editing it.',
    'name = "design-guardian"',
    'description = "Reviews the design."',
    'sandbox_mode = "read-only"',
    "developer_instructions = '''",
    'You review the design.',
    "'''",
    '',
  ].join('\n'));
  assert.equal(w.output.lines.at(-2), NEXT_INSIDE);
  assert.equal(w.output.lines.at(-1), COMMIT_LINE);
  // the note of an earlier run is replaced, not added again; a file that has the note already is not rewritten
  const again = world({ project: { 'AGENTS.md': `# Rules\n\n${NOTE.replace('`design/`', '`old/`')}\n`, 'CLAUDE.md': `${NOTE}\n` } });
  await init(again, '--yes', '--no-install');
  assert.equal(again.project.text('AGENTS.md'), `# Rules\n\n${NOTE}\n`);
  assert.deepEqual(again.project.writes.filter((path) => path.endsWith('.md') && !path.includes('/')), ['AGENTS.md']);
  assert.deepEqual(again.output.lines, [
    '\nDone:',
    [
      '  created   design  (the design, with its example pages: delete them once you have yours)',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
      '  skills    .agents/skills  (design-prototyping, design-toolkit)',
      '  skills    .claude/skills  (design-prototyping, design-toolkit)',
      '  agent     .claude/agents/design-guardian.md',
      '  agent     .codex/agents/design-guardian.toml',
      '  changed   AGENTS.md  (the note "Design" for the agents)',
    ].join('\n'),
    NEXT_INSIDE,
    COMMIT_LINE,
  ]);
});

test('each agent tool marker alone makes the tool found, and a file of another tool does not', async () => {
  const table: [string, string[]][] = [['.claude/settings.json', ['claude']], ['CLAUDE.md', ['claude']], ['.codex/config.toml', ['codex']], ['AGENTS.md', ['codex']]];
  assert.equal(table.length, Object.values(AGENT_TOOL_MARKERS).flat().length);
  for (const [file, tools] of table) assert.deepEqual([file, (await skills(world({ project: { [file]: '' } }))).tools], [file, tools]);
  assert.deepEqual((await skills(world({ project: { 'GEMINI.md': '' } }))).tools, []);
  assert.deepEqual((await skills(world({ project: { 'CLAUDE.md': '', 'AGENTS.md': '' } }))).tools, ['claude', 'codex']);
});

test('init with --agents names the tools whatever the repository holds', async () => {
  const named = world({ project: { 'AGENTS.md': '# Rules\n' } });
  await init(named, '--yes', '--no-install', '--agents', ' Claude , ');
  assert.equal(named.project.paths().includes('.claude/agents/design-guardian.md'), true);
  assert.equal(named.project.paths().includes('.codex/agents/design-guardian.toml'), false);
});

test('adopt installs for the tools named by --agents, not for those the repository holds', async () => {
  const w = world({ project: { ...cloned(), 'AGENTS.md': '# Rules\n' } });
  await adopt(w, '--yes', '--no-install', '--inside', '--agents', 'claude');
  assert.deepEqual(w.project.paths().filter((path) => /^\.(claude|codex)\/agents\//.test(path)), ['.claude/agents/design-guardian.md']);
});

test('--agents naming no tool means none; an empty --agents finds those of the repository', async () => {
  const found = async (named: string) => (await skills(world({ project: { 'CLAUDE.md': '' } }), '--agents', named)).tools;
  assert.deepEqual([await found(' , '), await found('')], [[], ['claude']]);
});

// a world whose install would really write, move and run npm (no --no-install): a refusal must leave all three alone
const untouched = (w: World, project: Record<string, string>) => assert.deepEqual([w.project.paths(), w.project.writes, w.runner.calls, w.output.lines], [Object.keys(project).sort(), [], [], []]);

test('init, adopt and skills refuse an unknown agent tool before they write, move or run anything', async () => {
  const project = { 'package.json': '{"name":"shop"}\n' };
  for (const [command, files, args] of [[init, project, ['--yes']], [adopt, cloned(), ['--yes', '--inside']], [adopt, cloned(), ['--dry-run']], [skills, project, []]] satisfies [typeof init | typeof adopt | typeof skills, Record<string, string>, string[]][]) {
    const w = world({ project: files });
    await refusedLater(() => command(w, ...args, '--agents', 'claude,vim'), 'setup-agent-tool', 'unknown agent tool: vim (claude, codex)', { unknown: ['vim'] });
    untouched(w, files);
  }
});

test('npm\'s dry run: init and skills, which have none, are refused before they write or run anything, --no-install or not', async () => {
  const project = { 'package.json': '{"name":"shop"}\n' };
  for (const [Use, name, args] of [[InitUseCase, 'init', ['--yes']], [InitUseCase, 'init', ['--yes', '--no-install']], [InstallSkillsUseCase, 'skills', []]] satisfies [typeof InitUseCase | typeof InstallSkillsUseCase, string, string[]][]) {
    const w = world({ project });
    const message = `${name} has no dry run, and npm's dry-run option is on: nothing was written. To run it for real: run it again with npm's --no-dry-run option (before the command name with npx)`;
    await refusedLater(() => new Use(w).execute({ args, npmDryRun: 'true' }), 'setup-no-dry-run', message, { command: name });
    untouched(w, project);
  }
});

test('npm\'s dry run makes adopt a dry run that says where it came from: nothing is asked, moved, written or run', async () => {
  // with no argument, a real adopt would ask "Go on?"
  for (const args of [['--yes', '--inside'], []]) {
    const w = world({ project: cloned(), interactive: true });
    assert.deepEqual(await new AdoptUseCase(w).execute({ args, npmDryRun: 'true' }), { adopted: false });
    assert.deepEqual(w.output.lines, [ADOPT_SUMMARY, "Dry run (npm's dry-run option is on): nothing changed. To adopt: run it again with npm's --no-dry-run option (before the command name with npx)"]);
    assert.deepEqual([w.project.paths(), w.project.writes, w.runner.calls, w.prompt.questions], [Object.keys(cloned()).sort(), [], [], []]);
  }
});

test('init refuses before it writes anything: a cloned toolkit, a design that is there, an unknown argument, --root with --inside', async () => {
  const cloned = world({ project: { 'design/toolkit/lib/x.js': '', 'design/content/design.json': '{}' } });
  await refusedLater(() => init(cloned, '--yes'), 'setup-cloned-toolkit', 'design/ holds a toolkit cloned from its repository: npx dezaign-toolkit adopt turns it into this install', { dir: 'design' });
  const there = world({ project: { 'design/design.json': '{}' } });
  await refusedLater(() => init(there, '--yes'), 'setup-design-exists', 'design/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)', { dir: 'design' });
  const custom = world({ project: { 'ui/x': '' } });
  await refusedLater(() => init(custom, '--yes', '--dir', 'ui/'), 'setup-design-exists', 'ui/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)', { dir: 'ui' });
  const word = world();
  await refusedLater(() => init(word, 'now'), 'unknown-argument', 'unknown argument "now" (dezaign help)', { arg: 'now' });
  await refusedLater(() => init(word, '--root', '--inside'), 'setup-root-inside', '--root or --inside, not both');
  // only one of the two signs of a cloned toolkit: a design that is there, not a cloned toolkit
  for (const files of [{ 'design/toolkit/x': '' }, { 'design/content/design.json': '{}' }] as Record<string, string>[]) {
    const half = world({ project: files });
    await refusedLater(() => init(half, '--yes'), 'setup-design-exists', 'design/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)', { dir: 'design' });
    assert.deepEqual(half.project.writes, []);
  }
  for (const each of [cloned, there, custom, word]) assert.deepEqual(each.project.writes, []);
  assert.deepEqual(word.runner.calls, []);
});

test('init --dir uses another folder, written as the user wrote it in the messages and the note; `./design` is the folder design', async () => {
  const w = world();
  await init(w, '--yes', '--no-install', '--dir', 'ui-design///');
  assert.equal(w.project.paths().includes('ui-design/design.json'), true);
  assert.equal(w.project.text('.gitignore'), '# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed; the package of design/\nui-design/*/screenshots/*\nui-design/**/.dezaign-*\nui-design/node_modules/\n');
  // the folder is reached by its normalised path (no `.` segment, `/` for a backslash), as in the .gitignore; `dir` keeps the raw value
  const dotted = world();
  const result = await init(dotted, '--yes', '--no-install', '--dir', '.\\ui//./design/');
  assert.equal(result.dir, '.\\ui//./design');
  assert.equal(dotted.project.paths().includes('ui/design/design.json'), true);
  // git applies no rule that starts with `./` or holds `\`: the three lines name the normalised path
  assert.equal(dotted.project.text('.gitignore'), '# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed; the package of design/\nui/design/*/screenshots/*\nui/design/**/.dezaign-*\nui/design/node_modules/\n');
  const plain = world();
  assert.equal((await init(plain, '--yes', '--no-install', '--dir', './design')).dir, './design');
  assert.equal(plain.project.paths().includes('design/design.json'), true);
  assert.equal(plain.project.text('.gitignore'), IGNORE_INSIDE);
});

test('a --dir that leaves the repository is refused with setup-dir before anything is read or written, by init and by adopt', async () => {
  for (const dir of ['../elsewhere', 'a/../../b', '/abs', '\\\\host\\share', 'C:/x', 'C:', 'd:rel', '..']) {
    const shown = dir.replace(/[\\/]+$/, '');
    const message = `--dir ${shown}: a folder inside the repository is needed (no absolute path, no drive letter, no ..)`;
    for (const command of [init, adopt]) {
      const w = world({ project: { 'package.json': '{}\n' } });
      w.project.reads.length = 0;
      await refusedLater(() => command(w, '--yes', '--no-install', '--dir', dir), 'setup-dir', message, { dir: shown });
      assert.deepEqual([w.project.reads, w.project.writes, w.runner.calls, w.output.lines], [[], [], [], []], dir);
    }
  }
});

test('a --dir that is the repository itself: init keeps the refusal of 0.1.x (the folder exists), adopt refuses it with setup-dir', async () => {
  for (const dir of ['.', './', '.\\']) {
    const w = world({ project: { 'package.json': '{}\n' } });
    const shown = dir.replace(/[\\/]+$/, '');
    await refusedLater(() => init(w, '--yes', '--no-install', '--dir', dir), 'setup-design-exists', `${shown}/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)`, { dir: shown });
    await refusedLater(() => adopt(w, '--yes', '--no-install', '--dir', dir), 'setup-dir', `--dir ${shown}: a folder inside the repository is needed (no absolute path, no drive letter, no ..)`, { dir: shown });
    assert.deepEqual([w.project.writes, w.runner.calls, w.output.lines], [[], [], []], dir);
  }
});

test('init keeps the 0.1.x handling of a `scripts` that is not an object, and of $ in the agent note', async () => {
  // a text, a number or true stops with the TypeError of the assignment; package.json is left as it was
  for (const [scripts, message] of [['"x"', "Cannot create property 'design' on string 'x'"], ['12', "Cannot create property 'design' on number '12'"], ['true', "Cannot create property 'design' on boolean 'true'"]]) {
    const w = world({ project: { 'package.json': `{"name":"shop","scripts":${scripts}}\n` } });
    await assert.rejects(() => init(w, '--yes', '--no-install'), { name: 'TypeError', message });
    assert.equal(w.project.text('package.json'), `{"name":"shop","scripts":${scripts}}\n`);
  }
  // an array is written back as it was, with no script and no message
  const array = world({ project: { 'package.json': '{"name":"shop","scripts":[1]}\n' } });
  await init(array, '--yes', '--no-install');
  assert.deepEqual(JSON.parse(array.project.text('package.json')!), { name: 'shop', scripts: [1], devDependencies: { 'dezaign-toolkit': '^9.9.9' } });
  // `scripts: null` is replaced by an object
  const nothing = world({ project: { 'package.json': '{"name":"shop","scripts":null}\n' } });
  await init(nothing, '--yes', '--no-install');
  assert.equal((JSON.parse(nothing.project.text('package.json')!) as PackageScripts).scripts.design, 'dezaign serve');
  // the note goes through String.replace: `$&` in the folder name is the text it replaces
  const dollar = world({ project: { 'AGENTS.md': '<!-- dezaign:start -->\nold\n<!-- dezaign:end -->\n' } });
  await init(dollar, '--yes', '--no-install', '--dir', 'a$&b');
  const shown = 'a<!-- dezaign:start -->\nold\n<!-- dezaign:end -->b/';
  assert.equal(dollar.project.text('AGENTS.md'), NOTE.replaceAll('`design/`', `\`${shown}\``).replace('in design/:', `in ${shown}:`).concat('\n'));
});

test('init does not add the .gitignore lines it has, and adds the missing ones after the text with a blank line', async () => {
  const has = world({ project: { '.gitignore': `node_modules\n${IGNORE_INSIDE}` } });
  await init(has, '--yes', '--no-install');
  assert.equal(has.project.text('.gitignore'), `node_modules\n${IGNORE_INSIDE}`);
  assert.equal(has.output.lines[1], [
    '  created   design  (the design, with its example pages: delete them once you have yours)',
    '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
    '  skills    .agents/skills  (design-prototyping, design-toolkit)',
    '  agent     .agents/agents/design-guardian.md',
  ].join('\n'));
  const partly = world({ project: { '.gitignore': 'node_modules\ndesign/node_modules/' } });
  await init(partly, '--yes', '--no-install');
  assert.equal(partly.project.text('.gitignore'), `node_modules\ndesign/node_modules/\n\n${SCREENSHOT_RULE}; the package of design/\ndesign/*/screenshots/*\ndesign/**/.dezaign-*\n`);
  assert.equal(partly.output.lines[1], [
    '  created   design  (the design, with its example pages: delete them once you have yours)',
    '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
    '  changed   .gitignore',
    '  skills    .agents/skills  (design-prototyping, design-toolkit)',
    '  agent     .agents/agents/design-guardian.md',
  ].join('\n'));
});

test('skills replaces the skills of the package in the repository and touches nothing else', async () => {
  const w = world({ project: { '.agents/skills/design-toolkit/old.md': 'old', '.agents/skills/mine/SKILL.md': 'mine', '.claude/agents/other.md': 'other' } });
  const result = await skills(w, '--agents', 'claude');
  assert.deepEqual(result, { tools: ['claude'] });
  assert.deepEqual(w.output.lines, [[
    '  skills    .agents/skills  (design-prototyping, design-toolkit)',
    '  skills    .claude/skills  (design-prototyping, design-toolkit)',
    '  agent     .claude/agents/design-guardian.md',
  ].join('\n')]);
  assert.equal(w.project.paths().includes('.agents/skills/design-toolkit/old.md'), false);
  assert.equal(w.project.text('.agents/skills/mine/SKILL.md'), 'mine');
  assert.equal(w.project.text('.claude/agents/other.md'), 'other');
  assert.equal(w.project.text('.claude/skills/design-toolkit/references/a.md'), 'reference\n');
  assert.deepEqual(w.runner.calls, []);
});

test('skills with no agent tool puts the agent in .agents/agents/ and says how to name the tools; a file where a skill goes is replaced', async () => {
  const w = world({ project: { '.agents/skills/design-toolkit': 'a file' } });
  const result = await skills(w);
  assert.deepEqual(result, { tools: [] });
  assert.deepEqual(w.output.lines, [
    '  skills    .agents/skills  (design-prototyping, design-toolkit)\n  agent     .agents/agents/design-guardian.md',
    'No agent tool found: --agents claude,codex puts the review agent where yours reads it.',
  ]);
  assert.equal(w.project.text('.agents/skills/design-toolkit/SKILL.md'), 'toolkit skill\n');
  await refusedLater(() => skills(w, '--agents', 'zed'), 'setup-agent-tool', 'unknown agent tool: zed (claude, codex)', { unknown: ['zed'] });
  await refusedLater(() => skills(w, 'extra'), 'unknown-argument', 'unknown argument "extra" (dezaign help)', { arg: 'extra' });
});

test('skills of a package with no skill and no agent copies nothing', async () => {
  const empty = world({ package: { 'content/design.json': '{}' } });
  await skills(empty, '--agents', 'codex');
  assert.deepEqual(empty.output.lines, ['  skills    .agents/skills']);
  assert.deepEqual(empty.project.writes, []);
});

// -- adopt

const cloned = (extra: Record<string, string> = {}) => ({
  'design/toolkit/lib/runtime.js': '// runtime',
  'design/.agents/skills/x/SKILL.md': 'x',
  'design/node_modules/p/index.js': '',
  'design/README.md': '# Toolkit',
  'design/LICENSE': 'MIT',
  'design/package.json': '{"name":"toolkit"}',
  'design/package-lock.json': '{}',
  'design/.gitignore': 'x',
  'design/content/design.json': '{"name":"Mine"}\n',
  'design/content/ui/pages/home/page.md': '# Mine\n',
  'design/content/comments.json': '{"comments":[]}\n',
  ...extra,
});
const ADOPT_SUMMARY = 'design/content/ (comments.json, design.json, ui) moves to design/;\nremoved from design/: .agents, .gitignore, LICENSE, node_modules, package-lock.json, package.json, README.md, toolkit (the toolkit comes from the package from now on).';

test('adopt moves the design up, removes the copy of the toolkit, installs like init, and says what it did', async () => {
  const w = world({ project: { ...cloned(), '.gitignore': 'dist\ndesign/content/*/screenshots/*\n' } });
  const result = await adopt(w, '--yes', '--no-install', '--inside');
  assert.deepEqual(result, { adopted: true });
  assert.deepEqual(w.output.lines, [
    ADOPT_SUMMARY,
    '\nDone:',
    [
      '  moved     design  (the design, from design/content/)',
      '  removed   design/.agents',
      '  removed   design/.gitignore',
      '  removed   design/LICENSE',
      '  removed   design/node_modules',
      '  removed   design/package-lock.json',
      '  removed   design/package.json',
      '  removed   design/README.md',
      '  removed   design/toolkit',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  changed   .gitignore',
      '  skills    .agents/skills  (design-prototyping, design-toolkit)',
      '  agent     .agents/agents/design-guardian.md',
    ].join('\n'),
    NEXT_INSIDE,
    NO_AGENT_TOOL,
    NO_NOTE_FILE,
    COMMIT_LINE,
  ]);
  assert.deepEqual(w.project.paths().filter((path) => path.startsWith('design/')), ['design/comments.json', 'design/design.json', 'design/package.json', 'design/ui/pages/home/page.md']);
  assert.equal(w.project.text('design/design.json'), '{"name":"Mine"}\n');
  assert.equal(w.project.text('.gitignore'), `dist\n\n${IGNORE_INSIDE}`);
});

// a stop leaves the whole project as it was: the same files with the same text, no write, and no program run
function assertUntouched(w: World, files: Record<string, string>) {
  assert.deepEqual(w.project.paths(), Object.keys(files).sort());
  for (const [path, text] of Object.entries(files)) assert.equal(w.project.text(path), text);
  assert.deepEqual([w.project.writes, w.runner.calls], [[], []]);
}

test('adopt reads the package manager before the move removes the lock files and moves the package.json of content/', async () => {
  for (const [args, files, manager, cwd] of [
    // the lock file of design/ is removed with the copy of the toolkit
    [['--inside'], { 'design/pnpm-lock.yaml': '' }, 'pnpm', 'R:/repo/design'],
    // content/ brings the package.json that stays, and its lock file
    [['--inside'], { 'design/content/package.json': '{"packageManager":"yarn@4.0.0"}', 'design/pnpm-lock.yaml': '' }, 'yarn', 'R:/repo/design'],
    [['--inside'], { 'design/content/bun.lock': '' }, 'bun', 'R:/repo/design'],
    // the package.json of the copy of the toolkit goes: its "packageManager" says nothing
    [['--inside'], { 'design/package.json': '{"packageManager":"pnpm@10.0.0"}' }, 'npm', 'R:/repo/design'],
    // the lock file that stays comes before the one that is removed
    [['--inside'], { 'design/pnpm-lock.yaml': '', 'design/content/yarn.lock': '' }, 'yarn', 'R:/repo/design'],
    [['--root'], { 'design/pnpm-lock.yaml': '', 'yarn.lock': '' }, 'yarn', 'R:/repo'],
  ] satisfies [string[], Record<string, string>, string, string][]) {
    const project: Record<string, string> = cloned(files);
    // next to one in content/, a package.json of design/ is a clash
    if (files['design/content/package.json'] !== undefined) delete project['design/package.json'];
    const w = world({ project });
    await adopt(w, '--yes', ...args);
    assert.deepEqual(installs(w), [installIn(manager, cwd)], `${args.join(' ')} ${Object.keys(files).join(' ')}`);
  }
});

test('adopt --dry-run says what it would do and changes nothing; an answer other than y stops it, --yes goes on', async () => {
  const dry = world({ project: cloned() });
  assert.deepEqual(await adopt(dry, '--dry-run'), { adopted: false });
  assert.deepEqual(dry.output.lines, [ADOPT_SUMMARY, 'Dry run: nothing changed.']);
  assertUntouched(dry, cloned());
  // not interactive: no question, the answer is no
  const quiet = world({ project: cloned() });
  assert.deepEqual(await adopt(quiet), { adopted: false });
  assert.deepEqual(quiet.output.lines, [ADOPT_SUMMARY, 'Stopped: nothing changed.']);
  assert.deepEqual(quiet.prompt.questions, []);
  assertUntouched(quiet, cloned());
  // interactive: the question, and only an answer that starts with y goes on
  const no = world({ project: cloned(), interactive: true, answers: ['no'] });
  assert.deepEqual(await adopt(no), { adopted: false });
  assert.deepEqual(no.prompt.questions, ['Go on? [y/N] ']);
  assert.deepEqual(no.output.lines, [ADOPT_SUMMARY, 'Stopped: nothing changed.']);
  assertUntouched(no, cloned());
  const empty = world({ project: cloned(), interactive: true, answers: [''] });
  assert.deepEqual(await adopt(empty), { adopted: false });
  assert.deepEqual([empty.prompt.questions, empty.output.lines], [['Go on? [y/N] '], [ADOPT_SUMMARY, 'Stopped: nothing changed.']]);
  assertUntouched(empty, cloned());
  const yes = world({ project: cloned(), interactive: true, answers: ['Yes please', ''] });
  assert.deepEqual(await adopt(yes, '--no-install'), { adopted: true });
  assert.deepEqual(yes.prompt.questions, ['Go on? [y/N] ', PLACE_QUESTION('root/INSIDE')]);
  assert.equal(yes.project.paths().includes('design/design.json'), true);
  assert.equal(yes.project.paths().includes('design/package.json'), true);
  assert.equal(yes.project.paths().includes('package.json'), false);
  // --yes: no question at all
  const auto = world({ project: cloned(), interactive: true });
  assert.deepEqual(await adopt(auto, '--yes', '--no-install'), { adopted: true });
  assert.deepEqual(auto.prompt.questions, []);
});

test('adopt refuses what is not a cloned toolkit, and a design that would clash with what design/ holds, before it writes anything', async () => {
  const none = world({ project: { 'design/design.json': '{}' } });
  await refusedLater(() => adopt(none, '--yes'), 'setup-nothing-to-adopt', 'no toolkit cloned in design/ (design/toolkit/ and design/content/design.json): nothing to adopt', { dir: 'design' });
  const noToolkit = world({ project: { 'design/content/design.json': '{}' } });
  await refusedLater(() => adopt(noToolkit, '--yes'), 'setup-nothing-to-adopt', 'no toolkit cloned in design/ (design/toolkit/ and design/content/design.json): nothing to adopt', { dir: 'design' });
  const clash = world({ project: cloned({ 'design/content/toolkit/x': '', 'design/content/ui/a': '' }) });
  await refusedLater(() => adopt(clash, '--yes'), 'setup-adopt-clash', 'design/ already has toolkit next to content/: move them first', { dir: 'design', clash: ['toolkit'] });
  for (const each of [none, noToolkit, clash]) assert.deepEqual(each.project.writes, []);
  // another name for the folder, and options that exclude each other
  const other = world({ project: { 'mock/toolkit/a': '', 'mock/content/design.json': '{}' } });
  assert.deepEqual(await adopt(other, '--yes', '--no-install', '--dir', 'mock'), { adopted: true });
  assert.equal(other.project.paths().includes('mock/design.json'), true);
  await refusedLater(() => adopt(other, '--root', '--inside'), 'setup-root-inside', '--root or --inside, not both');
});

test('adopt removes the rule of the cloned layout from the .gitignore, and warns when the file still names design/content/', async () => {
  const kept = world({ project: { ...cloned(), '.gitignore': 'design/content/*/screenshots/*\ndesign/content/other\n' } });
  await adopt(kept, '--yes', '--no-install', '--root');
  assert.deepEqual(kept.output.lines.slice(0, 2), [ADOPT_SUMMARY, '.gitignore still names design/content/: look at those lines.']);
  assert.equal(kept.project.text('.gitignore'), `design/content/other\n\n${IGNORE_ROOT}`);
  // the file is left as it was when the rule is not in it
  const plain = world({ project: { ...cloned(), '.gitignore': 'dist\r\n' } });
  await adopt(plain, '--yes', '--no-install', '--root');
  assert.deepEqual(plain.output.lines.slice(0, 2), [ADOPT_SUMMARY, '\nDone:']);
  assert.equal(plain.project.text('.gitignore'), `dist\r\n\n${IGNORE_ROOT}`);
  // no .gitignore at all
  const none = world({ project: cloned() });
  await adopt(none, '--yes', '--no-install', '--root');
  assert.equal(none.project.text('.gitignore'), IGNORE_ROOT);
});

test('adopt --dir ./design finds the rule of the cloned layout by the normalised path, and warns when the .gitignore still names it', async () => {
  const w = world({ project: { ...cloned(), '.gitignore': 'design/content/*/screenshots/*\n./design/content/other\n' } });
  await adopt(w, '--yes', '--root', '--no-install', '--dir', './design');
  assert.equal(w.output.lines[1], '.gitignore still names design/content/: look at those lines.');
  assert.equal(w.project.text('.gitignore'), `./design/content/other\n\n${IGNORE_ROOT}`);
  // a line naming the folder by its path only
  const plain = world({ project: { ...cloned(), '.gitignore': 'design/content/other\n' } });
  await adopt(plain, '--yes', '--root', '--no-install', '--dir', './design');
  assert.equal(plain.output.lines[1], '.gitignore still names design/content/: look at those lines.');
  assert.equal(plain.project.text('.gitignore'), `design/content/other\n\n${IGNORE_ROOT}`);
});

test('adopt does its steps in the order of 0.1.x: it asks, moves the design, removes the copies, cleans the .gitignore, then writes the scripts, the skills and the agent', async () => {
  const w = world({ project: { ...cloned(), '.gitignore': 'design/content/*/screenshots/*\n' }, interactive: true, answers: ['y', 'i'] });
  const events: string[] = [];
  for (const method of ['move', 'removeFolder', 'removeFile', 'write'] satisfies ('move' | 'removeFolder' | 'removeFile' | 'write')[]) {
    const original = w.project[method].bind(w.project) as (...args: string[]) => Promise<void>;
    // one signature for the four methods: which one is replaced is chosen at run time
    (w.project as Record<typeof method, typeof original>)[method] = async (...args) => {
      events.push(`${method} ${(method === 'move' ? args : args.slice(0, 1)).join(' -> ')}`);
      return original(...args);
    };
  }
  const ask = w.prompt.ask.bind(w.prompt);
  w.prompt.ask = async (question) => {
    events.push(`ask ${question}`);
    return ask(question);
  };
  await adopt(w, '--no-install');
  assert.deepEqual(events, [
    'ask Go on? [y/N] ',
    `ask ${PLACE_QUESTION('root/INSIDE')}`,
    'move design/content/comments.json -> design/comments.json',
    'move design/content/design.json -> design/design.json',
    'move design/content/ui -> design/ui',
    'removeFolder design/content',
    'removeFolder design/.agents',
    'removeFile design/.gitignore',
    'removeFile design/LICENSE',
    'removeFolder design/node_modules',
    'removeFile design/package-lock.json',
    'removeFile design/package.json',
    'removeFile design/README.md',
    'removeFolder design/toolkit',
    'write .gitignore',
    'write design/package.json',
    'write .gitignore',
    // what is at a skill's place is removed first, when there is something or not (0.1.x: rm force)
    'removeFile .agents/skills/design-prototyping',
    'removeFile .agents/skills/design-toolkit',
    'write .agents/agents/design-guardian.md',
  ]);
});

test('init and adopt mention the tsconfig.json of the repository before the last line, naming the design folder, and never read nor write it', async () => {
  // not JSON, and an exclude that already names the folder: the file is not looked into
  for (const tsconfig of ['// not JSON {\n', '{"exclude":["design","dz"]}\n']) {
    const w = world({ project: { 'tsconfig.json': tsconfig } });
    await init(w, '--yes', '--no-install', '--dir', 'dz');
    assert.deepEqual(w.output.lines.slice(-4), [NO_AGENT_TOOL, noNoteFile('dz'), typescriptLine('dz'), COMMIT_LINE]);
    assert.equal(w.project.text('tsconfig.json'), tsconfig);
    assert.deepEqual([w.project.reads, w.project.writes].map((paths) => paths.includes('tsconfig.json')), [false, false]);
  }
  const adopted = world({ project: { ...cloned(), 'tsconfig.json': '{' } });
  await adopt(adopted, '--yes', '--no-install');
  assert.deepEqual(adopted.output.lines.slice(-4), [NO_AGENT_TOOL, NO_NOTE_FILE, typescriptLine('design'), COMMIT_LINE]);
  assert.equal(adopted.project.text('tsconfig.json'), '{');
  assert.deepEqual([adopted.project.reads, adopted.project.writes].map((paths) => paths.includes('tsconfig.json')), [false, false]);
});

test('the folder to exclude is written as a tsconfig.json reads it, however --dir is typed', async () => {
  const w = world({ project: { 'tsconfig.json': '{}' } });
  await init(w, '--yes', '--no-install', '--dir', '.\\ui//./design/');
  assert.deepEqual(w.output.lines.filter((line) => line.startsWith('This project has a tsconfig.json')), [typescriptLine('ui/design')]);
});

test('init and adopt say nothing of TypeScript with no tsconfig.json at the root of the repository', async () => {
  const fresh = world({ project: { 'app/tsconfig.json': '{}' } });
  await init(fresh, '--yes', '--no-install');
  assert.deepEqual(fresh.output.lines.slice(-4), [NEXT_INSIDE, NO_AGENT_TOOL, NO_NOTE_FILE, COMMIT_LINE]);
  // the design's own tsconfig.json is not the repository's
  const adopted = world({ project: cloned({ 'design/content/tsconfig.json': '{}' }) });
  await adopt(adopted, '--yes', '--no-install');
  assert.deepEqual(adopted.output.lines.slice(-4), [NEXT_INSIDE, NO_AGENT_TOOL, NO_NOTE_FILE, COMMIT_LINE]);
});

test('a file of the package that vanishes while it is copied is a missing file', async () => {
  const template = world();
  const readBytes = template.toolkitPackage.readBytes.bind(template.toolkitPackage);
  template.toolkitPackage.readBytes = async (path) => (path === 'content/ui/assets/logo.bin' ? null : readBytes(path));
  await refusedLater(() => init(template, '--yes', '--no-install'), 'file-missing', 'No such file: content/ui/assets/logo.bin', { path: 'content/ui/assets/logo.bin', file: template.toolkitPackage.locate('content/ui/assets/logo.bin') });
  const agent = world();
  const read = agent.toolkitPackage.readToEdit.bind(agent.toolkitPackage);
  agent.toolkitPackage.readToEdit = async (path) => (path.endsWith('design-guardian.md') ? null : read(path));
  await refusedLater(() => skills(agent), 'file-missing', 'No such file: .agents/agents/design-guardian.md', { path: '.agents/agents/design-guardian.md' });
});

test('an instructions file that is a folder is not read as text: the note cannot be written there (0.1.x failed on the read)', async () => {
  const w = world({ project: { 'AGENTS.md/inside': 'x' } });
  await assert.rejects(() => init(w, '--yes', '--no-install'), { message: "EISDIR: illegal operation on a directory, open 'AGENTS.md'" });
});

test('the report names the folder by its normalised path, as 0.1.x did, while the notes keep the folder as it was written', async () => {
  const plain = world();
  await init(plain, '--yes', '--no-install', '--dir', './design');
  assert.deepEqual(plain.output.lines, [
    '\nDone:',
    [
      '  created   design  (the design, with its example pages: delete them once you have yours)',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
      '  skills    .agents/skills  (design-prototyping, design-toolkit)',
      '  agent     .agents/agents/design-guardian.md',
    ].join('\n'),
    '\nNext: cd ./design && npm run serve, then open http://localhost:4300/',
    NO_AGENT_TOOL,
    NO_NOTE_FILE,
    COMMIT_LINE,
  ]);
  const files = { 'design/toolkit/a': '', 'design/content/design.json': '{}', 'design/content/ui/x': '', 'design/README.md': 'x', 'design/package.json': '{}', 'design/LICENSE': 'x', 'design/node_modules/p': 'x' };
  const adopted = world({ project: files });
  await adopt(adopted, '--yes', '--no-install', '--inside', '--dir', './design');
  assert.deepEqual(adopted.output.lines, [
    './design/content/ (design.json, ui) moves to ./design/;\nremoved from ./design/: LICENSE, node_modules, package.json, README.md, toolkit (the toolkit comes from the package from now on).',
    '\nDone:',
    [
      '  moved     design  (the design, from ./design/content/)',
      '  removed   design/LICENSE',
      '  removed   design/node_modules',
      '  removed   design/package.json',
      '  removed   design/README.md',
      '  removed   design/toolkit',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
      '  skills    .agents/skills  (design-prototyping, design-toolkit)',
      '  agent     .agents/agents/design-guardian.md',
    ].join('\n'),
    '\nNext: cd ./design && npm run serve, then open http://localhost:4300/',
    NO_AGENT_TOOL,
    NO_NOTE_FILE,
    COMMIT_LINE,
  ]);
  const dotted = world({ project: Object.fromEntries(Object.entries(files).map(([path, text]) => [`ui/${path}`, text])) });
  await adopt(dotted, '--yes', '--no-install', '--root', '--dir', '.\\ui//./design/');
  assert.deepEqual(dotted.output.lines, [
    '.\\ui//./design/content/ (design.json, ui) moves to .\\ui//./design/;\nremoved from .\\ui//./design/: LICENSE, node_modules, package.json, README.md, toolkit (the toolkit comes from the package from now on).',
    '\nDone:',
    [
      '  moved     ui/design  (the design, from .\\ui//./design/content/)',
      '  removed   ui/design/LICENSE',
      '  removed   ui/design/node_modules',
      '  removed   ui/design/package.json',
      '  removed   ui/design/README.md',
      '  removed   ui/design/toolkit',
      '  created   package.json  (scripts design, design:check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
      '  skills    .agents/skills  (design-prototyping, design-toolkit)',
      '  agent     .agents/agents/design-guardian.md',
    ].join('\n'),
    '\nNext: npm run design, then open http://localhost:4300/',
    NO_AGENT_TOOL,
    noNoteFile('ui/design'),
    COMMIT_LINE,
  ]);
});

test('an empty answer to the question of the scripts takes the default: design/package.json for a project that is not JavaScript, never a package.json at the root', async () => {
  const w = world({ interactive: true, answers: [''] });
  await init(w, '--no-install');
  assert.deepEqual(w.prompt.questions, [PLACE_QUESTION('root/INSIDE')]);
  assert.equal(w.project.paths().includes('design/package.json'), true);
  assert.equal(w.project.paths().includes('package.json'), false);
});

// -- a design outside design/: the scripts of the repository name its folder

const namedScripts = (dir: string) => ({ design: `dezaign --content "${dir}" serve`, ...Object.fromEntries(SCRIPT_NAMES.map((name) => [`design:${name}`, `dezaign --content "${dir}" ${name}`])) });
const scriptsOf = (w: World, file: string) => (JSON.parse(w.project.text(file)!) as PackageScripts).scripts;
const scriptDirMessage = (dir: string) => `--dir ${dir}: the scripts of the repository's package.json cannot name this folder (only letters, digits, spaces and . _ - + @ ( ) , & ' /): choose another name, or --inside`;

test('init and adopt name another folder of the design in every script of the repository, by its path with `/`', async () => {
  const custom = world();
  await init(custom, '--yes', '--no-install', '--root', '--dir', 'dz');
  assert.deepEqual(scriptsOf(custom, 'package.json'), namedScripts('dz'));
  const dotted = world();
  await init(dotted, '--yes', '--no-install', '--root', '--dir', '.\\ui//./design/');
  assert.deepEqual(scriptsOf(dotted, 'package.json'), namedScripts('ui/design'));
  const adopted = world({ project: { 'mock/toolkit/a': '', 'mock/content/design.json': '{}' } });
  await adopt(adopted, '--yes', '--no-install', '--root', '--dir', 'mock');
  assert.deepEqual(scriptsOf(adopted, 'package.json'), namedScripts('mock'));
});

test('the folder design, however written, and the scripts inside the folder name no folder', async () => {
  const dotted = world();
  await init(dotted, '--yes', '--no-install', '--root', '--dir', './design');
  assert.deepEqual(scriptsOf(dotted, 'package.json'), { design: 'dezaign serve', ...prefixedScripts });
  const inside = world();
  await init(inside, '--yes', '--no-install', '--inside', '--dir', 'dz');
  assert.deepEqual(scriptsOf(inside, 'dz/package.json'), { serve: 'dezaign serve', ...plainScripts });
});

test('init refuses a folder the scripts of the repository cannot name before it writes anything, however the place was chosen', async () => {
  const forced = world();
  const asked = world({ project: { 'package.json': '{"name":"shop"}\n' }, interactive: true, answers: ['root'] });
  const byDefault = world({ project: { 'package.json': '{"name":"shop"}\n' } });
  // the message and the params show the folder as --dir wrote it
  for (const [w, args, dir] of [[forced, ['--yes', '--root'], '.\\a$b'], [asked, [], 'a$b'], [byDefault, ['--yes'], 'a$b']] satisfies [World, string[], string][]) {
    await refusedLater(() => init(w, ...args, '--dir', dir), 'setup-script-dir', scriptDirMessage(dir), { dir });
    assert.deepEqual([w.project.writes, w.runner.calls, w.output.lines], [[], [], []]);
  }
  assert.deepEqual(forced.project.paths(), []);
});

test('adopt refuses a folder the scripts of the repository cannot name after its summary, before it moves or writes anything', async () => {
  const files = { 'a$b/toolkit/a': '', 'a$b/content/design.json': '{}' };
  const w = world({ project: files });
  await refusedLater(() => adopt(w, '--yes', '--no-install', '--root', '--dir', 'a$b'), 'setup-script-dir', scriptDirMessage('a$b'), { dir: 'a$b' });
  assert.deepEqual(w.output.lines, ['a$b/content/ (design.json) moves to a$b/;\nremoved from a$b/: toolkit (the toolkit comes from the package from now on).']);
  assertUntouched(w, files);
});

test('the line of the kept scripts names the folder of the design', async () => {
  const w = world({ project: { 'package.json': json({ name: 'shop', scripts: { 'design:check': 'my check' } }) } });
  await init(w, '--yes', '--no-install', '--dir', 'dz');
  assert.equal(w.output.lines[0], 'Kept the project\'s own scripts design:check (dezaign --content "dz" <command> does the same).');
});

test('the line of the kept scripts inside the folder of the design names no folder', async () => {
  const w = world({ project: { 'mock/toolkit/a': '', 'mock/content/design.json': '{}', 'mock/content/package.json': json({ scripts: { check: 'my check' } }) } });
  await adopt(w, '--yes', '--no-install', '--inside', '--dir', 'mock');
  assert.deepEqual(w.output.lines.filter((line) => line.startsWith('Kept')), ['Kept the project\'s own scripts check (dezaign <command> does the same).']);
  assert.equal(scriptsOf(w, 'mock/package.json').check, 'my check');
});

test('the line for a repository with no instructions file names the folder of the design, by its path', async () => {
  const line = noNoteFile('dz');
  const initialised = world();
  await init(initialised, '--yes', '--no-install', '--dir', './dz');
  assert.deepEqual(initialised.output.lines.filter((each) => each.startsWith('No AGENTS.md')), [line]);
  const adopted = world({ project: { 'dz/toolkit/a': '', 'dz/content/design.json': '{}' } });
  await adopt(adopted, '--yes', '--no-install', '--dir', './dz');
  assert.deepEqual(adopted.output.lines.filter((each) => each.startsWith('No AGENTS.md')), [line]);
});

test('init: a package.json that is not JSON is file-not-json, nothing of its text quoted', async () => {
  const w = world({ project: { 'package.json': '{"repository":s3cr3t@git.example.test}' } });
  await refusedNotJson(() => init(w), 'package.json');
});

// The repository's package.json is read by init (both places) and by adopt at the root; with --inside adopt reads the one of content/
const without = (files: Record<string, string>, path: string) => Object.fromEntries(Object.entries(files).filter(([name]) => name !== path));
const DAMAGED_PACKAGE: [string, typeof init | typeof adopt, string, string, Record<string, string>][] = [
  ['init', init, '--root', 'package.json', {}],
  ['init', init, '--inside', 'package.json', {}],
  ['adopt', adopt, '--root', 'package.json', cloned()],
  // design/content/ has its own package.json only when design/ has none (else the two clash)
  ['adopt', adopt, '--inside', 'design/content/package.json', without(cloned(), 'design/package.json')],
];
for (const [name, run, place, file, project] of DAMAGED_PACKAGE) {
  test(`${name} ${place}: a ${file} that is not JSON is refused before anything is written, and a second run succeeds once it is corrected`, async () => {
    const files = { ...project, [file]: '{"repository":s3cr3t@git.example.test}' };
    const w = world({ project: files });
    await refusedNotJson(() => run(w, '--yes', '--no-install', place), file);
    assertUntouched(w, files);
    await w.project.write(file, '{"name":"shop"}\n');
    await run(w, '--yes', '--no-install', place);
    assert.equal(w.project.paths().includes('design/design.json'), true);
  });
}
