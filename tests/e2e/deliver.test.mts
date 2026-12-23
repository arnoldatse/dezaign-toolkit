// Characterization of `dezaign deliver` of 0.1.x (toolkit/tools/deliver.mjs) against a local bare git repository standing
// for the developers' repository: dry run, a real delivery without pull request, the merge, the pull. Skipped when git is
// not installed. The repository, its clone and the design copy are in a throw-away folder.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import type { Delivery, DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import { childEnvironment, hasGit, makeDesignCopy, makeGit, makeTempFolder, runCli, FIXTURES, type CliResult } from './helpers/design-fixture.mts';

const designFiles = (dir: string) => readdirSync(join(dir, 'ui'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  .map((entry) => `design/content/ui/${join(entry.parentPath, entry.name).slice(join(dir, 'ui').length + 1).split('\\').join('/')}`)
  .concat(['design/content/design.json', 'design/content/comments.json']).sort();

// sets variables in this process for the time of `work` (git started the tests: a hook, a rebase), then puts them back
function inherited<T>(variables: Record<string, string>, work: () => T) {
  const before = Object.keys(variables).map((name): [string, string | undefined] => [name, process.env[name]]);
  Object.assign(process.env, variables);
  try {
    return work();
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test('a child process of a test gets none of the GIT_* variables it inherits, in any case, and those the test gives', () => {
  inherited({ GIT_DIR: 'nowhere', git_work_tree: 'nowhere' }, () => {
    const env = childEnvironment({ GIT_AUTHOR_NAME: 'T' });
    assert.deepEqual(Object.keys(env).filter((name) => /^git_/i.test(name)), ['GIT_AUTHOR_NAME']);
    assert.equal(env.GIT_AUTHOR_NAME, 'T');
  });
});

test('the git of the tests works on the repository it is run in, whatever GIT_DIR was inherited', { skip: hasGit ? false : 'git is not installed' }, () => {
  const temp = makeTempFolder();
  try {
    inherited({ GIT_DIR: join(temp.dir, 'not-there') }, () => {
      const git = makeGit();
      git(temp.dir, 'init', '--quiet');
      assert.equal(git(temp.dir, 'rev-parse', '--git-dir'), '.git');
    });
  } finally {
    temp.cleanup();
  }
});

describe('deliver', { skip: hasGit ? false : 'git is not installed' }, () => {
  // filled by before(); branch by the test of the real delivery
  const state = {} as { work: ReturnType<typeof makeTempFolder>; design: ReturnType<typeof makeDesignCopy>; tmp: string; env: Record<string, string>; git: ReturnType<typeof makeGit>; bare: string; seed: string; files: string[]; reading: string; branch: string };
  const deliver = (...args: string[]) => runCli(['deliver', ...args], { content: state.design.dir, env: state.env });

  before(() => {
    state.work = makeTempFolder();
    state.design = makeDesignCopy();
    // the temporary folder of the child processes is inside the work folder: what `deliver` leaves behind goes with it
    state.tmp = join(state.work.dir, 'tmp');
    mkdirSync(state.tmp);
    state.env = {
      TMP: state.tmp, TEMP: state.tmp, TMPDIR: state.tmp,
      GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
      GIT_CONFIG_GLOBAL: join(state.work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    };
    state.git = makeGit(state.env);
    state.bare = join(state.work.dir, 'remote.git');
    mkdirSync(state.bare);
    state.git(state.bare, 'init', '--bare', '--quiet', '-b', 'main');
    state.seed = join(state.work.dir, 'seed');
    mkdirSync(state.seed);
    state.git(state.seed, 'init', '--quiet', '-b', 'main');
    writeFileSync(join(state.seed, 'README.md'), 'the developers\' repository\n');
    state.git(state.seed, 'add', '-A');
    state.git(state.seed, 'commit', '--quiet', '-m', 'initial commit');
    state.git(state.seed, 'remote', 'add', 'origin', state.bare);
    state.git(state.seed, 'push', '--quiet', 'origin', 'main');
    const config: DesignConfig = JSON.parse(readFileSync(join(state.design.dir, 'design.json'), 'utf8'));
    config.delivery = { repository: state.bare, base: 'main', folder: 'design' };
    writeFileSync(join(state.design.dir, 'design.json'), `${JSON.stringify(config, null, 2)}\n`);
    state.files = designFiles(state.design.dir);
    state.reading = `Reading ${state.bare} (main) for ui…\n`;
  });
  after(() => {
    state.design.cleanup();
    state.work.cleanup();
  });

  test('says what to deliver when nothing is named, and refuses an unknown part or the toolkit with others', () => {
    assert.deepEqual(deliver(), { status: 1, stdout: '', stderr: 'deliver: say what to deliver: ui, architecture, documents, toolkit, all (several: ui documents)\n' });
    assert.deepEqual(deliver('zap'), { status: 1, stdout: '', stderr: 'deliver: unknown part: zap (ui, architecture, documents, toolkit, all)\n' });
    assert.deepEqual(deliver('toolkit', 'ui'), { status: 1, stdout: '', stderr: 'deliver: the toolkit goes alone, in its own pull request: npm run deliver -- toolkit\n' });
  });

  test('a design with no delivery settings is told how to set them', () => {
    const copy = makeDesignCopy();
    try {
      assert.deepEqual(runCli(['deliver', 'ui'], { content: copy.dir }), {
        status: 1,
        stdout: '',
        stderr: 'deliver: no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")\n',
      });
    } finally {
      copy.cleanup();
    }
  });

  test('a design that does not pass the check is not delivered', () => {
    const copy = makeDesignCopy(join(FIXTURES, 'broken'));
    try {
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: state.bare };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      const result = runCli(['deliver', 'ui'], { content: copy.dir, env: state.env });
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.deepEqual(result.stderr.split('\n').slice(0, 2), ['deliver: npm run check fails: fix the design first.', 'error: pages/home/page.md: missing']);
    } finally {
      copy.cleanup();
    }
  });

  test('--dry-run lists every file that would be added and sends nothing', () => {
    const result = deliver('ui', '--dry-run');
    const lines = result.stdout.split('\n');
    assert.deepEqual({ status: result.status, stderr: result.stderr, head: lines.slice(0, 2), tail: lines.slice(-2) }, {
      status: 0,
      stderr: '',
      head: [state.reading.trimEnd(), `ui: ${state.files.length} added, 0 changed, 0 removed`],
      tail: ['Dry run: nothing was sent.', ''],
    });
    assert.deepEqual(lines.slice(2, -2).sort(), state.files.map((file) => `  ui + ${file}`).sort());
    assert.equal(state.git(state.bare, 'branch', '--list', 'design/*'), '');
  });

  test('a misspelled --dry-run is refused: nothing is sent', () => {
    assert.deepEqual(deliver('ui', '--dryrun', '--yes'), { status: 1, stdout: '', stderr: 'deliver: unknown argument "--dryrun" (options: --dry-run, --yes, --no-pr, --message <text>)\n' });
    assert.equal(state.git(state.bare, 'branch', '--list', 'design/*'), '');
  });

  // the CI is on Linux, where the upper-case variable reaches the command as written
  test('npm\'s own --dry-run makes a delivery a dry run, in any letter case of its variable', () => {
    for (const name of ['npm_config_dry_run', 'NPM_CONFIG_DRY_RUN']) {
      const result = runCli(['deliver', 'ui', '--no-pr', '--yes'], { content: state.design.dir, env: { ...state.env, [name]: 'true' } });
      assert.deepEqual([result.status, result.stderr, result.stdout.split('\n').slice(-2)], [0, '', ["Dry run (npm's dry-run option is on): nothing was sent. To deliver: run it again with npm's --no-dry-run option (before the command name with npx)", '']], name);
      assert.equal(state.git(state.bare, 'branch', '--list', 'design/*'), '', name);
    }
  });

  test('a real delivery without pull request sends a branch with one commit', () => {
    const result = deliver('ui', '--no-pr', '--yes', '--message', 'design: test');
    // the command has just sent a branch
    const branch = /^design\/ui-\d{12}$/m.exec(state.git(state.bare, 'branch', '--list', 'design/*').replace(/^[ *]+/gm, ''))![0];
    state.branch = branch;
    assert.deepEqual(result, {
      status: 0,
      stdout: `${state.reading}ui: ${state.files.length} added, 0 changed, 0 removed\nSending the branch ${branch}…\nBranch ${branch} sent to ${state.bare} (no pull request, as asked).\n`,
      stderr: '',
    });
    assert.equal(state.git(state.bare, 'log', '--format=%s', '-1', branch), 'design: test');
    assert.deepEqual(state.git(state.bare, 'ls-tree', '-r', '--name-only', branch).split('\n').sort(), ['README.md', ...state.files].sort());
    assert.equal(state.git(state.bare, 'ls-tree', '-r', '--name-only', 'main'), 'README.md');
  });

  test('the delivery is recorded in content/.delivery/ui.json', () => {
    const record: { repository: string; base: string; branch: string; before: Record<string, string>; delivered: Record<string, string> } = JSON.parse(readFileSync(join(state.design.dir, '.delivery', 'ui.json'), 'utf8'));
    assert.deepEqual({ repository: record.repository, base: record.base, branch: record.branch, before: record.before, delivered: Object.keys(record.delivered).sort() }, {
      repository: state.bare,
      base: 'main',
      branch: state.branch,
      before: {},
      delivered: state.files,
    });
  });

  test('the same content is not delivered twice while its branch waits for its merge', () => {
    assert.deepEqual(deliver('ui', '--no-pr', '--yes'), { status: 0, stdout: `${state.reading}ui: already delivered (branch ${state.branch}), waiting for its merge.\n`, stderr: '' });
  });

  test('once merged, there is nothing left to deliver', () => {
    state.git(state.seed, 'fetch', '--quiet', 'origin', state.branch);
    state.git(state.seed, 'merge', '--quiet', '--ff-only', 'FETCH_HEAD');
    state.git(state.seed, 'push', '--quiet', 'origin', 'main');
    assert.deepEqual(deliver('ui', '--dry-run'), { status: 0, stdout: `${state.reading}ui: 0 added, 0 changed, 0 removed\nNothing to deliver: the developers already have this version.\n`, stderr: '' });
  });

  test('a change made here after the merge is a changed file', () => {
    appendFileSync(join(state.design.dir, 'ui', 'DECISIONS.md'), '\nlocal edit\n');
    assert.deepEqual(deliver('ui', '--dry-run'), {
      status: 0,
      stdout: `${state.reading}ui: 0 added, 1 changed, 0 removed\n  ui ~ design/content/ui/DECISIONS.md\nDry run: nothing was sent.\n`,
      stderr: '',
    });
  });

  test('when the developers changed their copy, nothing is sent until it is pulled here', () => {
    appendFileSync(join(state.seed, 'design', 'content', 'ui', 'DECISIONS.md'), '\nremote edit\n');
    state.git(state.seed, 'add', '-A');
    state.git(state.seed, 'commit', '--quiet', '-m', 'the developers edit a decision');
    state.git(state.seed, 'push', '--quiet', 'origin', 'main');
    assert.deepEqual(deliver('ui', '--no-pr', '--yes'), {
      status: 1,
      stdout: state.reading,
      stderr: "deliver: ui: the developers' copy changed since the last delivery or pull (1 file(s)):\n  design/content/ui/DECISIONS.md\nBring it here first: npm run deliver -- pull ui\n",
    });
    // the temporary clone is removed after a refusal too (0.1.x left it, with the repository address it holds)
    assert.deepEqual(readdirSync(state.tmp), []);
  });

  test('pull --dry-run lists the files that differ, pull --yes brings them, and a second pull finds the same', () => {
    const differ = `ui: 1 file(s) differ from the developers' version:\n  design/content/ui/DECISIONS.md\n`;
    assert.deepEqual(deliver('pull', 'ui', '--dry-run'), { status: 0, stdout: `${state.reading}${differ}Dry run: nothing changed here.\n`, stderr: '' });
    assert.equal(readFileSync(join(state.design.dir, 'ui', 'DECISIONS.md'), 'utf8').slice(-11), 'local edit\n');
    assert.deepEqual(deliver('pull', 'ui', '--yes'), { status: 0, stdout: `${state.reading}${differ}ui: pulled. Look at the change (git diff), run npm run check, and commit it here.\n`, stderr: '' });
    assert.equal(readFileSync(join(state.design.dir, 'ui', 'DECISIONS.md'), 'utf8').slice(-13), '\nremote edit\n');
    assert.deepEqual(deliver('pull', 'ui', '--yes'), { status: 0, stdout: `${state.reading}ui: already the same as the developers' version.\n`, stderr: '' });
  });

  test('another part goes to the same repository as its own group', () => {
    assert.deepEqual(deliver('documents', '--dry-run'), {
      status: 0,
      stdout: `Reading ${state.bare} (main) for documents…\ndocuments: 1 added, 0 changed, 0 removed\n  documents + design/content/documents/features/home.md\nDry run: nothing was sent.\n`,
      stderr: '',
    });
  });

  test('a pull that deletes files says which before it deletes them: dry run, without a terminal, then --yes', () => {
    const file = join(state.design.dir, 'documents', 'features', 'home.md');
    const said = `Reading ${state.bare} (main) for documents…\ndocuments: 1 file(s) differ from the developers' version, 1 of them to be deleted here:\n  design/content/documents/features/home.md (to be deleted)\ndocuments: the developers' repository has no file in design/content/documents: the pull empties this part here. If that is not expected, check "delivery" in design.json.\n`;
    assert.deepEqual(deliver('pull', 'documents', '--dry-run'), { status: 0, stdout: `${said}Dry run: nothing changed here.\n`, stderr: '' });
    assert.equal(existsSync(file), true);
    assert.deepEqual(deliver('pull', 'documents'), {
      status: 1,
      stdout: said,
      stderr: "deliver: Replace them here with the developers' version, and delete 1 file(s) here?\nRun again with --yes to go on (an agent asks the owner first).\n",
    });
    assert.equal(existsSync(file), true);
    assert.deepEqual(deliver('pull', 'documents', '--yes'), { status: 0, stdout: `${said}documents: pulled. Look at the change (git diff), run npm run check, and commit it here.\n`, stderr: '' });
    assert.equal(existsSync(file), false);
  });

  // one file on Windows and macOS, two names on Linux: the new name is there afterwards on each
  test('a pull keeps a file the developers renamed by its letter case only', () => {
    const documents = join(state.design.dir, 'documents');
    mkdirSync(join(state.seed, 'design', 'content', 'documents'), { recursive: true });
    writeFileSync(join(state.seed, 'design', 'content', 'documents', 'Page.md'), '# Page\n');
    state.git(state.seed, 'add', '-A');
    state.git(state.seed, 'commit', '--quiet', '-m', 'the developers add a page');
    state.git(state.seed, 'push', '--quiet', 'origin', 'main');
    writeFileSync(join(documents, 'page.md'), '# Page\n');
    assert.deepEqual(deliver('pull', 'documents', '--yes'), {
      status: 0,
      stdout: `Reading ${state.bare} (main) for documents…\ndocuments: 2 file(s) differ from the developers' version, 1 of them to be deleted here:\n  design/content/documents/Page.md\n  design/content/documents/page.md (to be deleted)\ndocuments: pulled. Look at the change (git diff), run npm run check, and commit it here.\n`,
      stderr: '',
    });
    assert.deepEqual(readdirSync(documents, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name), ['Page.md']);
    assert.equal(readFileSync(join(documents, 'Page.md'), 'utf8'), '# Page\n');
  });

  test('a pull follows a folder that became a file and a folder renamed by its letter case, and then finds the same', () => {
    const documents = join(state.design.dir, 'documents');
    const theirs = join(state.seed, 'design', 'content', 'documents');
    mkdirSync(join(theirs, 'Feat'));
    writeFileSync(join(theirs, 'Feat', 'x.md'), 'x\n');
    writeFileSync(join(theirs, 'notes'), 'a file\n');
    state.git(state.seed, 'add', '-A');
    state.git(state.seed, 'commit', '--quiet', '-m', 'the developers add notes and a folder');
    state.git(state.seed, 'push', '--quiet', 'origin', 'main');
    mkdirSync(join(documents, 'feat'));
    writeFileSync(join(documents, 'feat', 'x.md'), 'x\n');
    mkdirSync(join(documents, 'notes'));
    writeFileSync(join(documents, 'notes', 'a.md'), 'a\n');
    writeFileSync(join(documents, 'Page.md'), '# Page, ours\n');
    const result = deliver('pull', 'documents', '--yes');
    assert.deepEqual([result.status, result.stderr, result.stdout.split('\n').slice(-2)], [0, '', ['documents: pulled. Look at the change (git diff), run npm run check, and commit it here.', '']]);
    // read with no encoding asked, the names are texts
    assert.deepEqual(readdirSync(documents, { recursive: true }).map((path) => (path as string).split('\\').join('/')).sort(), ['Feat', 'Feat/x.md', 'Page.md', 'notes']);
    assert.equal(readFileSync(join(documents, 'notes'), 'utf8'), 'a file\n');
    assert.deepEqual(deliver('pull', 'documents', '--yes'), { status: 0, stdout: `Reading ${state.bare} (main) for documents…\ndocuments: already the same as the developers' version.\n`, stderr: '' });
  });
});

describe('deliver to an address that holds a user name and a token', { skip: hasGit ? false : 'git is not installed' }, () => {
  test('neither what is said nor what is kept holds them, and an old record is cleaned', () => {
    const work = makeTempFolder();
    const copy = makeDesignCopy();
    try {
      const env = {
        GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
        GIT_CONFIG_GLOBAL: join(work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      };
      const git = makeGit(env);
      const bare = join(work.dir, 'remote.git');
      const seed = join(work.dir, 'seed');
      mkdirSync(bare);
      mkdirSync(seed);
      git(bare, 'init', '--bare', '--quiet', '-b', 'main');
      git(seed, 'init', '--quiet', '-b', 'main');
      writeFileSync(join(seed, 'README.md'), 'devs\n');
      git(seed, 'add', '-A');
      git(seed, 'commit', '--quiet', '-m', 'first');
      git(seed, 'push', '--quiet', bare, 'main');
      // git reads the address with the credentials as the folder of the bare repository: no network
      const address = 'https://ana:s3cr3t@git.example.test/';
      git(work.dir, 'config', '--file', env.GIT_CONFIG_GLOBAL, `url.${work.dir.split('\\').join('/')}/.insteadOf`, address);
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: `${address}remote.git`, base: 'main', folder: 'design' };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      const clean = 'https://git.example.test/remote.git';
      // the ui part sends design.json, which holds them: refused, and the check warns (DT-112)
      for (const flags of [['--yes', '--no-pr'], ['--dry-run']]) {
        const refused = runCli(['deliver', 'ui', ...flags], { content: copy.dir, env });
        assert.deepEqual(refused, { status: 1, stdout: '', stderr: 'deliver: ui: this part sends design.json, where "delivery.repository" holds a password, a token or a user name that may be one: nothing was sent. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials, then deliver again. The other parts can be delivered without ui. If design.json was ever committed or delivered with it, revoke it: git\'s history still holds it.\n' }, flags.join(' '));
      }
      assert.equal(git(bare, 'branch', '--list', 'design/*'), '');
      const checked = runCli(['check'], { content: copy.dir, env });
      assert.deepEqual([checked.status, checked.stdout.split('\n').filter((line) => line.startsWith('warning: design.json: "delivery')), `${checked.stdout}${checked.stderr}`.match(/s3cr3t|\bana\b/g)], [0, ['warning: design.json: "delivery.repository" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If this file was ever committed or delivered with it, revoke it: git\'s history still holds it.'], null]);
      const result = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: copy.dir, env });
      const branch = git(bare, 'branch', '--list', 'design/*').replace(/^[ *]+/, '');
      assert.deepEqual([result.status, result.stderr, result.stdout.split('\n').slice(-3)], [0, '', [`Sending the branch ${branch}…`, `Branch ${branch} sent to ${clean} (no pull request, as asked).`, '']]);
      assert.equal(result.stdout.match(/s3cr3t|\bana\b/g), null);
      const file = join(copy.dir, '.delivery', 'documents.json');
      const kept = readFileSync(file, 'utf8');
      assert.deepEqual([(JSON.parse(kept) as { repository: string }).repository, kept.match(/s3cr3t|\bana\b/g)], [clean, null]);
      // the record as 0.1.x wrote it
      writeFileSync(file, kept.replace(clean, `${address}remote.git`));
      const again = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: copy.dir, env });
      assert.deepEqual([again.status, again.stderr, again.stdout], [0, '', `documents: the user name, password or token of the repository address was removed from .delivery/documents.json. If a password or token was there and the file was ever committed, revoke it: git's history still holds it.\nReading ${clean} (main) for documents…\ndocuments: already delivered (branch ${branch}), waiting for its merge.\n`]);
      assert.equal(readFileSync(file, 'utf8'), kept);
      // a record cut short inside the address: Node would quote the line with the password
      const cut = `{\n  "repository": "${address}remote.git`;
      writeFileSync(file, cut);
      for (const flags of [['--dry-run'], ['--no-pr', '--yes']]) {
        const damaged = runCli(['deliver', 'documents', ...flags], { content: copy.dir, env });
        assert.deepEqual([damaged.status, `${damaged.stdout}${damaged.stderr}`.match(/s3cr3t|\bana\b/g)], [1, null], flags.join(' '));
        assert.equal(damaged.stderr, 'deliver: .delivery/documents.json is not valid JSON: restore it from git, or remove it. It may hold a user name, password or token of the repository address.\n');
      }
      assert.equal(readFileSync(file, 'utf8'), cut);
    } finally {
      copy.cleanup();
      work.cleanup();
    }
  });
});

