// Rules of the setup commands (toolkit/tools/core/setup.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../../dist/toolkit/tools/core/setup.mjs';
import { refused } from './helpers/refused.mts';

test('agent tools: named ones are checked, found ones come from the repository', () => {
  assert.deepEqual([...s.AGENT_TOOLS], ['claude', 'codex']);
  assert.equal(Object.isFrozen(s.AGENT_TOOLS), true);
  assert.deepEqual(s.namedAgentTools(' Claude, codex ,'), ['claude', 'codex']);
  refused(() => s.namedAgentTools('claude,gpt'), 'setup-agent-tool', 'unknown agent tool: gpt (claude, codex)', { unknown: ['gpt'] });
  const found = (...present: string[]) => s.foundAgentTools((name: string) => present.includes(name));
  assert.deepEqual([found('.claude'), found('CLAUDE.md'), found('.codex'), found('AGENTS.md'), found('.claude', 'AGENTS.md'), found()], [['claude'], ['claude'], ['codex'], ['codex'], ['claude', 'codex'], []]);
});

test('an agent file is split into front matter fields and body', () => {
  assert.deepEqual(s.parseAgent('---\nname: guard\ndescription: Reviews: design\ndisallowedTools: Edit, Write\n---\n\nBody text\n'),
    { fields: { name: 'guard', description: 'Reviews: design', disallowedTools: 'Edit, Write' }, body: 'Body text' });
  assert.deepEqual(s.parseAgent('---\r\nname: guard\r\n---\r\nBody\r\n'), { fields: { name: 'guard' }, body: 'Body' });
  assert.deepEqual(s.parseAgent('  just text '), { fields: {}, body: 'just text' });
});

const header = ['# The guard agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit\'s own file:', '# run dezaign skills again after an update of the package rather than editing it.'];

test('the Codex agent: read-only when the reviewer may not Edit or Write, a plain literal when the body allows it', () => {
  assert.equal(s.codexAgent({ fields: { name: 'guard', description: 'D', disallowedTools: 'Write' }, body: 'B' }), [...header, 'name = "guard"', 'description = "D"', 'sandbox_mode = "read-only"', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard', disallowedTools: 'Edit, Bash' }, body: 'B' }), [...header, 'name = "guard"', 'description = ""', 'sandbox_mode = "read-only"', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard', disallowedTools: 'Editor' }, body: 'B' }), [...header, 'name = "guard"', 'description = ""', "developer_instructions = '''\nB\n'''", ''].join('\n'));
  assert.equal(s.codexAgent({ fields: { name: 'guard' }, body: 'B' }), [...header, 'name = "guard"', 'description = ""', "developer_instructions = '''\nB\n'''", ''].join('\n'));
});

test('the Codex agent: a body with three quotes is written in a basic string, escaped', () => {
  assert.equal(s.codexAgent({ fields: { name: 'guard' }, body: "it's '''x\\y\"\"\"" }), [...header, 'name = "guard"', 'description = ""', 'developer_instructions = """\nit\'s \'\'\'x\\\\y\\"\\"\\"\n"""', ''].join('\n'));
});

test('parseAgent: a line of the body shaped like a field is not a field, an empty body stays empty', () => {
  assert.deepEqual(s.parseAgent('---\nname: a\n---\nnote: text'), { fields: { name: 'a' }, body: 'note: text' });
  assert.deepEqual(s.parseAgent('---\nname: a\n---\n'), { fields: { name: 'a' }, body: '' });
  assert.deepEqual(s.parseAgent('---\nname: a\n---'), { fields: { name: 'a' }, body: '' });
});

test('the scripts: the commands of the toolkit, the wanted ones inside design/ or in the repository package.json', () => {
  assert.deepEqual([...s.TOOL_SCRIPTS], ['check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate', 'skills']);
  assert.equal(Object.isFrozen(s.TOOL_SCRIPTS), true);
  assert.deepEqual(s.wantedScripts(true, 'design'), {
    serve: 'dezaign serve', check: 'dezaign check', shoot: 'dezaign shoot', status: 'dezaign status', comments: 'dezaign comments', wireframes: 'dezaign wireframes',
    diagrams: 'dezaign diagrams', documents: 'dezaign documents', deliver: 'dezaign deliver', migrate: 'dezaign migrate', skills: 'dezaign skills',
  });
  assert.deepEqual(s.wantedScripts(false, 'design'), {
    design: 'dezaign serve', 'design:check': 'dezaign check', 'design:shoot': 'dezaign shoot', 'design:status': 'dezaign status', 'design:comments': 'dezaign comments',
    'design:wireframes': 'dezaign wireframes', 'design:diagrams': 'dezaign diagrams', 'design:documents': 'dezaign documents', 'design:deliver': 'dezaign deliver',
    'design:migrate': 'dezaign migrate', 'design:skills': 'dezaign skills',
  });
});

