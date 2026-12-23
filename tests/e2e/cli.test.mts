// Characterization of the dezaign command line of 0.1.x (bin/dezaign.mjs and the tools it starts), as real processes on
// copies of the example design and of the fixture designs in tests/fixtures/designs/. Every expected value is a literal
// observed from the code before the clean-architecture refactor.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { DesignConfig, DesignEntry } from '../../dist/toolkit/lib/core/design-config.js';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import { DIST, FIXTURES, ROOT, makeDesignCopy, runCli } from './helpers/design-fixture.mts';

const { version }: { version: string } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const today = () => new Date().toISOString().slice(0, 10);
const TSCONFIG_LINE = 'If this project has a tsconfig.json that covers the design folder, add that folder to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';
const JSON_TEXTS = 'warning: i18n/: texts in JSON, still read; the migrate command converts them to typed texts\n';
const NO_SHOTS = 'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design\n';
const HELP = `Dezaign Toolkit ${version} (npm package dezaign-toolkit; command dezaign once installed)

Set up (npx dezaign-toolkit <command> before the package is installed)
  dezaign init        creates design/ (the design), adds the scripts, installs the skills and the review agent
                        --root | --inside   package.json at the repository's root (JS project) or in design/ (any other)
                        --yes               no question (the default answers)   --empty   no example pages
                        --no-install        does not run npm install            --dir <name>   another folder than design
                        --agents <list>     claude, codex (default: the tools found in the repository)
  dezaign adopt       turns a design/ cloned from the toolkit into this install (keeps the design, removes the copy)
                        --dry-run           only says what would change   --yes   no question
                        --root | --inside, --no-install, --dir <name>, --agents <list>   as for init
  dezaign skills      updates the skills and the review agent after an update of the package
                        --agents <list>     as for init

Work
  dezaign serve       the toolkit in the browser (http://localhost:4300/)
  dezaign check       checks the design            dezaign shoot      screenshots
  dezaign status      where the design stands      dezaign comments   the review comments
  dezaign wireframes  dezaign diagrams  dezaign documents             read them as text
  dezaign deliver     sends or brings back parts of the design (ui, architecture, documents, all)
                        pull <parts>        brings the developers' version back
                        --dry-run           only says what would change   --yes   no question
                        --no-pr             pushes the branch only        --message <text>   the commit's first line
  dezaign migrate     brings a design made with an older version up to date
                        --dry-run           only says what would change

  --content <folder>  works on that design folder (default: design/ found from the current folder)
                      not for init and adopt, which take --dir
`;

// each test works on its own copy of a design
function design(source?: string) {
  // filled by before()
  const state = {} as ReturnType<typeof makeDesignCopy>;
  before(() => { Object.assign(state, makeDesignCopy(source)); });
  after(() => state.cleanup());
  return state;
}

// `npx dezaign` needs it on Linux and macOS; `node dist/bin/dezaign.mjs` runs without it
test('the command starts with its interpreter line', () => {
  assert.equal(readFileSync(join(DIST, 'bin', 'dezaign.mjs'), 'utf8').split('\n')[0], '#!/usr/bin/env node');
});

describe('the command line itself', () => {
  test('help, with no argument or with help, --help or -h, is the same text on stdout', () => {
    for (const args of [[], ['help'], ['--help'], ['-h']]) {
      assert.deepEqual(runCli(args), { status: 0, stdout: HELP, stderr: '' });
    }
  });

  test('the version, with --version, -v or version', () => {
    for (const args of [['--version'], ['-v'], ['version']]) {
      assert.deepEqual(runCli(args), { status: 0, stdout: `${version}\n`, stderr: '' });
    }
  });

  test('an unknown command is an error', () => {
    assert.deepEqual(runCli(['zap']), { status: 1, stdout: '', stderr: 'dezaign: unknown command "zap" (dezaign help)\n' });
  });

  test('--content needs a folder', () => {
    assert.deepEqual(runCli(['--content']), { status: 1, stdout: '', stderr: 'dezaign: --content needs a folder\n' });
  });

  test('--content never takes an option for its folder, and init and adopt refuse it', () => {
    for (const args of [['--content', '--yes', 'init'], ['--content', '-y', 'status']]) {
      assert.deepEqual(runCli(args), { status: 1, stdout: '', stderr: 'dezaign: --content needs a folder\n' });
    }
    for (const command of ['init', 'adopt']) {
      assert.deepEqual(runCli([command, '--content', 'x']), { status: 1, stdout: '', stderr: `dezaign: --content is not an option of ${command}: use --dir <name>\n` });
    }
  });

  test('serve and shoot refuse an unknown option in one line', () => {
    const copy = makeDesignCopy();
    try {
      assert.deepEqual(runCli(['serve', '--foo'], { content: copy.dir }), { status: 1, stdout: '', stderr: 'serve: unknown argument "--foo" (options: --port <number>, -p <number>, or the number alone)\n' });
      assert.deepEqual(runCli(['shoot', '--foo'], { content: copy.dir }), { status: 1, stdout: '', stderr: 'shoot: unknown argument "--foo" (options: --lang <code>, --viewport <name>)\n' });
    } finally {
      copy.cleanup();
    }
  });

  test('--content works on that design folder, wherever the command is run', () => {
    const copy = makeDesignCopy();
    try {
      const result = runCli(['--content', copy.dir, 'check'], { cwd: copy.dir });
      assert.deepEqual(result, { status: 0, stdout: `${JSON_TEXTS}${NO_SHOTS}\nDesign check: OK\n`, stderr: '' });
    } finally {
      copy.cleanup();
    }
  });

  test('the options of a tool are passed through, and its exit code too', () => {
    const copy = makeDesignCopy();
    try {
      const result = runCli(['serve', '--port', 'abc'], { content: copy.dir });
      assert.deepEqual(result, { status: 1, stdout: '', stderr: 'The port must be a whole number from 1 to 65535: npm run serve -- --port 4400\n' });
    } finally {
      copy.cleanup();
    }
  });
});