describe('deliver with npm\'s own --no-pr', { skip: hasGit ? false : 'git is not installed' }, () => {
  test('the branch is sent and no pull request is asked for', () => {
    const work = makeTempFolder();
    const copy = makeDesignCopy();
    try {
      const env = {
        GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
        GIT_CONFIG_GLOBAL: join(work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      };
      const git = makeGit(env);
      const bare = join(work.dir, 'remote.git');
      const seed = join(work.dir, 'seed');
      mkdirSync(bare);
      mkdirSync(seed);
      git(bare, 'init', '--bare', '--quiet', '-b', 'main');
      git(seed, 'init', '--quiet', '-b', 'main');
      writeFileSync(join(seed, 'README.md'), 'devs\n');
      git(seed, 'add', '-A');
      git(seed, 'commit', '--quiet', '-m', 'first');
      git(seed, 'push', '--quiet', bare, 'main');
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: bare, base: 'main', folder: 'design' };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      const result = runCli(['deliver', 'ui', '--yes'], { content: copy.dir, env: { ...env, npm_config_pr: '' } });
      const branch = git(bare, 'branch', '--list', 'design/*').replace(/^[ *]+/, '');
      assert.deepEqual([result.status, result.stderr, result.stdout.split('\n').slice(-2)], [0, '', [`Branch ${branch} sent to ${bare} (no pull request, as asked).`, '']]);
    } finally {
      copy.cleanup();
      work.cleanup();
    }
  });
});