test('script changes: the same command or a missing one is set, another command of the project is kept and named', () => {
  const existing = { test: 'node t', design: 'dezaign serve', 'design:check': 'my check', 'design:shoot': '' };
  const changes = s.scriptChanges(existing, { design: 'dezaign serve', 'design:check': 'dezaign check', 'design:shoot': 'dezaign shoot', 'design:new': 'dezaign new' });
  assert.deepEqual(changes, { set: [['design', 'dezaign serve'], ['design:shoot', 'dezaign shoot'], ['design:new', 'dezaign new']], kept: ['design:check'] });
  assert.deepEqual(existing, { test: 'node t', design: 'dezaign serve', 'design:check': 'my check', 'design:shoot': '' }, 'the scripts read are not changed');
  assert.deepEqual(s.scriptChanges({}, { a: 'x' }), { set: [['a', 'x']], kept: [] });
  // 0.1.x read `scripts` as it came: a text, a number or an array has no script of that name, so everything is to set (the command's assignment then stops on a text)
  // @ts-expect-error: scripts that are a text
  assert.deepEqual(s.scriptChanges('text', { a: 'x' }), { set: [['a', 'x']], kept: [] });
  // @ts-expect-error: scripts that are a list
  assert.deepEqual(s.scriptChanges([], { a: 'x' }), { set: [['a', 'x']], kept: [] });
  assert.equal(s.keptScriptsLine(['a', 'b'], 'dezaign'), "Kept the project's own scripts a, b (dezaign <command> does the same).");
});

test('the package.json: new one, the toolkit as devDependency, the note and the command to start', () => {
  assert.deepEqual([s.newPackageJson(true, 'shop'), s.newPackageJson(false, 'shop')], [{ name: 'shop-design', private: true }, { name: 'shop', private: true }]);
  assert.deepEqual(s.withToolkit({ vitest: '^1' }, '^0.2.0'), { vitest: '^1', 'dezaign-toolkit': '^0.2.0' });
  assert.deepEqual(s.withToolkit(undefined, 'file:../x'), { 'dezaign-toolkit': 'file:../x' });
  assert.deepEqual(s.withToolkit({ 'dezaign-toolkit': '^0.1.0' }, '^0.2.0'), { 'dezaign-toolkit': '^0.2.0' });
  assert.deepEqual([s.scriptsNote(true), s.scriptsNote(false)], ['scripts serve, check… and the devDependency dezaign-toolkit', 'scripts design, design:check… and the devDependency dezaign-toolkit']);
  assert.deepEqual([s.runCommand(true, 'dz'), s.runCommand(false, 'dz')], ['cd dz && npm run serve', 'npm run design']);
});

test('design.json: the name of the project or of its folder, the owner when git has one; an empty design has no page nor component', () => {
  // @ts-expect-error: pages that are numbers
  assert.deepEqual(s.describedDesign({ name: 'old', pages: [1] }, 'shop', 'repo', 'Ana'), { name: 'shop', pages: [1], owner: 'Ana' });
  assert.deepEqual(s.describedDesign({ owner: 'Bob' }, undefined, 'repo', ''), { owner: 'Bob', name: 'repo' });
  // @ts-expect-error: a null name
  assert.deepEqual(s.describedDesign({}, null, 'repo', undefined), { name: 'repo' });
  assert.deepEqual(s.describedDesign({ owner: 'Bob' }, 'shop', 'repo', 'Ats\uFFFD'), { owner: 'Bob', name: 'shop' });
  // @ts-expect-error: entries that are numbers
  assert.deepEqual(s.emptiedDesign({ name: 'x', pages: [1], components: [2], languages: ['en'] }), { name: 'x', pages: [], components: [], languages: ['en'] });
});