describe('check', () => {
  test('the example design of 0.1.x (JavaScript, JSON) is OK: exit 0, two warnings (its texts in JSON, no screenshots)', () => {
    const copy = makeDesignCopy();
    try {
      assert.deepEqual(runCli(['check'], { content: copy.dir }), { status: 0, stdout: `${JSON_TEXTS}${NO_SHOTS}\nDesign check: OK\n`, stderr: '' });
    } finally {
      copy.cleanup();
    }
  });

  test('a broken design: every error is listed, exit 1', () => {
    const copy = makeDesignCopy(join(FIXTURES, 'broken'));
    try {
      const result = runCli(['check'], { content: copy.dir });
      assert.deepEqual(result, {
        status: 1,
        stdout: [
          JSON_TEXTS.trimEnd(),
          NO_SHOTS.trimEnd(),
          'warning: design.json: no "target" (how the application\'s front end is built; see references/structure.md)',
          'error: pages/home/page.md: missing',
          'error: pages/home/screens.json: missing',
          'error: pages/home: validated without validatedOn',
          'error: spec/index.html: missing (the design specification page)',
          'error: i18n/fr.json: missing home.title',
          'error: ui/styles/base.css:1: raw color, use a token',
          'error: ui/styles/base.css:1: raw size, use a token',
          'error: ui/pages/home/index.html: inline style, use a class',
          '',
          '8 error(s)',
          '',
        ].join('\n'),
        stderr: '',
      });
    } finally {
      copy.cleanup();
    }
  });

  test('a design in the old layout is told to migrate, exit 1', () => {
    const copy = makeDesignCopy(join(FIXTURES, 'old-layout'));
    try {
      assert.deepEqual(runCli(['check'], { content: copy.dir }), {
        status: 1,
        stdout: 'error: the design is in the old layout (content/pages/…): run npm run migrate (it moves the UI design into content/ui/)\n',
        stderr: '',
      });
    } finally {
      copy.cleanup();
    }
  });
});

describe('a damaged config or comments file is never shown (DT-113)', () => {
  const copy = design();
  const hidden = (file: string) => `Error: ${file} is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.`;
  const stopsUnquoted = (args: string[], file: string) => {
    const { status, stdout, stderr } = runCli(args, { content: copy.dir });
    const shown = `${stdout}${stderr}`;
    assert.deepEqual([args.join(' '), status, shown.match(/s3cr3t|ana:/g)], [args.join(' '), 1, null]);
    assert.ok(shown.split(/\r?\n/).includes(hidden(file)), `${args.join(' ')}: ${shown}`);
  };
  const address = 'https://ana:s3cr3t@git.example.test/app.git';
  const DAMAGES = {
    'cut inside the address': `{\n  "delivery": { "repository": "${address.slice(0, address.indexOf('@') + 1)}`,
    'on one line behind a byte order mark': `\uFEFF{"delivery":{"repository":"${address}"}}`,
  };

  for (const [damage, text] of Object.entries(DAMAGES)) {
    test(`design.json ${damage}`, () => {
      writeFileSync(join(copy.dir, 'design.json'), text);
      for (const args of [['check'], ['comments'], ['status'], ['shoot'], ['deliver', 'ui', '--dry-run'], ['deliver', 'pull', 'ui']]) stopsUnquoted(args, 'design.json');
    });
  }

  test('comments.json cut inside a comment', () => {
    writeFileSync(join(copy.dir, 'design.json'), readFileSync(join(FIXTURES, 'example-js', 'design.json')));
    writeFileSync(join(copy.dir, 'comments.json'), `{"comments":[{"id":"C-001","body":"${address}`);
    stopsUnquoted(['comments'], 'comments.json');
  });
});

describe('check on a design that lacks a file it reads', () => {
  const lacks = (...parts: string[]) => {
    const copy = makeDesignCopy();
    try {
      rmSync(join(copy.dir, ...parts));
      return runCli(['check'], { content: copy.dir });
    } finally {
      copy.cleanup();
    }
  };

  test('without design.json: nothing else is checked', () => {
    assert.deepEqual(lacks('design.json'), { status: 1, stdout: 'error: No such file: design.json\n\n1 error(s)\n', stderr: '' });
  });

  test('without ui/tokens/tokens.css', () => {
    assert.deepEqual(lacks('ui', 'tokens', 'tokens.css'), { status: 1, stdout: `${JSON_TEXTS}${NO_SHOTS}error: No such file: ui/tokens/tokens.css\n\n1 error(s)\n`, stderr: '' });
  });

  test('without ui/DECISIONS.md', () => {
    assert.deepEqual(lacks('ui', 'DECISIONS.md'), { status: 1, stdout: `${JSON_TEXTS}${NO_SHOTS}error: No such file: ui/DECISIONS.md\n\n1 error(s)\n`, stderr: '' });
  });
});