describe('deliver to the root of the developers\' repository', { skip: hasGit ? false : 'git is not installed' }, () => {
  // filled by before()
  const state = {} as { work: ReturnType<typeof makeTempFolder>; env: Record<string, string>; git: ReturnType<typeof makeGit>; bare: string };
  before(() => {
    state.work = makeTempFolder();
    state.env = {
      GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
      GIT_CONFIG_GLOBAL: join(state.work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    };
    state.git = makeGit(state.env);
    state.bare = join(state.work.dir, 'remote.git');
    mkdirSync(state.bare);
    state.git(state.bare, 'init', '--bare', '--quiet', '-b', 'main');
    const seed = join(state.work.dir, 'seed');
    mkdirSync(seed);
    state.git(seed, 'init', '--quiet', '-b', 'main');
    writeFileSync(join(seed, 'README.md'), 'devs\n');
    state.git(seed, 'add', '-A');
    state.git(seed, 'commit', '--quiet', '-m', 'first');
    state.git(seed, 'push', '--quiet', state.bare, 'main');
  });
  after(() => state.work.cleanup());

  const withDelivery = <T,>(delivery: Delivery, work: (dir: string) => T) => {
    const copy = makeDesignCopy();
    try {
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: state.bare, base: 'main', ...delivery };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      return work(copy.dir);
    } finally {
      copy.cleanup();
    }
  };

  test('with "folder": "." the design is sent to content/ at the root', () => withDelivery({ folder: '.' }, (dir) => {
    const result = runCli(['deliver', 'ui', '--no-pr', '--yes'], { content: dir, env: state.env });
    assert.equal(result.status, 0, result.stderr);
    const branch = state.git(state.bare, 'branch', '--list', 'design/*').replace(/^[ *]+/, '');
    const sent = state.git(state.bare, 'ls-tree', '-r', '--name-only', branch).split('\n');
    assert.equal(sent.includes('content/design.json'), true);
    assert.equal(sent.includes('content/ui/pages/home/index.html'), true);
  }));

  test('a part whose path is the root is refused, deliver and pull and dry run, and nothing is sent', () => withDelivery({ paths: { documents: '.' } }, (dir) => {
    for (const args of [['documents'], ['documents', '--dry-run'], ['pull', 'documents', '--yes']]) {
      assert.deepEqual(runCli(['deliver', ...args], { content: dir, env: state.env }), {
        status: 1,
        stdout: '',
        stderr: 'deliver: documents: its path in design.json "delivery" is the root of the developers\' repository: give it a folder of its own, for example "paths": { "documents": "design-documents" }\n',
      }, args.join(' '));
    }
  }));
});

