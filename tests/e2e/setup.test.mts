// Characterization of the setup commands of 0.1.x (init, adopt, skills of toolkit/tools/setup.mjs), as real processes in
// throw-away folders. What the commands copy from .agents/ depends on the agent files of the checkout (a development
// checkout has more than the package): the tests fix the report lines that do not, and the shipped files.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join } from 'node:path';
import { EXAMPLE, ROOT, hasGit, listFiles, makeGit, makeTempFolder, runCli } from './helpers/design-fixture.mts';

const { version }: { version: string } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const ARGS = ['--yes', '--no-install'];
// the example as 0.1.x shipped it keeps its texts in JSON
const JSON_TEXTS = 'warning: i18n/: texts in JSON, still read; the migrate command converts them to typed texts\n';

// the report without the lines that name the agent files, and the lists of skills cut off
const stable = (stdout: string) => stdout.split('\n').filter((line) => !line.startsWith('  agent ')).map((line) => line.replace(/^(  skills    \S+)  \(.*\)$/, '$1'));
const withTemp = <T,>(work: (dir: string) => T) => {
  const temp = makeTempFolder();
  try {
    return work(temp.dir);
  } finally {
    temp.cleanup();
  }
};

// a `pnpm` that only writes down how it was run, in a folder of its own to put first on PATH: nothing is installed, no network
function stubPnpm(dir: string) {
  mkdirSync(dir);
  writeFileSync(join(dir, 'stub.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync(new URL('ran.json', import.meta.url), JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));\n");
  if (process.platform === 'win32') writeFileSync(join(dir, 'pnpm.cmd'), `@"${process.execPath}" "%~dp0stub.mjs" %*\r\n`);
  else {
    writeFileSync(join(dir, 'pnpm'), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/stub.mjs" "$@"\n`);
    chmodSync(join(dir, 'pnpm'), 0o755);
  }
  // under the name the environment has it (Path on Windows): two would leave the system to pick one
  const name = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  return { [name]: `${dir}${delimiter}${process.env[name] ?? ''}` };
}

describe('init', () => {
  test('in a pnpm project it runs pnpm install where it wrote the package.json, not npm', () => withTemp((dir) => {
    const app = join(dir, 'app');
    mkdirSync(app);
    writeFileSync(join(app, 'package.json'), '{"name":"shop"}\n');
    writeFileSync(join(app, 'pnpm-lock.yaml'), '');
    const env = stubPnpm(join(dir, 'bin'));
    const result = runCli(['init', '--empty', '--yes', '--root'], { cwd: app, env });
    assert.deepEqual([result.status, result.stderr, result.stdout.split('\n')[0]!.startsWith('pnpm install in ')], [0, '', true]);
    const ran: { args: string[]; cwd: string } = JSON.parse(readFileSync(join(dir, 'bin', 'ran.json'), 'utf8'));
    assert.deepEqual({ args: ran.args, cwd: realpathSync.native(ran.cwd) }, { args: ['install'], cwd: realpathSync.native(app) });
    assert.equal(existsSync(join(app, 'package-lock.json')), false);
  }));

  test('creates an empty design in design/, its package.json, its .gitignore and the review agent', () => withTemp((dir) => {
    const result = runCli(['init', '--empty', ...ARGS], { cwd: dir });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.deepEqual(stable(result.stdout), [
      '',
      'Done:',
      '  created   design  (the design, empty)',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
      '  skills    .agents/skills',
      '',
      'Next: cd design && npm run serve, then open http://localhost:4300/',
      'No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.',
      'No AGENTS.md nor CLAUDE.md here: tell your agents the design is in design/ and to read the skills design-toolkit and design-prototyping.',
      'Nothing was committed: look at the change (git status), then commit it.',
      '',
    ]);
    assert.deepEqual(listFiles(dir).filter((path) => path.startsWith('design/') || path === '.gitignore'), [
      '.gitignore',
      'design/architecture/diagrams/.gitkeep',
      'design/architecture/docs/.gitkeep',
      'design/comments.json',
      'design/design.json',
      'design/documents/.gitkeep',
      'design/package.json',
      'design/tsconfig.json',
      'design/ui/DECISIONS.md',
      'design/ui/changes/_TEMPLATE.md',
      'design/ui/components/components.css',
      'design/ui/components/index.js',
      'design/ui/i18n/en.ts',
      'design/ui/i18n/fr.ts',
      'design/ui/i18n/keys.ts',
      'design/ui/pages/.gitkeep',
      'design/ui/spec/index.html',
      'design/ui/spec/screens.json',
      'design/ui/styles/base.css',
      'design/ui/tokens/tokens.css',
      'design/ui/wireframes/.gitkeep',
    ]);
    assert.deepEqual(listFiles(dir).filter((path) => path === '.agents/agents/design-guardian.md' || path === '.agents/skills/design-toolkit/SKILL.md'), ['.agents/agents/design-guardian.md', '.agents/skills/design-toolkit/SKILL.md']);
  }));

  test('with no package.json it puts the scripts in design/package.json and ignores the screenshots', () => withTemp((dir) => {
    runCli(['init', '--empty', ...ARGS], { cwd: dir });
    const scripts = Object.fromEntries(['check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate', 'skills'].map((name) => [name, `dezaign ${name}`]));
    const data = JSON.parse(readFileSync(join(dir, 'design', 'package.json'), 'utf8'));
    assert.deepEqual({ name: data.name, private: data.private, scripts: data.scripts, devDependencies: data.devDependencies }, {
      name: `${basename(dir)}-design`,
      private: true,
      scripts: { serve: 'dezaign serve', ...scripts },
      devDependencies: { 'dezaign-toolkit': `^${version}` },
    });
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), '# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed; the package of design/\ndesign/*/screenshots/*\ndesign/**/.dezaign-*\ndesign/node_modules/\n');
    const design = JSON.parse(readFileSync(join(dir, 'design', 'design.json'), 'utf8'));
    assert.deepEqual({ name: design.name, pages: design.pages, components: design.components, languages: design.languages }, { name: basename(dir), pages: [], components: [], languages: ['en', 'fr'] });
    // empty typed texts: no key, and each language typed by the list
    assert.equal(readFileSync(join(dir, 'design', 'ui', 'i18n', 'keys.ts'), 'utf8'), 'export const StringKeys = {\n} as const;\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\nexport type StringsType = Record<StringKeys, string>;\n');
    assert.equal(readFileSync(join(dir, 'design', 'ui', 'i18n', 'en.ts'), 'utf8'), "import type { StringsType } from './keys.js';\nconst en: StringsType = {\n};\nexport default en;\n");
  }));

  test('the new design is found from the folder and passes the check', () => withTemp((dir) => {
    runCli(['init', '--empty', ...ARGS], { cwd: dir });
    assert.deepEqual(runCli(['check'], { cwd: dir }), {
      status: 0,
      stdout: 'warning: no design/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design\n\nDesign check: OK\n',
      stderr: '',
    });
  }));

  test('with a package.json it adds prefixed scripts, keeps its own, and notes the design in AGENTS.md', () => withTemp((dir) => {
    writeFileSync(join(dir, 'package.json'), '{\n  "name": "app",\n  "scripts": { "design:check": "mine" }\n}\n');
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    writeFileSync(join(dir, '.gitignore'), 'node_modules/');
    const result = runCli(['init', '--agents', 'claude', '--dir', 'dz', ...ARGS], { cwd: dir });
    assert.deepEqual(stable(result.stdout), [
      'Kept the project\'s own scripts design:check (dezaign --content "dz" <command> does the same).',
      '',
      'Done:',
      '  created   dz  (the design, with its example pages: delete them once you have yours)',
      '  changed   package.json  (scripts design, design:check… and the devDependency dezaign-toolkit)',
      '  changed   .gitignore',
      '  skills    .agents/skills',
      '  skills    .claude/skills',
      '  changed   AGENTS.md  (the note "Design" for the agents)',
      '',
      'Next: npm run design, then open http://localhost:4300/',
      'Nothing was committed: look at the change (git status), then commit it.',
      '',
    ]);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), {
      name: 'app',
      scripts: {
        'design:check': 'mine',
        design: 'dezaign --content "dz" serve',
        'design:shoot': 'dezaign --content "dz" shoot',
        'design:status': 'dezaign --content "dz" status',
        'design:comments': 'dezaign --content "dz" comments',
        'design:wireframes': 'dezaign --content "dz" wireframes',
        'design:diagrams': 'dezaign --content "dz" diagrams',
        'design:documents': 'dezaign --content "dz" documents',
        'design:deliver': 'dezaign --content "dz" deliver',
        'design:migrate': 'dezaign --content "dz" migrate',
        'design:skills': 'dezaign --content "dz" skills',
      },
      devDependencies: { 'dezaign-toolkit': `^${version}` },
    });
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), '# Agents\n\n<!-- dezaign:start -->\n## Design\nThe design is in `dz/` (Dezaign Toolkit, the npm package dezaign-toolkit: the toolkit itself is in node_modules, never copied here). Read the skills `design-toolkit` and `design-prototyping` before any design work and before implementing a screen. Commands: npm run design, npm run design:check, npm run design:shoot (or npx dezaign help).\n<!-- dezaign:end -->\n');
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), 'node_modules/\n\n# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed\ndz/*/screenshots/*\ndz/**/.dezaign-*\n');
    assert.deepEqual(listFiles(dir).filter((path) => path === '.claude/agents/design-guardian.md' || path === '.claude/skills/design-prototyping/SKILL.md'), ['.claude/agents/design-guardian.md', '.claude/skills/design-prototyping/SKILL.md']);
    assert.deepEqual(readdirSync(join(dir, 'dz', 'ui', 'pages')).sort(), ['home', 'settings']);
    assert.deepEqual(listFiles(join(dir, 'dz')).filter((path) => /\.(js|ts)$/.test(path) || path === 'tsconfig.json'), [
      'tsconfig.json',
      'ui/components/app-shell/app-shell.ts',
      'ui/components/button/button.ts',
      'ui/components/index.js',
      'ui/i18n/en.ts',
      'ui/i18n/fr.ts',
      'ui/i18n/keys.ts',
      'ui/pages/home/page.ts',
    ]);
  }));

  test('refuses an existing folder, conflicting options, unknown arguments and unknown agent tools', () => withTemp((dir) => {
    runCli(['init', '--empty', ...ARGS], { cwd: dir });
    const cases = [
      [['init', '--empty', ...ARGS], 'dezaign: design/ exists already: nothing was changed (dezaign skills updates the skills; --dir <name> uses another folder)\n'],
      [['init', '--root', '--inside'], 'dezaign: --root or --inside, not both\n'],
      [['init', 'zap'], 'dezaign: unknown argument "zap" (dezaign help)\n'],
      [['init', '--agents', 'x', '--dir', 'other', ...ARGS], 'dezaign: unknown agent tool: x (claude, codex)\n'],
    ] satisfies [string[], string][];
    for (const [args, stderr] of cases) assert.deepEqual([args, runCli(args, { cwd: dir })], [args, { status: 1, stdout: '', stderr }]);
    // a refused --agents leaves nothing behind: the tools are checked before anything is written
    assert.equal(existsSync(join(dir, 'other')), false);
  }));

  test('a .gitignore that is not UTF-8 stops it before the design folder is made, and keeps its bytes', () => withTemp((dir) => {
    const bytes = Buffer.from('# café\n', 'latin1');
    writeFileSync(join(dir, '.gitignore'), bytes);
    assert.deepEqual(runCli(['init', ...ARGS], { cwd: dir }), { status: 1, stdout: '', stderr: 'dezaign: .gitignore is not UTF-8 text: save it as UTF-8 first\n' });
    assert.deepEqual(listFiles(dir), ['.gitignore']);
    assert.deepEqual(readFileSync(join(dir, '.gitignore')), bytes);
  }));

  test('in a repository with a tsconfig.json it says to exclude the design folder, and leaves the file as it was', () => withTemp((dir) => {
    // a comment: the file is not JSON, and is not parsed
    const tsconfig = '{\n  // mine\n  "compilerOptions": {}\n}\n';
    writeFileSync(join(dir, 'tsconfig.json'), tsconfig);
    const result = runCli(['init', '--empty', ...ARGS], { cwd: dir });
    assert.equal(result.status, 0);
    assert.deepEqual(stable(result.stdout).slice(-3), [
      'This project has a tsconfig.json: if it covers design/, add "design" to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.',
      'Nothing was committed: look at the change (git status), then commit it.',
      '',
    ]);
    assert.equal(readFileSync(join(dir, 'tsconfig.json'), 'utf8'), tsconfig);
  }));
});