test('the example design is copied without its screenshots, delivery records and private files', () => {
  assert.deepEqual(['ui/pages/home/index.html', 'ui/screenshotsx/a', 'screenshotsy', 'ui/.deliveryx'].map(s.isTemplateFile), [true, true, true, true]);
  assert.deepEqual(['ui/screenshots', 'ui/screenshots/pages/a.png', 'screenshots', '.delivery/ui.json', 'architecture/.delivery'].map(s.isTemplateFile), [false, false, false, false, false]);
  assert.deepEqual(['.dezaign-credentials', 'ui/.Dezaign-x'].map(s.isTemplateFile), [false, false]);
  assert.deepEqual([...s.SCREENSHOT_FOLDERS], ['ui/screenshots', 'architecture/screenshots']);
  assert.deepEqual([...s.EXAMPLE_FOLDERS], ['ui/pages', 'ui/components', 'ui/wireframes', 'architecture/diagrams', 'architecture/docs', 'documents']);
  assert.deepEqual([Object.isFrozen(s.SCREENSHOT_FOLDERS), Object.isFrozen(s.EXAMPLE_FOLDERS), Object.isFrozen(s.NOTE_FILES)], [true, true, true]);
  assert.equal(s.EMPTY_COMPONENTS_INDEX, '// Registers every component. A new component adds its import here and its stylesheet in components.css.\n// A component written in <id>.ts is imported as <id>.js: the local server compiles it.\n');
  assert.equal(s.EMPTY_COMPONENTS_CSS, '/* Every component stylesheet. A new component adds its line here and its import in index.js. */\n');
});

test('a line of the report: the verb padded to 9, the path, the note', () => {
  assert.equal(s.reportLine('created', 'design'), '  created   design');
  assert.equal(s.reportLine('created', 'design', 'the design, empty'), '  created   design  (the design, empty)');
  assert.equal(s.reportLine('skills', '.agents/skills', 'a, b'), '  skills    .agents/skills  (a, b)');
  assert.equal(s.reportLine('longer-verb', 'x'), '  longer-verb x');
});

test('the .gitignore: the lines it lacks, the block appended after a blank line, the rule of the cloned layout removed', () => {
  assert.deepEqual(s.missingIgnoreLines('', false, 'design'), ['design/*/screenshots/*', 'design/**/.dezaign-*']);
  assert.deepEqual(s.missingIgnoreLines('a\r\ndesign/*/screenshots/*\r\n', true, 'design'), ['design/**/.dezaign-*', 'design/node_modules/']);
  assert.deepEqual(s.missingIgnoreLines('design/*/screenshots/*\ndesign/**/.dezaign-*\ndesign/node_modules/', true, 'design'), []);
  assert.deepEqual(s.missingIgnoreLines('x design/node_modules/', true, 'design'), ['design/*/screenshots/*', 'design/**/.dezaign-*', 'design/node_modules/']);
  // made from the path of the folder (designDirPath), a nested one included; the root has no folder
  assert.deepEqual(s.missingIgnoreLines('', true, 'a/b'), ['a/b/*/screenshots/*', 'a/b/**/.dezaign-*', 'a/b/node_modules/']);
  assert.deepEqual(s.missingIgnoreLines('', false, ''), ['*/screenshots/*', '**/.dezaign-*']);
  // the folder is escaped for git, never the `*` of the rules; an escaped line already there is not added again
  const escaped = ['\\#d/*/screenshots/*', '\\#d/**/.dezaign-*', '\\#d/node_modules/'];
  assert.deepEqual(s.missingIgnoreLines('', true, '#d'), escaped);
  assert.deepEqual(s.missingIgnoreLines(escaped.join('\n'), true, '#d'), []);
  assert.deepEqual(['design', 'a[b', 'a]b', 'a*b', 'a?b', '#a', '!a', 'a#!', 'x/#a'].map(s.ignorePatternPath), ['design', 'a\\[b', 'a\\]b', 'a\\*b', 'a\\?b', '\\#a', '\\!a', 'a#!', 'x/#a']);
  assert.equal(s.withIgnoreBlock('', ['d/*/screenshots/*'], false), '# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed\nd/*/screenshots/*\n');
  assert.equal(s.withIgnoreBlock('node_modules\n', ['d/*/screenshots/*', 'd/node_modules/'], true), 'node_modules\n\n# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed; the package of design/\nd/*/screenshots/*\nd/node_modules/\n');
  assert.equal(s.withIgnoreBlock('dist', ['x'], false), 'dist\n\n# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed\nx\n');
  assert.deepEqual(s.withoutClonedRule('a\ndesign/content/*/screenshots/*\n b', 'design'), { text: 'a\n b', changed: true });
  assert.deepEqual(s.withoutClonedRule('a\r\n  design/content/*/screenshots/*  \r\nb', 'design'), { text: 'a\nb', changed: true });
  assert.deepEqual(s.withoutClonedRule('a\r\nb', 'design'), { text: 'a\nb', changed: false });
  assert.deepEqual(s.withoutClonedRule('a\nb', 'other'), { text: 'a\nb', changed: false });
  assert.equal(s.staleIgnoreLine('design'), '.gitignore still names design/content/: look at those lines.');
});