describe('deliver and links that lead outside (DT-39)', { skip: hasGit ? false : 'git is not installed' }, () => {
  // filled by before()
  const state = {} as { work: ReturnType<typeof makeTempFolder>; outside: string; env: Record<string, string>; git: ReturnType<typeof makeGit> };
  before(() => {
    state.work = makeTempFolder();
    state.outside = join(state.work.dir, 'outside');
    mkdirSync(state.outside);
    writeFileSync(join(state.outside, 'secret.md'), 'secret\n');
    state.env = {
      GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
      GIT_CONFIG_GLOBAL: join(state.work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    };
    state.git = makeGit(state.env);
  });
  after(() => state.work.cleanup());

  // a bare repository of the developers, filled by `fill` in a working copy
  const developers = (name: string, fill: (seed: string) => unknown) => {
    const bare = join(state.work.dir, `${name}.git`);
    const seed = join(state.work.dir, `${name}-seed`);
    mkdirSync(bare);
    mkdirSync(seed);
    state.git(bare, 'init', '--bare', '--quiet', '-b', 'main');
    state.git(seed, 'init', '--quiet', '-b', 'main');
    writeFileSync(join(seed, 'README.md'), 'devs\n');
    state.git(seed, 'add', '-A');
    fill(seed);
    state.git(seed, 'commit', '--quiet', '-m', 'first');
    state.git(seed, 'push', '--quiet', bare, 'main');
    return bare;
  };
  const delivering = <T,>(repository: string, work: (dir: string) => T) => {
    const copy = makeDesignCopy();
    try {
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository, base: 'main', folder: 'design' };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      return work(copy.dir);
    } finally {
      copy.cleanup();
    }
  };

  // nothing of the repository is changed, and the file behind the link is in no line
  const nothingSent = (bare: string, result: CliResult) => {
    assert.equal(state.git(bare, 'branch', '--list', 'design/*'), '');
    assert.equal(`${result.stdout}${result.stderr}`.includes('secret'), false);
  };

  test('a part of the design that is a link leading outside is nothing to deliver: its files are not listed', () => {
    const bare = developers('plain', () => {});
    delivering(bare, (dir) => {
      rmSync(join(dir, 'documents'), { recursive: true });
      symlinkSync(state.outside, join(dir, 'documents'), 'junction');
      const result = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: dir, env: state.env });
      assert.deepEqual(result, { status: 1, stdout: '', stderr: 'deliver: there is no content/documents/ here: nothing to deliver\n' });
      nothingSent(bare, result);
    });
  });

  test('a file of the design that is a link leading outside stops the delivery', (context) => {
    const bare = developers('file-link', () => {});
    delivering(bare, (dir) => {
      try {
        symlinkSync(join(state.outside, 'secret.md'), join(dir, 'documents', 'linked.md'), 'file');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EPERM') return context.skip('the system refuses to make a link to a file');
        throw error;
      }
      const result = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: dir, env: state.env });
      // a missing file ends a command with the stack of the error, as in 0.1.x
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^Error: No such file: documents\/linked\.md\r?$/m);
      assert.equal(state.git(bare, 'branch', '--list', 'design/*'), '');
      assert.equal(`${result.stdout}${result.stderr}`.includes('secret.md'), false);
    });
  });

  test('a link of another name to a private folder stops the delivery: nothing is sent', () => {
    const bare = developers('private-folder-link', () => {});
    delivering(bare, (dir) => {
      // a junction to a private folder on Windows, a link to it elsewhere
      mkdirSync(join(dir, '.dezaign-dir'));
      writeFileSync(join(dir, '.dezaign-dir', 'note.md'), 'secret\n');
      symlinkSync(join(dir, '.dezaign-dir'), join(dir, 'documents', 'pub'), 'junction');
      const result = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: dir, env: state.env });
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, /^Error: No such file: documents\/pub\r?$/m);
      nothingSent(bare, result);
    });
  });

  test('a link of another name to a private file stops the delivery: nothing is sent', (context) => {
    const bare = developers('private-link', () => {});
    delivering(bare, (dir) => {
      writeFileSync(join(dir, '.dezaign-credentials'), 'secret\n');
      try {
        symlinkSync(join(dir, '.dezaign-credentials'), join(dir, 'documents', 'pub.md'), 'file');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EPERM') return context.skip('the system refuses to make a link to a file: that case is not run');
        throw error;
      }
      const linked = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: dir, env: state.env });
      assert.equal(linked.status, 1, linked.stdout);
      assert.match(linked.stderr, /^Error: No such file: documents\/pub\.md\r?$/m);
      nothingSent(bare, linked);
    });
  });

  test('a link committed by the developers to the .git of their clone is not brought back by a pull', { skip: process.platform === 'win32' && 'git makes no links here (core.symlinks)' }, () => {
    const bare = developers('linked', (seed) => {
      const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: seed, input: '../../../.git/config', encoding: 'utf8', env: childEnvironment(state.env) }).stdout.trim();
      state.git(seed, 'update-index', '--add', '--cacheinfo', `120000,${blob},design/content/ui/evil.md`);
    });
    delivering(bare, (dir) => {
      const result = runCli(['deliver', 'pull', 'ui', '--yes'], { content: dir, env: state.env });
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, /^Error: .*design\/content\/ui\/evil\.md/m);
      assert.equal(existsSync(join(dir, 'ui', 'evil.md')), false);
    });
  });
});