describe('init --dir: a folder inside the repository (0.1.x wrote wherever it was told)', () => {
  test('--dir ../x is refused before anything is written', () => withTemp((dir) => {
    const inner = join(dir, 'repo');
    mkdirSync(inner);
    assert.deepEqual(runCli(['init', '--empty', '--dir', '../x', ...ARGS], { cwd: inner }), {
      status: 1,
      stdout: '',
      stderr: 'dezaign: --dir ../x: a folder inside the repository is needed (no absolute path, no drive letter, no ..)\n',
    });
    assert.deepEqual(readdirSync(dir), ['repo']);
    assert.deepEqual(readdirSync(inner), []);
  }));

  test('--dir ./design is the folder design, written as given in the texts', () => withTemp((dir) => {
    const result = runCli(['init', '--empty', '--dir', './design', ...ARGS], { cwd: dir });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.deepEqual(stable(result.stdout).slice(2, 5), [
      '  created   design  (the design, empty)',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  created   .gitignore',
    ]);
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), '# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed; the package of design/\ndesign/*/screenshots/*\ndesign/**/.dezaign-*\ndesign/node_modules/\n');
    assert.deepEqual(listFiles(dir).filter((path) => path === 'design/design.json'), ['design/design.json']);
  }));

  // `#` starts a comment and `[b]` is a class of characters unless the written line escapes them
  for (const [asked, folder] of [['./design', 'design'], ['#design', '#design'], ['a[b]c', 'a[b]c']] as const) {
    test(`--dir ${asked}: git ignores the screenshots, the private files and node_modules`, { skip: hasGit ? false : 'git is not installed' }, () => withTemp((dir) => {
      const git = makeGit({ GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' });
      git(dir, 'init', '--quiet');
      assert.equal(runCli(['init', '--empty', '--inside', '--dir', asked, ...ARGS], { cwd: dir }).status, 0);
      const ignored = [`${folder}/ui/screenshots/home.png`, `${folder}/.dezaign-credentials`, `${folder}/node_modules/a/index.js`];
      // check-ignore prints the paths it ignores among those asked, existing or not
      assert.equal(git(dir, 'check-ignore', '--', ...ignored, `${folder}/design.json`), ignored.join('\n'));
    }));
  }
});