test('the skills go to .agents/skills and, for Claude Code, .claude/skills; the agent files are the .md ones', () => {
  assert.deepEqual([s.skillTargets([]), s.skillTargets(['codex']), s.skillTargets(['claude']), s.skillTargets(['claude', 'codex'])], [['.agents/skills'], ['.agents/skills'], ['.agents/skills', '.claude/skills'], ['.agents/skills', '.claude/skills']]);
  assert.deepEqual(s.agentFiles(['design-guardian.md', 'notes.txt', 'x.md.bak', 'y.md']), ['design-guardian.md', 'y.md']);
});

test('where an agent file goes: Claude Code keeps the file, Codex gets a TOML named after the agent, else .agents/agents', () => {
  const agent = { fields: { name: 'guard', description: 'D' }, body: 'B' };
  const toml = s.codexAgent(agent);
  assert.deepEqual(s.agentTargets(['claude'], 'g.md', 'TEXT', agent), [['.claude/agents/g.md', 'TEXT']]);
  assert.deepEqual(s.agentTargets(['codex'], 'g.md', 'TEXT', agent), [['.codex/agents/guard.toml', toml]]);
  assert.deepEqual(s.agentTargets(['claude', 'codex'], 'g.md', 'TEXT', agent), [['.claude/agents/g.md', 'TEXT'], ['.codex/agents/guard.toml', toml]]);
  assert.deepEqual(s.agentTargets([], 'g.md', 'TEXT', agent), [['.agents/agents/g.md', 'TEXT']]);
  const nameless = { fields: {}, body: 'B' };
  assert.deepEqual(s.agentTargets(['codex'], 'file-name.md', 'T', nameless), [['.codex/agents/file-name.toml', s.codexAgent(nameless)]]);
});

const note = [
  '<!-- dezaign:start -->',
  '## Design',
  'The design is in `design/` (Dezaign Toolkit, the npm package dezaign-toolkit: the toolkit itself is in node_modules, never copied here). Read the skills `design-toolkit` and `design-prototyping` before any design work and before implementing a screen. Commands: in design/: npm run serve, npm run check, npm run shoot (or npx dezaign help).',
  '<!-- dezaign:end -->',
].join('\n');

test('the note for the agents: its text, and the file it goes into (replaced between its markers, else added)', () => {
  assert.equal(s.agentNote('design', true), note);
  assert.equal(s.agentNote('dz', false), note.replace('`design/`', '`dz/`').replace('in design/: npm run serve, npm run check, npm run shoot', 'npm run design, npm run design:check, npm run design:shoot'));
  assert.deepEqual([...s.NOTE_FILES], ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);
  assert.equal(s.withAgentNote('# Rules\n', 'NOTE'), '# Rules\n\nNOTE\n');
  assert.equal(s.withAgentNote('# Rules', 'NOTE'), '# Rules\n\nNOTE\n');
  assert.equal(s.withAgentNote('', 'NOTE'), '\n\nNOTE\n');
  assert.equal(s.withAgentNote('a\n<!-- dezaign:start -->\nold\n<!-- dezaign:end -->\nb\n', 'NOTE'), 'a\nNOTE\nb\n');
  // kept from 0.1.x: the note replaces with String.replace, so `$&` in it (a folder name) stands for the text it replaces
  assert.equal(s.withAgentNote('a $& b <!-- dezaign:start -->x<!-- dezaign:end -->', 'N$&N'), 'a $& b N<!-- dezaign:start -->x<!-- dezaign:end -->N');
});

test('where the scripts go: the question and its default, the answer starting with i is inside', () => {
  assert.equal(s.placeQuestion('design', true), "Scripts and dependency: in the repository's package.json (a JavaScript project) or in design/package.json (any other)? [ROOT/inside]");
  assert.equal(s.placeQuestion('dz', false), "Scripts and dependency: in the repository's package.json (a JavaScript project) or in dz/package.json (any other)? [root/INSIDE]");
  assert.deepEqual([s.defaultPlace(true), s.defaultPlace(false)], ['root', 'inside']);
  assert.deepEqual(['i', 'Inside', 'I', 'root', '', 'ni'].map(s.isInsideAnswer), [true, true, true, false, false, false]);
});