// where letter case does not count (Windows, macOS), git's index keeps the old name unless the removal is staged first (DT-109)
describe('deliver a rename by letter case only', { skip: hasGit ? false : 'git is not installed' }, () => {
  test('a renamed file and a renamed folder are sent under their new names', () => {
    const work = makeTempFolder();
    const copy = makeDesignCopy();
    try {
      const env = {
        GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
        GIT_CONFIG_GLOBAL: join(work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      };
      const git = makeGit(env);
      const bare = join(work.dir, 'remote.git');
      const seed = join(work.dir, 'seed');
      mkdirSync(bare);
      mkdirSync(seed);
      git(bare, 'init', '--bare', '--quiet', '-b', 'main');
      git(seed, 'init', '--quiet', '-b', 'main');
      writeFileSync(join(seed, 'README.md'), 'devs\n');
      git(seed, 'add', '-A');
      git(seed, 'commit', '--quiet', '-m', 'first');
      git(seed, 'push', '--quiet', bare, 'main');
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: bare, base: 'main', folder: 'design' };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      const documents = join(copy.dir, 'documents');
      mkdirSync(join(documents, 'feat'));
      writeFileSync(join(documents, 'feat', 'x.md'), 'x\n');
      writeFileSync(join(documents, 'page.md'), '# Page\n');
      // sends the documents, merges the branch into main and removes it: gives the files of main
      const delivered = () => {
        const result = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: copy.dir, env });
        assert.deepEqual([result.status, result.stderr], [0, '']);
        const branch = git(bare, 'branch', '--list', 'design/*').replace(/^[ *]+/, '');
        git(bare, 'update-ref', 'refs/heads/main', branch);
        git(bare, 'branch', '--quiet', '-D', branch);
        return git(bare, 'ls-tree', '-r', '--name-only', 'main').split('\n').sort();
      };
      const sent = 'design/content/documents';
      assert.deepEqual(delivered(), ['README.md', `${sent}/feat/x.md`, `${sent}/features/home.md`, `${sent}/page.md`]);
      // in two steps: one name for the system where letter case does not count
      renameSync(join(documents, 'page.md'), join(documents, 'renamed'));
      renameSync(join(documents, 'renamed'), join(documents, 'Page.md'));
      assert.deepEqual(delivered(), ['README.md', `${sent}/Page.md`, `${sent}/feat/x.md`, `${sent}/features/home.md`]);
      renameSync(join(documents, 'feat'), join(documents, 'renamed'));
      renameSync(join(documents, 'renamed'), join(documents, 'Feat'));
      assert.deepEqual(delivered(), ['README.md', `${sent}/Feat/x.md`, `${sent}/Page.md`, `${sent}/features/home.md`]);
      assert.deepEqual(runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: copy.dir, env }), {
        status: 0,
        stdout: `Reading ${bare} (main) for documents…\ndocuments: 0 added, 0 changed, 0 removed\nNothing to deliver: the developers already have this version.\n`,
        stderr: '',
      });
      assert.equal(git(bare, 'branch', '--list', 'design/*'), '');
    } finally {
      copy.cleanup();
      work.cleanup();
    }
  });
});