describe('skills', () => {
  test('puts the skills and the agents where Claude Code and Codex read them', () => withTemp((dir) => {
    const result = runCli(['skills', '--agents', 'claude,codex'], { cwd: dir });
    assert.equal(result.status, 0);
    assert.deepEqual(stable(result.stdout).filter((line) => line !== ''), ['  skills    .agents/skills', '  skills    .claude/skills']);
    assert.deepEqual(listFiles(dir).filter((path) => path === '.claude/agents/design-guardian.md' || path === '.codex/agents/design-guardian.toml'), ['.claude/agents/design-guardian.md', '.codex/agents/design-guardian.toml']);
    const codex = readFileSync(join(dir, '.codex', 'agents', 'design-guardian.toml'), 'utf8');
    assert.deepEqual(codex.split('\n').slice(0, 3), ['# The design-guardian agent of the Dezaign Toolkit, for Codex. Made by dezaign skills from the toolkit\'s own file:', '# run dezaign skills again after an update of the package rather than editing it.', 'name = "design-guardian"']);
    assert.deepEqual(codex.split('\n').filter((line) => line.startsWith('sandbox_mode')), ['sandbox_mode = "read-only"']);
  }));

  test('refuses an unknown agent tool', () => withTemp((dir) => {
    assert.deepEqual(runCli(['skills', '--agents', 'zed'], { cwd: dir }), { status: 1, stdout: '', stderr: 'dezaign: unknown agent tool: zed (claude, codex)\n' });
  }));

  test('--content never takes an option for its folder, before or after skills; ./-x is a folder', () => withTemp((dir) => {
    for (const args of [['--content', '-dry-run', 'skills'], ['skills', '--content', '-dry-run'], ['--content', '-n', 'skills'], ['skills', '--content', '-n']]) {
      assert.deepEqual(runCli(args, { cwd: dir }), { status: 1, stdout: '', stderr: 'dezaign: --content needs a folder\n' }, args.join(' '));
    }
    assert.deepEqual(listFiles(dir), []);
    const result = runCli(['--content', './-x', 'skills'], { cwd: dir });
    assert.deepEqual([result.status, result.stderr], [0, '']);
  }));

  test('takes --content, as the scripts init writes give it', () => withTemp((dir) => {
    const result = runCli(['--content', 'design', 'skills', '--agents', 'claude'], { cwd: dir });
    assert.deepEqual([result.status, result.stderr], [0, '']);
    assert.deepEqual(listFiles(dir).filter((path) => path === '.claude/agents/design-guardian.md'), ['.claude/agents/design-guardian.md']);
  }));
});