test('what init says at the end: the next command, what is missing, the last line', () => {
  assert.deepEqual(s.finishLines('design', 'npm run design', ['claude'], 2), ['\nNext: npm run design, then open http://localhost:4300/', 'Nothing was committed: look at the change (git status), then commit it.']);
  assert.deepEqual(s.finishLines('design', 'cd dz && npm run serve', [], 0), [
    '\nNext: cd dz && npm run serve, then open http://localhost:4300/',
    'No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.',
    'No AGENTS.md nor CLAUDE.md here: tell your agents the design is in design/ and to read the skills design-toolkit and design-prototyping.',
    'Nothing was committed: look at the change (git status), then commit it.',
  ]);
  assert.deepEqual(s.finishLines('design', 'x', ['codex'], 0), [
    '\nNext: x, then open http://localhost:4300/',
    'No AGENTS.md nor CLAUDE.md here: tell your agents the design is in design/ and to read the skills design-toolkit and design-prototyping.',
    'Nothing was committed: look at the change (git status), then commit it.',
  ]);
  assert.deepEqual(s.finishLines('design', 'x', [], 1), [
    '\nNext: x, then open http://localhost:4300/',
    'No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.',
    'Nothing was committed: look at the change (git status), then commit it.',
  ]);
  // a repository with a tsconfig.json: its line comes after the others and before the last one
  const typescriptLine = 'This project has a tsconfig.json: if it covers dz/, add "dz" to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';
  assert.equal(s.typescriptProjectLine('dz'), typescriptLine);
  assert.deepEqual(s.finishLines('design', 'x', [], 0, typescriptLine), [
    '\nNext: x, then open http://localhost:4300/',
    'No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.',
    'No AGENTS.md nor CLAUDE.md here: tell your agents the design is in design/ and to read the skills design-toolkit and design-prototyping.',
    typescriptLine,
    'Nothing was committed: look at the change (git status), then commit it.',
  ]);
  // the line names the folder given
  assert.deepEqual(s.finishLines('dz', 'x', ['codex'], 0), [
    '\nNext: x, then open http://localhost:4300/',
    'No AGENTS.md nor CLAUDE.md here: tell your agents the design is in dz/ and to read the skills design-toolkit and design-prototyping.',
    'Nothing was committed: look at the change (git status), then commit it.',
  ]);
  assert.equal(s.noToolLine(), 'No agent tool found: --agents claude,codex puts the review agent where yours reads it.');
});

test('the folder of the design: design by default, closing slashes dropped', () => {
  assert.deepEqual([undefined, 'dz', 'dz/', 'dz\\\\', 'a/b//', '', 'a/b'].map(s.designDirOption), ['design', 'dz', 'dz', 'dz', 'a/b', '', 'a/b']);
});

test('the errors of init and adopt: the texts of 0.1.x', () => {
  refused(() => { throw s.clonedToolkitError('design'); }, 'setup-cloned-toolkit', 'design/ holds a toolkit cloned from its repository: npx dezaign-toolkit adopt turns it into this install', { dir: 'design' });
  refused(() => { throw s.designExistsError('dz'); }, 'setup-design-exists', 'dz/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)', { dir: 'dz' });
  refused(() => { throw s.nothingToAdoptError('design'); }, 'setup-nothing-to-adopt', 'no toolkit cloned in design/ (design/toolkit/ and design/content/design.json): nothing to adopt', { dir: 'design' });
  refused(() => { throw s.adoptClashError('design', ['ui', 'comments.json']); }, 'setup-adopt-clash', 'design/ already has ui, comments.json next to content/: move them first', { dir: 'design', clash: ['ui', 'comments.json'] });
});