describe('check and status on malformed data (what 0.1.x did, and what changed on purpose)', () => {
  const NOT_SHOWN = 'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design';
  const withConfig = <T,>(change: (config: DesignConfig) => unknown, work: (dir: string) => T) => {
    const copy = makeDesignCopy();
    try {
      const file = join(copy.dir, 'design.json');
      const config: DesignConfig = JSON.parse(readFileSync(file, 'utf8'));
      change(config);
      writeFileSync(file, JSON.stringify(config, null, 2));
      return work(copy.dir);
    } finally {
      copy.cleanup();
    }
  };

  test('a page with no id: 0.1.x stopped on a stack trace (TypeError, exit 1), now an error list (exit 1)', () => {
    // a page with no id
    withConfig((config) => config.pages.push({ status: 'draft' } as DesignEntry), (dir) => {
      assert.deepEqual(runCli(['check'], { content: dir }), { status: 1, stdout: `${JSON_TEXTS}${NOT_SHOWN}\nerror: pages/undefined: declared in design.json, folder missing\n\n1 error(s)\n`, stderr: '' });
    });
  });

  test('a page with a number as its id: the same, the id is written as it is', () => {
    // an id that is not a text
    withConfig((config) => config.pages.push({ id: 5, status: 'draft' } as unknown as DesignEntry), (dir) => {
      assert.deepEqual(runCli(['check'], { content: dir }), { status: 1, stdout: `${JSON_TEXTS}${NOT_SHOWN}\nerror: pages/5: declared in design.json, folder missing\n\n1 error(s)\n`, stderr: '' });
    });
  });

  test('a component with no id: the folder error and the two registration errors, exit 1', () => {
    // a component with no id
    withConfig((config) => config.components.push({ status: 'draft' } as DesignEntry), (dir) => {
      assert.deepEqual(runCli(['check'], { content: dir }), {
        status: 1,
        stdout: `${JSON_TEXTS}${NOT_SHOWN}\nerror: components/undefined: declared in design.json, folder missing\nerror: components/index.js: undefined not imported\nerror: components/components.css: undefined not imported\n\n3 error(s)\n`,
        stderr: '',
      });
    });
  });

  test('an id written ./zz: its document is named as written (0.1.x joined the path and showed pages/zz/page.md)', () => {
    withConfig((config) => config.pages.push({ id: './zz', status: 'draft' }), (dir) => {
      mkdirSync(join(dir, 'ui', 'pages', 'zz'), { recursive: true });
      writeFileSync(join(dir, 'ui', 'pages', 'zz', 'page.md'), '# zz\n');
      assert.deepEqual(runCli(['check'], { content: dir }), {
        status: 1,
        stdout: `${JSON_TEXTS}${NOT_SHOWN}\nwarning: pages/./zz/page.md: sections missing (How the design builds it, Implementing it)\nerror: pages/./zz: declared in design.json, folder missing\nerror: pages/zz: folder not declared in design.json\n\n2 error(s)\n`,
        stderr: '',
      });
    });
  });

  test('status with a comment that has no body stops on a stack trace (exit 1), as 0.1.x did; only the lines printed before it differ', () => {
    const copy = makeDesignCopy();
    try {
      writeFileSync(join(copy.dir, 'comments.json'), JSON.stringify({ comments: [{ id: 'C-001', status: 'open', page: '/pages/home/', state: 'default', lang: 'en', anchor: {}, createdOn: '2000-01-01', history: [] }] }));
      const result = runCli(['status'], { content: copy.dir });
      assert.equal(result.status, 1);
      // 0.1.x had printed its "Review comments still open: 1" title too before the error: the changes are written as they are read, the
      // review lines are made first, then written
      assert.equal(result.stdout, ['', 'Design changes in progress (not finished): 0', '', 'Design changes done, NOT yet in the backlog (create or update their ticket): 0', '', 'Design changes in the backlog: 0', ''].join('\n'));
      assert.match(result.stderr, /\nTypeError: Cannot read properties of undefined \(reading 'slice'\)\r?\n/);
    } finally {
      copy.cleanup();
    }
  });
});