describe('an argument a setup command does not take', () => {
  test('is refused, and nothing is written', () => withTemp((dir) => {
    for (const [args, option] of [[['init', '--dry-run'], '--dry-run'], [['skills', '--yes'], '--yes']] satisfies [string[], string][]) {
      assert.deepEqual(runCli(args, { cwd: dir }), { status: 1, stdout: '', stderr: `dezaign: unknown argument "${option}" (dezaign help)\n` });
    }
    assert.deepEqual(listFiles(dir), []);
  }));

  test('npm\'s own --dry-run stops init, which has none, in any letter case of its variable', () => withTemp((dir) => {
    for (const name of ['npm_config_dry_run', 'NPM_CONFIG_DRY_RUN']) {
      assert.deepEqual(runCli(['init', ...ARGS], { cwd: dir, env: { [name]: 'true' } }), {
        status: 1,
        stdout: '',
        stderr: 'dezaign: init has no dry run, and npm\'s dry-run option is on: nothing was written. To run it for real: run it again with npm\'s --no-dry-run option (before the command name with npx)\n',
      }, name);
    }
    assert.deepEqual(listFiles(dir), []);
  }));
});

describe('adopt', () => {
  // a design/ folder cloned from the toolkit: design/toolkit/ and design/content/
  const clone = (dir: string) => {
    mkdirSync(join(dir, 'design', 'toolkit'), { recursive: true });
    writeFileSync(join(dir, 'design', 'toolkit', 'x.js'), '');
    writeFileSync(join(dir, 'design', 'README.md'), 'x');
    writeFileSync(join(dir, 'design', 'package.json'), '{}');
    cpSync(EXAMPLE, join(dir, 'design', 'content'), { recursive: true, filter: (path) => !/screenshots/.test(path) });
  };

  test('--dry-run says what would move and what would go, and changes nothing', () => withTemp((dir) => {
    clone(dir);
    assert.deepEqual(runCli(['adopt', '--dry-run'], { cwd: dir }), {
      status: 0,
      stdout: 'design/content/ (architecture, comments.json, design.json, documents, ui) moves to design/;\nremoved from design/: package.json, README.md, toolkit (the toolkit comes from the package from now on).\nDry run: nothing changed.\n',
      stderr: '',
    });
    assert.deepEqual(readdirSync(join(dir, 'design')).sort(), ['README.md', 'content', 'package.json', 'toolkit']);
  }));

  test('with nothing cloned there is nothing to adopt', () => withTemp((dir) => {
    clone(dir);
    assert.deepEqual(runCli(['adopt', '--dry-run', '--dir', 'nope'], { cwd: dir }), { status: 1, stdout: '', stderr: 'dezaign: no toolkit cloned in nope/ (nope/toolkit/ and nope/content/design.json): nothing to adopt\n' });
  }));

  test('--yes moves the design up, removes the copy of the toolkit and installs the scripts', () => withTemp((dir) => {
    clone(dir);
    writeFileSync(join(dir, '.gitignore'), 'design/content/*/screenshots/*\nfoo\n');
    const result = runCli(['adopt', ...ARGS], { cwd: dir });
    assert.equal(result.status, 0);
    assert.deepEqual(stable(result.stdout), [
      'design/content/ (architecture, comments.json, design.json, documents, ui) moves to design/;',
      'removed from design/: package.json, README.md, toolkit (the toolkit comes from the package from now on).',
      '',
      'Done:',
      '  moved     design  (the design, from design/content/)',
      '  removed   design/package.json',
      '  removed   design/README.md',
      '  removed   design/toolkit',
      '  created   design/package.json  (scripts serve, check… and the devDependency dezaign-toolkit)',
      '  changed   .gitignore',
      '  skills    .agents/skills',
      '',
      'Next: cd design && npm run serve, then open http://localhost:4300/',
      'No agent tool found (.claude/, .codex/, CLAUDE.md, AGENTS.md): the review agent is in .agents/agents/. dezaign skills --agents claude,codex puts it where yours reads it.',
      'No AGENTS.md nor CLAUDE.md here: tell your agents the design is in design/ and to read the skills design-toolkit and design-prototyping.',
      'Nothing was committed: look at the change (git status), then commit it.',
      '',
    ]);
    assert.deepEqual(readdirSync(join(dir, 'design')).sort(), ['architecture', 'comments.json', 'design.json', 'documents', 'package.json', 'ui']);
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), 'foo\n\n# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed; the package of design/\ndesign/*/screenshots/*\ndesign/**/.dezaign-*\ndesign/node_modules/\n');
    assert.deepEqual(runCli(['check'], { cwd: dir }), {
      status: 0,
      stdout: `${JSON_TEXTS}warning: no design/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design\n\nDesign check: OK\n`,
      stderr: '',
    });
  }));
});