// whether this system lets the tests make a symbolic link (Windows asks for a right)
const canLink = (() => {
  const temp = makeTempFolder();
  try {
    symlinkSync('there', join(temp.dir, 'link'), 'dir');
    return true;
  } catch {
    return false;
  } finally {
    temp.cleanup();
  }
})();

// `git add` refuses a path named through a link, which `add --all` takes
describe('deliver to a part folder that is a link in their repository', { skip: !hasGit ? 'git is not installed' : !canLink && 'no symbolic link can be made here' }, () => {
  test('a file renamed by its letter case is sent to the folder the link leads to', () => {
    const work = makeTempFolder();
    const copy = makeDesignCopy();
    try {
      const env = {
        GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
        GIT_CONFIG_GLOBAL: join(work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      };
      const git = makeGit(env);
      git(work.dir, 'config', '--file', env.GIT_CONFIG_GLOBAL, 'core.symlinks', 'true');
      const bare = join(work.dir, 'remote.git');
      const seed = join(work.dir, 'seed');
      mkdirSync(bare);
      mkdirSync(join(seed, 'docs'), { recursive: true });
      mkdirSync(join(seed, 'design', 'content'), { recursive: true });
      git(bare, 'init', '--bare', '--quiet', '-b', 'main');
      git(seed, 'init', '--quiet', '-b', 'main');
      writeFileSync(join(seed, 'docs', 'readme.md'), 'theirs\n');
      symlinkSync(join('..', '..', 'docs'), join(seed, 'design', 'content', 'documents'), 'dir');
      git(seed, 'add', '-A');
      git(seed, 'commit', '--quiet', '-m', 'first');
      git(seed, 'push', '--quiet', bare, 'main');
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: bare, base: 'main', folder: 'design' };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      writeFileSync(join(copy.dir, 'documents', 'Readme.md'), 'ours\n');
      const result = runCli(['deliver', 'documents', '--no-pr', '--yes'], { content: copy.dir, env });
      assert.deepEqual([result.status, result.stderr], [0, '']);
      const branch = git(bare, 'branch', '--list', 'design/*').replace(/^[ *]+/, '');
      assert.deepEqual(git(bare, 'ls-tree', '-r', '--name-only', branch).split('\n').sort(), ['design/content/documents', 'docs/Readme.md', 'docs/features/home.md']);
    } finally {
      copy.cleanup();
      work.cleanup();
    }
  });
});