describe('migrate', () => {
  test('moves the old layout into content/ui/ and the screenshots to their part, then has nothing left to move', () => {
    const copy = makeDesignCopy(join(FIXTURES, 'old-layout'));
    try {
      mkdirSync(join(copy.dir, 'screenshots', 'pages', 'home'), { recursive: true });
      writeFileSync(join(copy.dir, 'screenshots', 'pages', 'home', 'a.png'), 'x');
      mkdirSync(join(copy.dir, 'screenshots', 'diagrams'), { recursive: true });
      writeFileSync(join(copy.dir, 'screenshots', 'diagrams', 'd.png'), 'x');
      writeFileSync(join(copy.dir, 'screenshots', '.gitkeep'), '');
      assert.deepEqual(runCli(['migrate'], { content: copy.dir }), {
        status: 0,
        stdout: 'Moved: pages, tokens, i18n, DECISIONS.md, screenshots/pages → ui/screenshots/pages, screenshots/diagrams → architecture/screenshots/diagrams\nConverted to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json\n' + `${TSCONFIG_LINE}\nThen: run the check command, and commit the change.\n`,
        stderr: '',
      });
      // read with no encoding asked, the names are texts
      assert.deepEqual(readdirSync(copy.dir, { recursive: true }).map((path) => (path as string).split(sep).join('/')).filter((path) => !/^(ui|architecture|screenshots)$/.test(path)).sort(), [
        'architecture/screenshots',
        'architecture/screenshots/diagrams',
        'architecture/screenshots/diagrams/d.png',
        'comments.json',
        'design.json',
        'ui/DECISIONS.md',
        'ui/i18n',
        'ui/i18n/en.ts',
        'ui/i18n/keys.ts',
        'ui/pages',
        'ui/pages/home',
        'ui/pages/home/index.html',
        'ui/pages/home/page.md',
        'ui/screenshots',
        'ui/screenshots/pages',
        'ui/screenshots/pages/home',
        'ui/screenshots/pages/home/a.png',
        'ui/tokens',
        'ui/tokens/tokens.css',
      ]);
      assert.deepEqual(runCli(['migrate'], { content: copy.dir }), { status: 0, stdout: 'Nothing to move: the design is already in the current layout.\n', stderr: '' });
    } finally {
      copy.cleanup();
    }
  });

  test('--dry-run and npm\'s option say what would change, an unknown argument is refused; the files stay', () => {
    const copy = makeDesignCopy(join(FIXTURES, 'old-layout'));
    try {
      mkdirSync(join(copy.dir, 'screenshots', 'pages'), { recursive: true });
      writeFileSync(join(copy.dir, 'screenshots', 'pages', 'a.png'), 'x');
      writeFileSync(join(copy.dir, 'screenshots', '.gitkeep'), '');
      // read with no encoding asked, the names are texts
      const files = () => readdirSync(copy.dir, { recursive: true }).map((path) => (path as string).split(sep).join('/')).sort();
      const before = files();
      const would = 'Would move: pages, tokens, i18n, DECISIONS.md, screenshots/pages → ui/screenshots/pages\nWould remove: screenshots (nothing left in it)\nWould convert to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json\n' + `${TSCONFIG_LINE}\n`;
      const dry = { status: 0, stdout: `${would}Dry run: nothing changed.\n`, stderr: '' };
      assert.deepEqual(runCli(['migrate', '--dry-run'], { content: copy.dir }), dry);
      assert.deepEqual(runCli(['migrate', '--dry-run', '--content', copy.dir]), dry);
      assert.deepEqual(runCli(['migrate'], { content: copy.dir, env: { npm_config_dry_run: 'true' } }), {
        status: 0,
        stdout: `${would}Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)\n`,
        stderr: '',
      });
      assert.deepEqual(runCli(['migrate'], { content: copy.dir, env: { NPM_CONFIG_DRY_RUN: 'true' } }), {
        status: 0,
        stdout: `${would}Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)\n`,
        stderr: '',
      });
      assert.deepEqual(runCli(['migrate', '--dryrun'], { content: copy.dir }), { status: 1, stdout: '', stderr: 'migrate: unknown argument "--dryrun" (the only option is --dry-run)\n' });
      assert.deepEqual(files(), before);
    } finally {
      copy.cleanup();
    }
  });

  test('a design.json that is not JSON, or is null, does not stop the moves of migrate, which ends on 1, and stays as it is', () => {
    const damaged: [string, string][] = [['{ bad', 'not valid JSON'], ['null', '"languages" is not a list']];
    assert.equal(damaged.length, 2);
    for (const [text, why] of damaged) {
      const copy = makeDesignCopy(join(FIXTURES, 'old-layout'));
      try {
        writeFileSync(join(copy.dir, 'design.json'), text);
        assert.deepEqual(runCli(['migrate', '--dry-run'], { content: copy.dir }), { status: 1, stdout: `Would move: pages, tokens, i18n, DECISIONS.md\nTexts that would not be converted (none would be):\n  design.json: ${why}\nDry run: nothing changed.\n`, stderr: '' });
        assert.deepEqual(runCli(['migrate'], { content: copy.dir }), {
          status: 1,
          stdout: `Moved: pages, tokens, i18n, DECISIONS.md\nTexts not converted (none was):\n  design.json: ${why}\nThen: npm run check, and commit the move (git sees it as renames).\n`,
          stderr: '',
        });
        assert.deepEqual(readdirSync(join(copy.dir, 'ui')).sort(), ['DECISIONS.md', 'i18n', 'pages', 'tokens']);
        assert.equal(readFileSync(join(copy.dir, 'design.json'), 'utf8'), text);
      } finally {
        copy.cleanup();
      }
    }
  });

  test('the migrated design is checked in the new layout', () => {
    const copy = makeDesignCopy(join(FIXTURES, 'old-layout'));
    try {
      runCli(['migrate'], { content: copy.dir });
      assert.deepEqual(runCli(['check'], { content: copy.dir }), {
        status: 1,
        stdout: [
          'warning: i18n: home.title is not used',
          NO_SHOTS.trimEnd(),
          'warning: design.json: no "target" (how the application\'s front end is built; see references/structure.md)',
          'warning: pages/home/page.md: sections missing (How the design builds it, Implementing it)',
          'error: pages/home/screens.json: missing',
          'error: spec/index.html: missing (the design specification page)',
          'error: spec/screens.json: missing (the design specification page)',
          '',
          '3 error(s)',
          '',
        ].join('\n'),
        stderr: '',
      });
    } finally {
      copy.cleanup();
    }
  });

  // over what a pipe holds at once: the command must end by itself, not by process.exit (CR-35)
  test('a report over 64 KB comes out whole, exit 1', () => {
    const copy = makeDesignCopy();
    try {
      const names = Array.from({ length: 2000 }, (_, at) => `k.${'x'.repeat(40)}.${at}`);
      writeFileSync(join(copy.dir, 'ui', 'i18n', 'en.json'), JSON.stringify(Object.fromEntries(names.map((name) => [name, 'v']))));
      writeFileSync(join(copy.dir, 'ui', 'i18n', 'fr.json'), '{}');
      const report = ['Nothing to move: the design is already in the current layout.', 'Texts that would not be converted (none would be):', ...names.map((name) => `  ui/i18n/fr.json: missing ${name}`), 'Dry run: nothing changed.', ''].join('\n');
      assert.equal(report.length > 65536, true);
      assert.deepEqual(runCli(['migrate', '--dry-run'], { content: copy.dir }), { status: 1, stdout: report, stderr: '' });
    } finally {
      copy.cleanup();
    }
  });

  test('a design already in the current layout has its JSON texts converted, once', () => {
    const copy = makeDesignCopy();
    try {
      assert.deepEqual(runCli(['migrate'], { content: copy.dir }), {
        status: 0,
        stdout: 'Nothing to move: the design is already in the current layout.\nConverted to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json, ui/i18n/fr.json\n' + `${TSCONFIG_LINE}\nThen: run the check command, and commit the change.\n`,
        stderr: '',
      });
      assert.deepEqual(runCli(['migrate'], { content: copy.dir }), { status: 0, stdout: 'Nothing to move: the design is already in the current layout.\n', stderr: '' });
    } finally {
      copy.cleanup();
    }
  });
});