test('adopt: what goes (the copy of the toolkit and its repository files, never content), what clashes, what is said, whether the answer stops it', () => {
  const names = ['content', 'toolkit', '.agents', 'node_modules', 'README.md', 'README.fr.md', 'LICENSE', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', '.gitignore', '.gitattributes', 'ui', 'notes.md', 'toolkit2', 'LICENSE.txt', 'my-yarn.lock'];
  assert.deepEqual(s.adoptedCopies(names), ['toolkit', '.agents', 'node_modules', 'README.md', 'README.fr.md', 'LICENSE', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', '.gitignore', '.gitattributes']);
  assert.deepEqual(s.adoptClash(['design.json', 'ui', 'content', 'documents'], (name) => ['ui', 'content', 'documents'].includes(name)), ['ui', 'documents']);
  assert.deepEqual(s.adoptClash(['ui'], () => false), []);
  assert.equal(s.adoptSummary('design', ['design.json', 'ui'], ['toolkit', 'package.json']), 'design/content/ (design.json, ui) moves to design/;\nremoved from design/: toolkit, package.json (the toolkit comes from the package from now on).');
  assert.deepEqual([s.adoptStops('y', false), s.adoptStops('Yes', false), s.adoptStops('n', false), s.adoptStops('', false), s.adoptStops('n', true), s.adoptStops('', true), s.adoptStops('y', true)], [false, false, true, true, false, false, false]);
});

test('what each agent tool leaves in a repository, frozen, and the tools found from it', () => {
  assert.deepEqual({ ...s.AGENT_TOOL_MARKERS }, { claude: ['.claude', 'CLAUDE.md'], codex: ['.codex', 'AGENTS.md'] });
  assert.deepEqual([Object.isFrozen(s.AGENT_TOOL_MARKERS), ...Object.values(s.AGENT_TOOL_MARKERS).map(Object.isFrozen)], [true, true, true]);
  assert.deepEqual(Object.keys(s.AGENT_TOOL_MARKERS), [...s.AGENT_TOOLS]);
});

test('the folder of --dir as a path of the file ports: `/` for a backslash, no empty segment, no `.`', () => {
  const cases = [['design', 'design'], ['ui/design', 'ui/design'], ['.\\ui//./design', 'ui/design'], ['./design', 'design'], ['a\\b', 'a/b'], ['.', ''], ['', ''], ['././', '']] as [string, string][];
  for (const [dir, path] of cases) assert.equal(s.designDirPath(dir), path, dir);
});

test('a --dir that leaves the repository is the setup-dir refusal, any other gives its path', () => {
  const message = (dir: string) => `--dir ${dir}: a folder inside the repository is needed (no absolute path, no drive letter, no ..)`;
  for (const dir of ['/abs', '\\abs', '\\\\host\\share', '//host/share', 'C:', 'x:y/z', 'c:/x', 'D:rel', '..', '../x', 'a/../b', 'a\\..\\b', 'a/..']) refused(() => s.checkedDesignDir(dir), 'setup-dir', message(dir), { dir });
  for (const [dir, path] of [['design', 'design'], ['.', ''], ['./a/./b', 'a/b'], ['a..b', 'a..b'], ['..x', '..x'], ['.hidden', '.hidden']] as [string, string][]) assert.equal(s.checkedDesignDir(dir), path, dir);
  refused(() => { throw s.setupDirError('../x'); }, 'setup-dir', message('../x'), { dir: '../x' });
});

test('what the setup commands say and ask, word for word', () => {
  assert.deepEqual({ ...s.REPORT_VERBS }, { created: 'created', changed: 'changed', skills: 'skills', agent: 'agent', moved: 'moved', removed: 'removed' });
  assert.equal(Object.isFrozen(s.REPORT_VERBS), true);
  assert.equal(s.designNote(true), 'the design, empty');
  assert.equal(s.designNote(false), 'the design, with its example pages: delete them once you have yours');
  assert.equal(s.AGENT_NOTE_REPORT, 'the note "Design" for the agents');
  assert.equal(s.adoptedNote('dz'), 'the design, from dz/content/');
  assert.equal(s.askPrompt('Go on? [y/N]'), 'Go on? [y/N] ');
  assert.equal(s.ADOPT_QUESTION, 'Go on? [y/N]');
  assert.equal(s.adoptDryRunLine(false), 'Dry run: nothing changed.');
  assert.equal(s.ADOPT_STOPPED_LINE, 'Stopped: nothing changed.');
  assert.deepEqual(s.PACKAGE_MANAGERS.map((manager) => s.installLine(manager, 'R:/repo')), ['npm install in R:/repo…', 'pnpm install in R:/repo…', 'yarn install in R:/repo…', 'bun install in R:/repo…']);
  assert.deepEqual(s.PACKAGE_MANAGERS.map((manager) => s.installProblemLine(manager, 'R:/repo', 1)), ['npm install did not finish: run it again there.', 'pnpm install did not finish: run it again there.', 'yarn install did not finish: run it again there.', 'bun install did not finish: run it again there.']);
  assert.equal(s.installProblemLine('yarn', 'R:/repo', null, 'spawn yarn ENOENT'), 'yarn install could not run (spawn yarn ENOENT): install yarn if it is missing, then run yarn install in R:/repo.');
  assert.equal(s.installProblemLine('yarn', 'R:/repo', null), 'yarn install did not finish: run it again there.');
  assert.equal(s.DONE_LINE, '\nDone:');
});

test('the text files of an empty design: empty, and no other file', () => {
  assert.equal(s.emptiedTextFile('keys.ts'), 'export const StringKeys = {\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n');
  assert.equal(s.emptiedTextFile('pt-BR.ts'), "import type { StringsType } from './keys.js';\nconst ptBR: StringsType = {\n};\nexport default ptBR;\n");
  assert.equal(s.emptiedTextFile('en.json'), '{}\n');
  assert.deepEqual(['x.d.ts', 'notes.md', '.gitkeep'].map(s.emptiedTextFile), [null, null, null]);
});

test('the command of a script: it names the folder of the design for the scripts of the repository, unless it is design', () => {
  const cases: [boolean, string, string][] = [[false, 'design', 'dezaign'], [false, 'dz', 'dezaign --content "dz"'], [false, 'apps/web/design', 'dezaign --content "apps/web/design"'], [true, 'dz', 'dezaign'], [true, 'design', 'dezaign']];
  for (const [inside, path, command] of cases) assert.equal(s.dezaignCommand(inside, path), command, `${inside} ${path}`);
});

test('the wanted scripts of another folder: every one of the repository names it, those inside the folder do not', () => {
  const run = 'dezaign --content "apps/web/design"';
  assert.deepEqual(s.wantedScripts(false, 'apps/web/design'), {
    design: `${run} serve`, 'design:check': `${run} check`, 'design:shoot': `${run} shoot`, 'design:status': `${run} status`, 'design:comments': `${run} comments`,
    'design:wireframes': `${run} wireframes`, 'design:diagrams': `${run} diagrams`, 'design:documents': `${run} documents`, 'design:deliver': `${run} deliver`,
    'design:migrate': `${run} migrate`, 'design:skills': `${run} skills`,
  });
  assert.deepEqual(s.wantedScripts(true, 'dz'), {
    serve: 'dezaign serve', check: 'dezaign check', shoot: 'dezaign shoot', status: 'dezaign status', comments: 'dezaign comments', wireframes: 'dezaign wireframes',
    diagrams: 'dezaign diagrams', documents: 'dezaign documents', deliver: 'dezaign deliver', migrate: 'dezaign migrate', skills: 'dezaign skills',
  });
});

test('the line of the kept scripts names the command of the scripts', () => {
  assert.equal(s.keptScriptsLine(['design:check'], 'dezaign --content "dz"'), 'Kept the project\'s own scripts design:check (dezaign --content "dz" <command> does the same).');
});

const scriptDirMessage = (dir: string) => `--dir ${dir}: the scripts of the repository's package.json cannot name this folder (only letters, digits, spaces and . _ - + @ ( ) , & ' /): choose another name, or --inside`;

test('the refusal of a folder the scripts cannot name', () => {
  refused(() => { throw s.scriptDirError('a$b'); }, 'setup-script-dir', scriptDirMessage('a$b'), { dir: 'a$b' });
});

test('the scripts of the repository accept letters with their accents, digits, spaces and . _ - + @ ( ) , & \' /', () => {
  // the two forms of é: one character, and e followed by its combining accent
  const accepted = ['abcXYZ', '\u00e9t\u00e9', 'e\u0301te\u0301', '\u65e5\u672c', '0129', 'a b', 'a.b', 'a_b', 'a-b', 'a+b', 'a@b', 'a(b)', 'a,b', 'a&b', "l'app", 'apps/web/design'];
  assert.equal(accepted.length, 16);
  for (const path of accepted) assert.equal(s.checkScriptDir(path, path, false), undefined, path);
});

test('the scripts of the repository refuse any other character; design/package.json takes it', () => {
  const refusedNames = ['a"b', 'a$b', 'a`b', 'a%b', 'a!b', 'a;b', 'a\nb'];
  assert.equal(refusedNames.length, 7);
  for (const name of refusedNames) {
    refused(() => s.checkScriptDir(name, name, false), 'setup-script-dir', scriptDirMessage(name), { dir: name });
    assert.equal(s.checkScriptDir(name, name, true), undefined, name);
  }
  // the message shows the folder as --dir wrote it, the check reads its path
  refused(() => s.checkScriptDir('.\\a$b', 'a$b', false), 'setup-script-dir', scriptDirMessage('.\\a$b'), { dir: '.\\a$b' });
});

test('the package managers and the lock files that show them, frozen', () => {
  assert.deepEqual([...s.PACKAGE_MANAGERS], ['npm', 'pnpm', 'yarn', 'bun']);
  assert.deepEqual({ ...s.LOCK_FILES }, { pnpm: ['pnpm-lock.yaml'], yarn: ['yarn.lock'], bun: ['bun.lock', 'bun.lockb'] });
  assert.deepEqual([...s.LOCK_FILE_NAMES], ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']);
  assert.deepEqual([s.PACKAGE_MANAGERS, s.LOCK_FILES, ...Object.values(s.LOCK_FILES), s.LOCK_FILE_NAMES].map(Object.isFrozen), [true, true, true, true, true, true]);
});

const managerOf = (declared: unknown, ...files: string[]) => s.packageManagerOf(declared, (name) => files.includes(name));

test('the package manager: the one "packageManager" names, before the lock files', () => {
  assert.deepEqual(['npm@11.0.0', 'pnpm@10.1.0+sha512.abc', 'yarn@4.0.0', 'bun@1.2.0', 'pnpm'].map((declared) => managerOf(declared)), ['npm', 'pnpm', 'yarn', 'bun', 'pnpm']);
  assert.deepEqual([managerOf('npm@11.0.0', 'pnpm-lock.yaml'), managerOf('yarn@1.22.0', 'pnpm-lock.yaml', 'bun.lock')], ['npm', 'yarn']);
});

test('the package manager: without an exact name, the lock file (pnpm, yarn, then bun), else npm', () => {
  assert.deepEqual([['pnpm-lock.yaml'], ['yarn.lock'], ['bun.lock'], ['bun.lockb'], ['package-lock.json'], []].map((files) => managerOf(undefined, ...files)), ['pnpm', 'yarn', 'bun', 'bun', 'npm', 'npm']);
  assert.deepEqual([managerOf(undefined, 'bun.lock', 'yarn.lock', 'pnpm-lock.yaml'), managerOf(undefined, 'bun.lockb', 'yarn.lock')], ['pnpm', 'yarn']);
  const notNames = ['PNPM@10', ' pnpm@10', 'pnpm10', 'cnpm@9', 'constructor', '', '@10', 5, null, ['pnpm'], { name: 'pnpm' }];
  assert.deepEqual(notNames.map((declared) => managerOf(declared, 'yarn.lock')), notNames.map(() => 'yarn'));
  assert.equal(managerOf('deno@2'), 'npm');
});

test('the version of the toolkit: a declared one that does not come from the registry is kept', () => {
  const kept = [
    'file:../dezaign-toolkit', 'link:../dezaign-toolkit', 'workspace:*', 'workspace:^', 'catalog:', 'catalog:design', 'portal:../x',
    'git+ssh://git@github.com/a/b.git', 'git://github.com/a/b.git', 'github:a/b#v1', 'https://example.com/toolkit.tgz', 'a/b', 'a/b#semver:^1',
    './toolkit', '../toolkit', '/opt/toolkit', '~/toolkit', 'C:\\toolkit', '..\\toolkit', '.', '..', '.toolkit', '...', 'toolkit.tgz', 'toolkit.tar.gz', 'toolkit.TAR', ' file:../x ', '\t.toolkit\n', ' toolkit.tgz ',
  ];
  assert.deepEqual(kept.map((declared) => s.toolkitSpec(declared, '^9.9.9', false)), kept);
});

test('the version of the toolkit: a registry one, or none, gets the written one', () => {
  const replaced = ['^0.1.0', '~0.2.0', '0.2.0', 'v0.2.0', '>=0.1.0 <1', '^0.1 || ^0.2', '1.x', '*', '', 'latest', '0.2.0-beta.1+build', 'npm:other@^1', 'npm:@scope/other@1', '>=0.1.0, <1', '\t^1', '^1\n', ' 0.2.0 ', 'NPM:x@1', ' npm:@scope/other@1 ', undefined, null, 5, ['file:x']];
  assert.deepEqual(replaced.map((declared) => s.toolkitSpec(declared, '^9.9.9', false)), replaced.map(() => '^9.9.9'));
});

test('whether a declared toolkit is kept, and the note of a package.json that gets no devDependency', () => {
  assert.deepEqual([s.keepsToolkit('workspace:*', false), s.keepsToolkit('workspace:*', true), s.keepsToolkit('^0.1.0', false), s.keepsToolkit(undefined, false)], [true, false, false, false]);
  assert.deepEqual([s.scriptsNote(true, false), s.scriptsNote(false, false)], ['scripts serve, check…', 'scripts design, design:check…']);
});

test('the version of the toolkit: an explicit one (DEZAIGN_SPEC) replaces any declared one', () => {
  assert.deepEqual(['file:../x', 'workspace:*', '^0.1.0', undefined].map((declared) => s.toolkitSpec(declared, 'file:asked', true)), ['file:asked', 'file:asked', 'file:asked', 'file:asked']);
});

test('the devDependencies to write: none beside a kept toolkit of "dependencies", else the declared one when kept, else the written one', () => {
  const written = (dependencies: Record<string, unknown> | undefined, devDependencies: Record<string, string> | undefined, explicit = false) => s.devDependenciesWithToolkit(dependencies, devDependencies, '^9.9.9', explicit);
  assert.equal(written({ 'dezaign-toolkit': 'workspace:*' }, { other: '1' }), null);
  assert.deepEqual(written(undefined, { other: '1', 'dezaign-toolkit': 'file:../x' }), { other: '1', 'dezaign-toolkit': 'file:../x' });
  assert.deepEqual(written({ 'dezaign-toolkit': '^0.1.0' }, undefined), { 'dezaign-toolkit': '^9.9.9' });
  assert.deepEqual(written({ 'dezaign-toolkit': 'file:../x' }, undefined, true), { 'dezaign-toolkit': '^9.9.9' });
});