describe('deliver over files the developers track though their .gitignore covers them', { skip: hasGit ? false : 'git is not installed' }, () => {
  // their repository holds `tracked` (added by force) and ignores *.log; the design gets `ours`: gives the files of the branch sent
  const sent = (tracked: string, ours: string[], delivery: Partial<Delivery>, parts: string[]) => {
    const work = makeTempFolder();
    const copy = makeDesignCopy();
    try {
      const env = {
        GIT_AUTHOR_NAME: 'Tester', GIT_AUTHOR_EMAIL: 'tester@example.test', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.test',
        GIT_CONFIG_GLOBAL: join(work.dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      };
      const git = makeGit(env);
      const bare = join(work.dir, 'remote.git');
      const seed = join(work.dir, 'seed');
      mkdirSync(bare);
      mkdirSync(join(seed, tracked, '..'), { recursive: true });
      git(bare, 'init', '--bare', '--quiet', '-b', 'main');
      git(seed, 'init', '--quiet', '-b', 'main');
      writeFileSync(join(seed, '.gitignore'), '*.log\n');
      writeFileSync(join(seed, tracked), 'theirs\n');
      git(seed, 'add', '-A');
      git(seed, 'add', '--force', tracked);
      git(seed, 'commit', '--quiet', '-m', 'first');
      git(seed, 'push', '--quiet', bare, 'main');
      const config: DesignConfig = JSON.parse(readFileSync(join(copy.dir, 'design.json'), 'utf8'));
      config.delivery = { repository: bare, base: 'main', folder: 'design', ...delivery };
      writeFileSync(join(copy.dir, 'design.json'), `${JSON.stringify(config)}\n`);
      for (const name of ours) writeFileSync(join(copy.dir, 'documents', name), 'ours\n');
      const result = runCli(['deliver', ...parts, '--no-pr', '--yes'], { content: copy.dir, env });
      assert.deepEqual([result.status, result.stderr], [0, '']);
      const branch = git(bare, 'branch', '--list', 'design/*').replace(/^[ *]+/, '');
      return git(bare, 'ls-tree', '-r', '--name-only', branch).split('\n').filter((file) => file.endsWith('.log'));
    } finally {
      copy.cleanup();
      work.cleanup();
    }
  };

  test('a renamed one is sent under its new name, and a new ignored file stays unsent', () => {
    assert.deepEqual(sent('design/content/documents/run.log', ['Run.log', 'new.log'], {}, ['documents']), ['design/content/documents/Run.log']);
  });

  test('one removed by a part and written again by another stays', () => {
    const delivery = { parts: { documents: { path: 'design/content/ui/docs' } } };
    assert.deepEqual(sent('design/content/ui/docs/a.log', ['a.log'], delivery, ['ui', 'documents']), ['design/content/ui/docs/a.log']);
  });
});