describe('status and comments', () => {
  const copy = design();
  const anchor = { selector: 'h1', marker: '', component: '', i18n: '', text: 'Home', tag: '' };
  const comment = (id: string, status: string, page: string, body: string, on?: string) => ({
    id, status, page, state: 'default', lang: 'en', anchor, body, createdOn: '2000-01-01',
    history: [{ on: '2000-01-01', by: 'Your name', status: 'open', note: '' }, ...(status === 'open' ? [] : [{ on, by: status === 'done' ? 'Your name' : 'agent', status, note: 'fixed' }])],
  });
  const ADVICE = "1 comment(s) done, 1 done more than 30 days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner's OK).";
  const LINES = {
    'C-001': 'C-001 [open] /pages/home/?state=default&lang=en\n  element: h1\n  text: "Home"\n  comment: First',
    'C-002': 'C-002 [resolved] /pages/home/?state=default&lang=en\n  element: h1\n  text: "Home"\n  comment: Second',
    'C-003': 'C-003 [done] /pages/settings/?state=default&lang=en\n  element: h1\n  text: "Home"\n  comment: Third',
  };

  before(() => {
    const comments = [comment('C-001', 'open', '/pages/home/', 'First'), comment('C-002', 'resolved', '/pages/home/', 'Second', '2000-01-02'), comment('C-003', 'done', '/pages/settings/', 'Third', '2000-01-03')];
    writeFileSync(join(copy.dir, 'comments.json'), `${JSON.stringify({ comments }, null, 2)}\n`);
    mkdirSync(join(copy.dir, 'ui', 'changes'), { recursive: true });
    writeFileSync(join(copy.dir, 'ui', 'changes', 'DC-001-first.md'), '---\nid: DC-001\ntitle: First change\ndate: 2026-12-01\nstatus: in-progress\ndesign: draft\nbacklog: not-synced\nticket: none\nsyncedOn: none\n---\n\nBody\n');
    writeFileSync(join(copy.dir, 'ui', 'changes', 'DC-002-second.md'), '---\nid: DC-002\ntitle: Second change\ndate: 2026-12-02\nstatus: done\ndesign: validated\nbacklog: synced\nticket: T-9\nsyncedOn: 2026-12-03\n---\n\nBody\n');
    writeFileSync(join(copy.dir, 'ui', 'DECISIONS.md'), '# Design decisions\n\n## D-001 · First decision\n- Date: 2026-12-01\n- Decision: a\n- Why: b\n- Memory: not synced\n\n## D-002 · Second\n- Decision: a\n- Why: b\n- Memory: synced 2026-12-02\n');
  });

  // a damaged comment fails the command after the lines before it were printed (0.1.x: each line is printed as it is made)
  const open = comment('C-001', 'open', '/pages/home/', 'First');
  const { anchor: lostAnchor, ...noAnchor } = comment('C-002', 'open', '/pages/home/', 'Second');
  const { body: lostBody, ...noBody } = comment('C-002', 'done', '/pages/home/', 'Second', '2000-01-02');
  const DAMAGED = [
    { name: 'a done comment with no history fails the advice after the list', args: ['comments'], comments: [open, { id: 'C-002', status: 'done' }], stdout: `1 open comment(s)\n\n${LINES['C-001']}\n` },
    { name: 'a comment with no anchor fails the list at its line', args: ['comments'], comments: [open, noAnchor], stdout: `2 open comment(s)\n\n${LINES['C-001']}\n` },
    { name: 'a comment with no anchor fails the whole list at its line', args: ['comments', 'all'], comments: [open, noAnchor], stdout: `2 comment(s)\n\n${LINES['C-001']}\n` },
    { name: 'an old done comment with no body fails clean at its line', args: ['comments', 'clean'], comments: [comment('C-001', 'done', '/pages/settings/', 'Third', '2000-01-03'), noBody], stdout: "2 comment(s) done more than 30 days ago (add --yes to delete them, only after the design owner said yes)\n  C-001 · done 2000-01-03 · /pages/settings/ · Third\n" },
  ];
  for (const { name, args, comments, stdout } of DAMAGED) {
    test(name, () => {
      const damaged = makeDesignCopy();
      try {
        writeFileSync(join(damaged.dir, 'comments.json'), JSON.stringify({ comments }));
        const result = runCli(args, { content: damaged.dir });
        assert.deepEqual([result.status, result.stdout], [1, stdout]);
        assert.match(result.stderr, /TypeError/);
      } finally {
        damaged.cleanup();
      }
    });
  }

  test('status says what is left to carry to the backlog and the memory', () => {
    assert.deepEqual(runCli(['status'], { content: copy.dir }), {
      status: 0,
      stdout: [
        '',
        'Design changes in progress (not finished): 1',
        '  - DC-001 · First change (changes/DC-001-first.md, design draft)',
        '',
        'Design changes done, NOT yet in the backlog (create or update their ticket): 0',
        '',
        'Design changes in the backlog: 1',
        '  - DC-002 · Second change (changes/DC-002-second.md, design validated) → T-9, 2026-12-03',
        '',
        'Review comments still open (npm run comments): 1',
        '  - C-001 · /pages/home/?state=default · First',
        '',
        "Review comments resolved, waiting for the owner's check: 1",
        '  - C-002 · /pages/home/?state=default · Second',
        '',
        'Decisions NOT yet in the shared memory (the project design page): 1',
        '  - D-001 · First decision',
        '',
        `Review comments piling up: ${ADVICE}`,
        '',
      ].join('\n'),
      stderr: '',
    });
  });

  test('comments lists the open ones, and the cleaning advice', () => {
    assert.deepEqual(runCli(['comments'], { content: copy.dir }), { status: 0, stdout: `1 open comment(s)\n\n${LINES['C-001']}\n\n${ADVICE}\n`, stderr: '' });
  });

  test('comments all and comments resolved', () => {
    assert.deepEqual(runCli(['comments', 'all'], { content: copy.dir }), { status: 0, stdout: `3 comment(s)\n\n${LINES['C-001']}\n\n${LINES['C-002']}\n\n${LINES['C-003']}\n\n${ADVICE}\n`, stderr: '' });
    assert.deepEqual(runCli(['comments', 'resolved'], { content: copy.dir }), { status: 0, stdout: `1 resolved comment(s)\n\n${LINES['C-002']}\n\n${ADVICE}\n`, stderr: '' });
  });

  test('resolve and reopen change the status and record the note', () => {
    assert.deepEqual(runCli(['comments', 'resolve', 'C-001', 'done it'], { content: copy.dir }), { status: 0, stdout: 'C-001 is now resolved\n', stderr: '' });
    assert.deepEqual(runCli(['comments', 'reopen', 'C-001', 'no'], { content: copy.dir }), { status: 0, stdout: 'C-001 is now open\n', stderr: '' });
    // the file holds the three comments written above
    const history = (JSON.parse(readFileSync(join(copy.dir, 'comments.json'), 'utf8')) as { comments: Comment[] }).comments[0]!.history;
    assert.deepEqual(history.slice(1), [
      { on: today(), by: 'agent', status: 'resolved', note: 'done it' },
      { on: today(), by: 'Your name', status: 'open', note: 'no' },
    ]);
  });

  test('an agent cannot mark a comment done, nor resolve one that is not there', () => {
    const done = runCli(['comments', 'done', 'C-001'], { content: copy.dir });
    assert.equal(done.status, 1);
    assert.match(done.stderr, /\nError: Only the design owner marks a comment done \(in the browser\)\. An agent marks it resolved: npm run comments -- resolve C-001 "note"\r?\n/);
    const usage = runCli(['comments', 'resolve'], { content: copy.dir });
    assert.equal(usage.status, 1);
    assert.match(usage.stderr, /\nError: Usage: npm run comments -- resolve C-001 "note"\r?\n/);
    const missing = runCli(['comments', 'resolve', 'C-099'], { content: copy.dir });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /\nError: No comment C-099\r?\n/);
  });

  test('clean shows the old done comments, and deletes them only with --yes', () => {
    assert.deepEqual(runCli(['comments', 'clean'], { content: copy.dir }), {
      status: 0,
      stdout: '1 comment(s) done more than 30 days ago (add --yes to delete them, only after the design owner said yes)\n  C-003 · done 2000-01-03 · /pages/settings/ · Third\n',
      stderr: '',
    });
    assert.deepEqual(runCli(['comments', 'clean', '--yes'], { content: copy.dir }), { status: 0, stdout: '1 comment(s) done more than 30 days ago deleted: C-003\n', stderr: '' });
    assert.deepEqual((JSON.parse(readFileSync(join(copy.dir, 'comments.json'), 'utf8')) as { comments: Comment[] }).comments.map((item) => item.id), ['C-001', 'C-002']);
    assert.deepEqual(runCli(['comments', 'clean'], { content: copy.dir }), { status: 0, stdout: '0 comment(s) done more than 30 days ago\n', stderr: '' });
  });

  test('check names the journal problems as warnings and still passes', () => {
    assert.deepEqual(runCli(['check'], { content: copy.dir }), {
      status: 0,
      stdout: `${JSON_TEXTS}${NO_SHOTS}warning: changes/DC-002-second.md: sections missing (Why, What changed, Visual impact, Functional impact, Decisions, For the development session, Ticket)\nwarning: DECISIONS.md: 1 decision(s) not in the shared memory yet (npm run status)\n\nDesign check: OK\n`,
      stderr: '',
    });
  });
});