describe('init in a repository whose package.json is not JSON (DT-113)', () => {
  test('stops before its first write, and never shows the text of the file', () => withTemp((dir) => {
    const text = '{"name":"x","repository": s3cr3t@git.example.test}\n';
    writeFileSync(join(dir, 'package.json'), text);
    const result = runCli(['init', '--empty', '--root', ...ARGS], { cwd: dir });
    assert.deepEqual(result, { status: 1, stdout: '', stderr: 'dezaign: package.json is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.\n' });
    assert.deepEqual([listFiles(dir), readFileSync(join(dir, 'package.json'), 'utf8')], [['package.json'], text]);
  }));
});

describe('init in a repository whose package.json has a "scripts" that is not an object (the 0.1.x behavior, kept)', () => {
  const scriptsOf = (dir: string, raw: string) => {
    writeFileSync(join(dir, 'package.json'), `{"name":"x","scripts":${raw}}\n`);
    return runCli(['init', '--empty', '--root', ...ARGS], { cwd: dir });
  };

  test('a text, a number or true: the command stops on the TypeError of the assignment (said as `dezaign: <message>`), package.json is left as it was (the design folder is already made)', () => withTemp((dir) => {
    for (const [raw, kind, shown] of [['"text"', 'string', "'text'"], ['5', 'number', "'5'"], ['true', 'boolean', "'true'"]] satisfies [string, string, string][]) {
      const result = scriptsOf(dir, raw);
      assert.equal(result.status, 1, raw);
      assert.equal(result.stdout, '', raw);
      assert.equal(result.stderr, `dezaign: Cannot create property 'design' on ${kind} ${shown}\n`, raw);
      assert.equal(readFileSync(join(dir, 'package.json'), 'utf8'), `{"name":"x","scripts":${raw}}\n`, raw);
      rmSync(join(dir, 'design'), { recursive: true, force: true });
    }
  }));

  test('an array: no error, no script added, the array is written back as it was and the toolkit is added to the devDependencies', () => withTemp((dir) => {
    for (const raw of ['[]', '["a"]']) {
      const result = scriptsOf(dir, raw);
      assert.equal(result.status, 0, raw);
      assert.deepEqual(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), { name: 'x', scripts: JSON.parse(raw), devDependencies: { 'dezaign-toolkit': `^${version}` } }, raw);
      rmSync(join(dir, 'design'), { recursive: true, force: true });
    }
  }));

  test('null: it is replaced by an object holding the scripts', () => withTemp((dir) => {
    const result = scriptsOf(dir, 'null');
    assert.equal(result.status, 0);
    const data = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    assert.equal(data.scripts.design, 'dezaign serve');
    assert.equal(data.scripts['design:check'], 'dezaign check');
    assert.equal(Object.keys(data.scripts).length, 11);
  }));
});