describe('wireframes, diagrams and documents', () => {
  const copy = design();
  // the day `documents` shows is the time of the file, which a checkout sets: the test sets it itself, on the copy (CR-28)
  const dateDocuments = (dir: string) => {
    const time = new Date('2026-03-04T12:00:00.000Z');
    for (const path of [['documents', 'features', 'home.md'], ['architecture', 'docs', 'overview.md']]) utimesSync(join(dir, ...path), time, time);
  };
  before(() => dateDocuments(copy.dir));

  // what each command says of the example design
  const WIREFRAMES = 'home  "Home (example)"  page: home  375 × 812  6 element(s), 4 note(s)  (2026-12-12)\n\nDetails: npm run wireframes -- <id>\n';
  const WIREFRAME_HOME = [
    'Wireframe home: "Home (example)"  for the page home  375 × 812  (2026-12-12)',
    'The owner says about the screen: Example wireframe of the starter kit: the home page on a phone. Replace it with yours.',
    '',
    'Elements, top to bottom (x, y, width × height):',
    '  [1] box "Navigation"  at 0, 0  375 × 96  NOTE: The app-shell component: brand, then Home and Settings.',
    '  heading "Home"  at 16, 120  200 × 40',
    '  [2] button "Add"  at 263, 120  96 × 40  NOTE: Adds an item at the end of the list.',
    '  text "3 items"  at 16, 184  200 × 20',
    '  list "Alpha | Beta | Gamma | Delta"  at 16, 216  343 × 160',
    '  [3] note  at 16, 408  343 × 72 NOTE: When the list is empty, show a card that invites to set up the preferences.',
    '',
    'Files: content/ui/wireframes/home.json (exact), content/ui/wireframes/home.svg (the image, notes numbered under it), content/ui/screenshots/wireframes/home.png (after npm run shoot -- wireframes)',
    '',
  ].join('\n');
  const WIREFRAMES_SVG = '1 image(s) made again in content/ui/wireframes/\n';
  const DIAGRAMS = 'overview  "System overview (example)"  9 element(s), 8 link(s), 3 note(s)  (2026-12-12)\n\nDetails: npm run diagrams -- <id>\n';
  const DIAGRAM_OVERVIEW = [
    'Diagram overview: "System overview (example)"  9 element(s), 8 link(s)  (2026-12-12)',
    'The architect says: Example diagram of the starter kit: how the application is deployed. Replace it with yours.',
    '',
    'Elements, top to bottom:',
    '  n4 "Cloud (one region)" (Zone)',
    '  n6 "Orders DB" (Database)  in Cloud (one region)',
    '  n2 "Web app" (Web app)',
    '  n1 "Customer" (User)',
    '  [1] n5 "API" (Service)  in Cloud (one region)  NOTE: REST, JSON; the only entry point.',
    '  n9 "Payment provider" (Cloud)',
    '  n3 "Mobile app" (Mobile app)',
    '  n7 "Events" (Queue)  in Cloud (one region)',
    '  n8 "Worker" (Server)  in Cloud (one region)',
    '',
    'Links:',
    '  "Customer" (User) → "Web app" (Web app): uses',
    '  "Customer" (User) → "Mobile app" (Mobile app): uses',
    '  "Web app" (Web app) → "API" (Service): HTTPS',
    '  "Mobile app" (Mobile app) → "API" (Service): HTTPS',
    '  "API" (Service) → "Orders DB" (Database): SQL',
    '  "API" (Service) → "Events" (Queue): publishes (dashed)',
    '  "Events" (Queue) → "Worker" (Server): consumes (dashed)',
    '  [2] "API" (Service) → "Payment provider" (Cloud): charges  NOTE: Card data never reaches our servers.',
    '',
    'Files: content/architecture/diagrams/overview.json (exact), content/architecture/diagrams/overview.svg (the image, notes numbered under it), content/architecture/screenshots/diagrams/overview.png (after npm run shoot -- diagrams)',
    '',
  ].join('\n');
  const DIAGRAM_SHAPES = [
    'browser      Web app (browser)  (label inside; toolkit/shapes/browser.svg)',
    'circle       Circle  (label inside; toolkit/shapes/circle.svg)',
    'cloud        Cloud  (label inside; toolkit/shapes/cloud.svg)',
    'database     Database (disk, storage)  (label inside; toolkit/shapes/database.svg)',
    'diamond      Decision  (label inside; toolkit/shapes/diamond.svg)',
    'document     Document (file)  (label below; toolkit/shapes/document.svg)',
    'mobile       Mobile app (phone)  (label below; toolkit/shapes/mobile.svg)',
    'note         Note  (label inside; toolkit/shapes/note.svg)',
    'queue        Queue (messages, events)  (label inside; toolkit/shapes/queue.svg)',
    'rect         Box  (label inside; toolkit/shapes/rect.svg)',
    'rounded      Service (rounded box)  (label inside; toolkit/shapes/rounded.svg)',
    'server       Server  (label below; toolkit/shapes/server.svg)',
    'text         Text (a label alone)  (label inside; toolkit/shapes/text.svg)',
    'user         User (actor)  (label below; toolkit/shapes/user.svg)',
    'zone         Zone (a network, a cluster, a bounded context)  (label top, holds others; toolkit/shapes/zone.svg)',
    '',
    'A new shape: an SVG in content/architecture/shapes/<id>.svg (format: skill design-toolkit, "Diagrams").',
    '',
  ].join('\n');
  const DIAGRAMS_SVG = '1 image(s) made again in content/architecture/diagrams/\n';
  const DOCUMENTS = [
    'content/documents/',
    '  features/home.md                         "Home (example feature)"  shows: wireframe home, page home?state=empty  (2026-03-04)',
    'content/architecture/docs/',
    '  overview.md                              "Architecture overview (example)"  shows: diagram overview  (2026-03-04)',
    '',
  ].join('\n');

  test('wireframes lists them, and one is told in reading order', () => {
    assert.deepEqual(runCli(['wireframes'], { content: copy.dir }), {
      status: 0,
      stdout: WIREFRAMES,
      stderr: '',
    });
    assert.deepEqual(runCli(['wireframes', 'home'], { content: copy.dir }), {
      status: 0,
      stdout: WIREFRAME_HOME,
      stderr: '',
    });
  });

  test('wireframes svg makes the images again from the JSON', () => {
    const before = readFileSync(join(copy.dir, 'ui', 'wireframes', 'home.svg'), 'utf8');
    writeFileSync(join(copy.dir, 'ui', 'wireframes', 'home.svg'), 'stale');
    assert.deepEqual(runCli(['wireframes', 'svg'], { content: copy.dir }), { status: 0, stdout: WIREFRAMES_SVG, stderr: '' });
    assert.equal(readFileSync(join(copy.dir, 'ui', 'wireframes', 'home.svg'), 'utf8'), before);
  });

  test('a wireframe that is not there stops the command with the file error', () => {
    const result = runCli(['wireframes', 'nope'], { content: copy.dir });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\nError: ENOENT: no such file or directory, open '.*nope\.json'\r?\n/);
  });

  test('a diagram that is not there stops the command with the file error', () => {
    const result = runCli(['diagrams', 'nope'], { content: copy.dir });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\nError: ENOENT: no such file or directory, open '.*nope\.json'\r?\n/);
  });

  test('wireframes, diagrams and documents work on a design.json that is not JSON; comments and status still stop', () => {
    const broken = makeDesignCopy();
    try {
      dateDocuments(broken.dir);
      const commands = [
        [['wireframes'], WIREFRAMES], [['wireframes', 'home'], WIREFRAME_HOME], [['wireframes', 'svg'], WIREFRAMES_SVG],
        [['diagrams'], DIAGRAMS], [['diagrams', 'overview'], DIAGRAM_OVERVIEW], [['diagrams', 'shapes'], DIAGRAM_SHAPES], [['diagrams', 'svg'], DIAGRAMS_SVG],
        [['documents'], DOCUMENTS],
      ] satisfies [string[], string][];
      for (const [text, reason] of [['{ bad', /\nError: design\.json is not valid JSON: correct it, or restore it from git\. Its text is not shown: it may hold private data, such as a password or a token\.\r?\n/], ['null', /\nTypeError: /]] satisfies [string, RegExp][]) {
        writeFileSync(join(broken.dir, 'design.json'), text);
        for (const [args, stdout] of commands) {
          assert.deepEqual(runCli(args, { content: broken.dir }), { status: 0, stdout, stderr: '' }, `${args.join(' ')} ${text}`);
        }
        for (const command of ['comments', 'status']) {
          const stopped = runCli([command], { content: broken.dir });
          assert.equal(stopped.status, 1, `${command} ${text}`);
          assert.match(stopped.stderr, reason, `${command} ${text}`);
        }
      }
    } finally {
      broken.cleanup();
    }
  });

  test('diagrams lists them, and one is told in words', () => {
    assert.deepEqual(runCli(['diagrams'], { content: copy.dir }), {
      status: 0,
      stdout: DIAGRAMS,
      stderr: '',
    });
    assert.deepEqual(runCli(['diagrams', 'overview'], { content: copy.dir }), {
      status: 0,
      stdout: DIAGRAM_OVERVIEW,
      stderr: '',
    });
  });

  test('diagrams shapes lists the shapes a diagram can use', () => {
    assert.deepEqual(runCli(['diagrams', 'shapes'], { content: copy.dir }), {
      status: 0,
      stdout: DIAGRAM_SHAPES,
      stderr: '',
    });
  });

  test('diagrams svg makes the images again from the JSON', () => {
    const file = join(copy.dir, 'architecture', 'diagrams', 'overview.svg');
    const committed = readFileSync(file, 'utf8');
    writeFileSync(file, 'stale');
    assert.deepEqual(runCli(['diagrams', 'svg'], { content: copy.dir }), { status: 0, stdout: DIAGRAMS_SVG, stderr: '' });
    assert.equal(readFileSync(file, 'utf8'), committed);
  });

  test('documents lists both roots with what each one shows', () => {
    assert.deepEqual(runCli(['documents'], { content: copy.dir }), {
      status: 0,
      stdout: DOCUMENTS,
      stderr: '',
    });
  });

  test('with no document, documents says where they go', () => {
    const empty = makeDesignCopy(join(FIXTURES, 'broken'));
    try {
      assert.deepEqual(runCli(['documents'], { content: empty.dir }), {
        status: 0,
        stdout: 'No document yet: content/documents/ (features, plans…) and content/architecture/docs/ hold the Markdown documents.\n',
        stderr: '',
      });
      assert.deepEqual(runCli(['wireframes'], { content: empty.dir }), { status: 0, stdout: 'No wireframe yet (the owner draws them at /wireframes/ with npm run serve).\n', stderr: '' });
    } finally {
      empty.cleanup();
    }
  });
});
