// The use case of `dezaign deliver` on an in-memory design, package and developers' repositories, with git, gh and glab scripted
// (behavior of toolkit/tools/deliver.mjs of 0.1.x): exact lines and calls (CR-03), refusals with their codes (CR-10), what is asked, the
// order of the steps (CR-17), and the temporary clone removed however a run ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeliverDesignUseCase, PullDesignUseCase } from '../../dist/toolkit/tools/app/deliver/use-cases.mjs';
import { BINARY, REMOTE, deliverWorld, designFiles, designJson, type DeliverWorld, type DeliverWorldOptions } from './helpers/deliver-world.mts';
import { notInstalled, type Answer } from './helpers/fake-process-runner.mts';
import { refusedLater, refusedNotJson } from './helpers/refused.mts';
import { sha1 } from './helpers/sha1.mts';
import { ReadChangesUseCase } from '../../dist/toolkit/tools/app/journal/use-cases.mjs';
import { ListCommentsUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import type { DeliveryInput } from '../../dist/toolkit/tools/app/deliver/use-cases.mjs';
import type { DesignFiles } from '../../dist/toolkit/tools/app/ports.mjs';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import type { Baseline } from '../../dist/toolkit/tools/core/delivery.mjs';
import type { DesignError } from '../../dist/toolkit/tools/core/errors.mjs';
import type { Change } from '../../dist/toolkit/tools/core/journal.mjs';

// the command picks the use case by the `pull` word (parseArguments)
const useCaseFor = (w: DeliverWorld, args: string[]) => (args[0] === 'pull' ? new PullDesignUseCase(w) : new DeliverDesignUseCase(w));
const deliver = (w: DeliverWorld, ...args: string[]) => useCaseFor(w, args).execute({ args, packaged: false });
const NOW = '2031-03-04T00:00:00.000Z';
const STAMP = '203103040000';
const TARGET = (path: string) => `design/content/${path}`;
const UI_TARGETS = ['ui/pages/home/page.md', 'ui/screenshots/home.png', 'ui/tokens/tokens.css', 'design.json', 'comments.json'].map(TARGET);
// The casts below: a change or a comment is partial data, with the fields the use case reads; a caught error is `unknown`, and the
// errors of an AggregateError are `any`.
// what the use case writes as a baseline (the argument of `baselineText`)
type WrittenBaseline = Baseline & { repository: string; base: string };
// a `!` on a call, a commit, a text or a baseline's `delivered` below: the test has just made it, and a missing one fails the test
const gitCalls = (w: DeliverWorld) => w.runner.calls.filter((call) => call.command === 'git').map((call) => call.args.join(' '));
const baselineOf = (w: DeliverWorld, part: string): WrittenBaseline => JSON.parse(w.design.text(`.delivery/${part}.json`)!);
const hashes = (files: Record<string, string | Uint8Array>) => Object.fromEntries(Object.entries(files).map(([target, content]) => [target, sha1(content)]));

// what the designers' repository holds for the ui part, as it is delivered
const UI_FILES: Record<string, string | Uint8Array> = {
  [TARGET('ui/pages/home/page.md')]: '# Home\n',
  [TARGET('ui/screenshots/home.png')]: BINARY,
  [TARGET('ui/tokens/tokens.css')]: ':root { --a: 1px; }\n',
  [TARGET('design.json')]: designJson(),
  [TARGET('comments.json')]: '{\n  "comments": []\n}\n',
};

test('a request that is wrong is refused before anything is cloned, run, asked or written (design.json is read, once per call)', async () => {
  const w = deliverWorld();
  await refusedLater(() => deliver(w), 'delivery-nothing-asked', 'say what to deliver: ui, architecture, documents, toolkit, all (several: ui documents)');
  await refusedLater(() => deliver(w, 'pull'), 'delivery-nothing-asked', 'say what to pull: ui, architecture, documents, toolkit, all (several: ui documents)');
  await refusedLater(() => deliver(w, 'zap'), 'delivery-unknown-part', 'unknown part: zap (ui, architecture, documents, toolkit, all)');
  await refusedLater(() => deliver(w, 'toolkit', 'ui'), 'delivery-toolkit-alone', 'the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
  await refusedLater(() => new DeliverDesignUseCase(w).execute({ args: ['toolkit'], packaged: true }), 'delivery-toolkit-packaged', 'the toolkit is installed as a package here: the developers update it with npm (npm install --save-dev dezaign-toolkit@latest in the folder of the package.json that has the toolkit), it is not delivered');
  const none = deliverWorld({ design: designFiles(null) });
  await refusedLater(() => deliver(none, 'ui'), 'delivery-config', 'no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")');
  assert.deepEqual([w.events, w.tempFolders.made, w.runner.calls, w.design.writes], [[], [], [], []]);
  assert.deepEqual(w.design.reads, ['design.json', 'design.json', 'design.json', 'design.json', 'design.json']);
});

test('a design with no design.json is a missing file, and one that is not JSON is file-not-json', async () => {
  const missing = deliverWorld({ design: {} });
  await refusedLater(() => deliver(missing, 'ui'), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  const broken = deliverWorld({ design: { 'design.json': '{' } });
  await refusedNotJson(() => deliver(broken, 'ui'), 'design.json');
});

test('a part with nothing here is an error when it is named, and is said and skipped by `all`', async () => {
  const { 'architecture/diagrams/d.json': _diagram, ...withoutArchitecture } = designFiles();
  const w = deliverWorld({ design: withoutArchitecture });
  await refusedLater(() => deliver(w, 'architecture'), 'delivery-no-local-part', 'there is no content/architecture/ here: nothing to deliver', { part: 'architecture', pulling: false });
  await refusedLater(() => deliver(w, 'pull', 'architecture'), 'delivery-no-local-part', 'there is no content/architecture/ here: nothing to pull into (create the folder first)', { part: 'architecture', pulling: true });
  const result = await deliver(w, 'all', '--dry-run');
  assert.deepEqual(result, { branches: [] });
  assert.deepEqual(w.output.lines.slice(0, 2), ['architecture: no content/architecture/ here, not sent.', `Reading ${REMOTE} (main) for ui, documents…`]);
  // nothing left to do
  const empty = deliverWorld({ design: { 'design.json': designJson() } });
  await refusedLater(() => deliver(empty, 'all'), 'delivery-nothing-to-do', 'nothing to deliver.', { action: 'deliver' });
  await refusedLater(() => deliver(empty, 'pull', 'all'), 'delivery-nothing-to-do', 'nothing to pull.', { action: 'pull' });
  assert.deepEqual(empty.output.lines, ['ui: no content/ui/ here, not sent.', 'architecture: no content/architecture/ here, not sent.', 'documents: no content/documents/ here, not sent.', 'ui: no content/ui/ here, not pulled.', 'architecture: no content/architecture/ here, not pulled.', 'documents: no content/documents/ here, not pulled.']);
  assert.deepEqual(empty.tempFolders.made, []);
});

test('a part turned off in "features" is left out of `all`', async () => {
  const w = deliverWorld({ design: { ...designFiles(), 'design.json': designJson(undefined, { features: { documents: false, architecture: false } }) } });
  await deliver(w, 'all', '--dry-run');
  assert.equal(w.output.lines[0], `Reading ${REMOTE} (main) for ui…`);
});

test('the check of the design runs first, for every part but the toolkit, and a failure lists its error lines', async () => {
  const w = deliverWorld({ check: { passed: false, output: 'checking…\nerror a.json: broken\nwarning x\nerror b.json: worse\n' } });
  await refusedLater(() => deliver(w, 'ui'), 'delivery-check-failed', 'npm run check fails: fix the design first.\nerror a.json: broken\nerror b.json: worse', { errors: ['error a.json: broken', 'error b.json: worse'] });
  assert.deepEqual([w.events, w.tempFolders.made], [['check'], []]);
  // no error line: the message ends with the newline of 0.1.x
  const quiet = deliverWorld({ check: { passed: false, output: '' } });
  await refusedLater(() => deliver(quiet, 'documents'), 'delivery-check-failed', 'npm run check fails: fix the design first.\n', { errors: [] });
  // the toolkit alone and a pull do not run it
  const toolkit = deliverWorld({ check: { passed: false, output: 'error x' } });
  await deliver(toolkit, 'toolkit', '--dry-run');
  await deliver(toolkit, 'pull', 'ui', '--dry-run');
  assert.equal(toolkit.checker.calls, 0);
});

test('what is still open is said and asked about: the question, the answers that go on, and refusing when nobody can answer', async () => {
  // only the fields that matter here
  const comments: Partial<Comment>[] = [{ status: 'open' }, { status: 'resolved' }, { status: 'open' }];
  const open = { changes: [{ id: 'DC-1', status: 'doing' }, { file: 'x.md', status: 'doing' }, { id: 'DC-2', status: 'done' }], comments: comments as Comment[] } as DeliverWorldOptions;
  const QUESTION = 'Still open: changes still in progress: DC-1, x.md; open review comments: 2. Deliver anyway?';
  for (const answer of ['y', 'Y', ' yes ', 'o', 'oui']) {
    const w = deliverWorld({ ...open, interactive: true, answers: [answer] });
    await deliver(w, 'ui', '--dry-run');
    assert.deepEqual(w.prompt.questions, [`${QUESTION} [y/N] `]);
    assert.equal(w.output.lines.at(-1), 'Dry run: nothing was sent.');
  }
  for (const answer of ['', 'n', 'no', 'yep', 'non']) {
    const w = deliverWorld({ ...open, interactive: true, answers: [answer] });
    await refusedLater(() => deliver(w, 'ui', '--dry-run'), 'delivery-stopped-open', 'stopped: nothing was sent.');
    assert.deepEqual(w.tempFolders.made, []);
  }
  const quiet = deliverWorld(open);
  await refusedLater(() => deliver(quiet, 'ui'), 'delivery-needs-yes', `${QUESTION}\nRun again with --yes to go on (an agent asks the owner first).`, { question: QUESTION });
  const yes = deliverWorld({ ...open, interactive: true });
  await deliver(yes, 'ui', '--yes', '--dry-run');
  assert.deepEqual(yes.prompt.questions, []);
  // only the ui part reads them, and only open ones count
  const documents = deliverWorld(open);
  await deliver(documents, 'documents', '--dry-run');
  assert.equal(documents.events.includes('changes'), false);
  const done = deliverWorld({ changes: [{ id: 'DC-2', status: 'done' }] as Change[], comments: [{ status: 'resolved' }] as Comment[] });
  await deliver(done, 'ui', '--dry-run');
  assert.deepEqual(done.prompt.questions, []);
  // a journal or a comments file that cannot be read counts as none
  const failing = deliverWorld({ changes: new Error('boom'), comments: new Error('boom') });
  await deliver(failing, 'ui', '--dry-run');
  assert.deepEqual(failing.events.slice(0, 3), ['check', 'changes', 'comments']);
});

test('a dry run says what would be added, changed and removed, and sends nothing', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: { 'README.md': 'devs\n', [TARGET('ui/tokens/tokens.css')]: 'old\n', [TARGET('ui/old.md')]: 'gone\n', [TARGET('ui/pages/home/page.md')]: '# Home\r\n' } } });
  w.design.writes.length = 0;
  const result = await deliver(w, 'ui', '--dry-run', '--yes');
  assert.deepEqual(result, { branches: [] });
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for ui…`,
    'ui: 3 added, 1 changed, 1 removed',
    `  ui + ${TARGET('ui/screenshots/home.png')}`,
    `  ui + ${TARGET('design.json')}`,
    `  ui + ${TARGET('comments.json')}`,
    `  ui ~ ${TARGET('ui/tokens/tokens.css')}`,
    `  ui - ${TARGET('ui/old.md')}`,
    'Dry run: nothing was sent.',
  ]);
  assert.deepEqual(gitCalls(w), [`clone --quiet --depth 1 --branch main -- ${REMOTE} T:/tmp/dezaign-deliver-1`]);
  assert.deepEqual(w.design.writes, []);
  // the line endings of a text file do not count: page.md is the same on both sides (CRLF there, LF here)
  assert.equal(w.output.lines.some((line) => line.includes('page.md')), false);
  assert.deepEqual(w.tempFolders.made.map((made) => [made.prefix, made.removed]), [['dezaign-deliver-', true]]);
});

test('a delivery makes the branch, copies the part over the developers\' copy, commits, pushes and writes the baseline', async () => {
  const remote = { 'README.md': 'devs\n', [TARGET('ui/tokens/tokens.css')]: 'old\n', [TARGET('ui/old.md')]: 'gone\n', 'design/other/keep.md': 'kept\n' };
  const w = deliverWorld({ remotes: { [REMOTE]: remote } });
  const result = await deliver(w, 'ui', '--yes', '--no-pr');
  assert.deepEqual(result, { branches: [`design/ui-${STAMP}`] });
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for ui…`,
    'ui: 4 added, 1 changed, 1 removed',
    `Sending the branch design/ui-${STAMP}…`,
    `Branch design/ui-${STAMP} sent to ${REMOTE} (no pull request, as asked).`,
  ]);
  const clone = 'T:/tmp/dezaign-deliver-1';
  const body = 'Delivered from the design repository with npm run deliver -- ui.\n\n- ui: 4 added, 1 changed, 1 removed';
  assert.deepEqual(w.runner.calls.map(({ command, args, cwd }) => [command, args, cwd]), [
    ['git', ['clone', '--quiet', '--depth', '1', '--branch', 'main', '--', REMOTE, clone], 'T:/tmp/dezaign-deliver-1'],
    ['git', ['checkout', '--quiet', '-b', `design/ui-${STAMP}`], clone],
    // the removal of old.md, staged before the first write
    ['git', ['add', '--all'], clone],
    // what their .gitignore covers, among what was written again
    ['git', ['ls-files', '-z', '--others', '--ignored', '--exclude-standard'], clone],
    ['git', ['add', '--all'], clone],
    ['git', ['commit', '--quiet', '-m', 'design: deliver ui', '-m', body], clone],
    ['git', ['push', '--quiet', '-u', 'origin', `design/ui-${STAMP}`], clone],
  ]);
  // what the clone held when it was committed: the part replaced theirs (the old file went), the other files stayed
  assert.deepEqual(w.commits[0]!.clone, [
    'README.md',
    'design/content/comments.json',
    'design/content/design.json',
    'design/content/ui/pages/home/page.md',
    'design/content/ui/screenshots/home.png',
    'design/content/ui/tokens/tokens.css',
    'design/other/keep.md',
  ]);
  const sent = w.commits[0]!.files;
  assert.deepEqual(sent.get(`${TARGET('ui/screenshots/home.png')}`), BINARY);
  assert.equal(new TextDecoder().decode(sent.get(`${TARGET('ui/tokens/tokens.css')}`)), ':root { --a: 1px; }\n');
  // the baseline: what was there before, and what was delivered
  assert.equal(w.design.text('.delivery/ui.json'), `${JSON.stringify({
    repository: REMOTE,
    base: 'main',
    branch: `design/ui-${STAMP}`,
    updated: NOW,
    before: hashes({ [TARGET('ui/old.md')]: 'gone\n', [TARGET('ui/tokens/tokens.css')]: 'old\n' }),
    delivered: hashes(UI_FILES),
  }, null, 2)}\n`);
  assert.deepEqual(w.tempFolders.made.map((made) => made.removed), [true]);
});

test('the pull request is opened with gh for GitHub and glab for GitLab, and the answer is said', async () => {
  const github = deliverWorld({ origin: 'git@github.com:devs/app.git', tools: { gh: { status: 0, stdout: 'https://github.com/devs/app/pull/7\n' } } });
  await deliver(github, 'documents', '--yes');
  const [pr] = github.runner.calls.slice(-1);
  assert.deepEqual(pr, {
    command: 'gh',
    args: ['pr', 'create', '--base', 'main', '--head', `design/documents-${STAMP}`, '--title', 'design: deliver documents', '--body', 'Delivered from the design repository with npm run deliver -- documents.\n\n- documents: 1 added, 0 changed, 0 removed'],
    cwd: 'T:/tmp/dezaign-deliver-1',
  });
  assert.equal(github.output.lines.at(-1), 'Pull request opened: https://github.com/devs/app/pull/7');
  const gitlab = deliverWorld({ origin: 'https://gitlab.example.test/devs/app.git', tools: { glab: { status: 0, stdout: 'https://gitlab.example.test/devs/app/-/merge_requests/3\n' } } });
  await deliver(gitlab, 'documents', '--yes', '--message', 'my title');
  assert.deepEqual(gitlab.runner.calls.at(-1)!.args, ['mr', 'create', '--target-branch', 'main', '--source-branch', `design/documents-${STAMP}`, '--title', 'my title', '--description', 'Delivered from the design repository with npm run deliver -- documents.\n\n- documents: 1 added, 0 changed, 0 removed', '--yes']);
  assert.equal(gitlab.runner.calls.at(-1)!.command, 'glab');
  assert.equal(gitlab.output.lines.at(-1), 'Pull request opened: https://gitlab.example.test/devs/app/-/merge_requests/3');
});

test('when the pull request cannot be opened the branch is still sent and the way to open it is said', async () => {
  const noTool = deliverWorld({ origin: 'git@github.com:devs/app.git' });
  await deliver(noTool, 'documents', '--yes');
  assert.equal(noTool.output.lines.at(-1), `Branch design/documents-${STAMP} sent. Open its pull request into main (gh is not installed or not signed in) on ${REMOTE}.`);
  const failed = deliverWorld({ origin: 'https://gitlab.example.test/x.git', tools: { glab: { status: 1, stderr: 'not signed in' } } });
  await deliver(failed, 'documents', '--yes');
  assert.equal(failed.output.lines.at(-1), `Branch design/documents-${STAMP} sent. Open its pull request into main (glab is not installed or not signed in) on ${REMOTE}.`);
  const other = deliverWorld({ origin: 'https://git.example.test/x.git' });
  await deliver(other, 'documents', '--yes');
  assert.equal(other.output.lines.at(-1), `Branch design/documents-${STAMP} sent. Open its pull request into main on ${REMOTE}.`);
  assert.deepEqual(other.runner.calls.map((call) => call.command), ['git', 'git', 'git', 'git', 'git', 'git']);
});

test('the program that opens the pull request is chosen by the host of the remote: gh, glab, or none, with every value after its option', async () => {
  const at = async (origin: string) => {
    const w = deliverWorld({ origin, tools: { gh: { status: 0, stdout: 'https://pr/1\n' }, glab: { status: 0, stdout: 'https://pr/2\n' } } });
    await deliver(w, 'documents', '--yes', '--message', 'Title: "q" & more');
    return { w, tools: w.runner.calls.filter((call) => call.command !== 'git') };
  };
  const title = 'Title: "q" & more';
  const body = (w: DeliverWorld) => w.commits[0]!.args.at(-1);
  const github = await at('https://github.com/a/b.git');
  assert.deepEqual(github.tools.map((call) => [call.command, call.args, call.cwd]), [['gh', ['pr', 'create', '--base', 'main', '--head', `design/documents-${STAMP}`, '--title', title, '--body', body(github.w)], 'T:/tmp/dezaign-deliver-1']]);
  const gitlab = await at('git@gitlab.com:a/b.git');
  assert.deepEqual(gitlab.tools.map((call) => [call.command, call.args]), [['glab', ['mr', 'create', '--target-branch', 'main', '--source-branch', `design/documents-${STAMP}`, '--title', title, '--description', body(gitlab.w), '--yes']]]);
  // gh wins when the path of a GitHub repository names gitlab
  assert.deepEqual((await at('https://github.com/x/gitlab.git')).tools.map((call) => call.command), ['gh']);
  assert.deepEqual((await at('https://bitbucket.example.test/a/b.git')).tools, []);
});

test('the branch is named after the parts, `all` when every part goes, and the one change that was done', async () => {
  const w = deliverWorld();
  await deliver(w, 'documents', 'ui', '--no-pr');
  assert.equal(w.output.lines.at(-1), `Branch design/documents-ui-${STAMP} sent to ${REMOTE} (no pull request, as asked).`);
  // a done change with an id: in the branch (lower case), the title and the body; a change still doing is not named
  const done = deliverWorld({ changes: [{ id: 'DC-7', status: 'done', title: 'Cards', design: 'D-12' }, { id: 'DC-8', status: 'doing' }] as Change[], interactive: true, answers: ['y'] });
  await deliver(done, 'all', '--no-pr');
  assert.deepEqual(done.output.lines.at(-1), `Branch design/all-${STAMP}-dc-7 sent to ${REMOTE} (no pull request, as asked).`);
  assert.deepEqual(done.prompt.questions, ['Still open: changes still in progress: DC-8. Deliver anyway? [y/N] ']);
  assert.equal(done.runner.calls.find((call) => call.args[0] === 'commit')!.args[3], 'design: deliver ui, architecture, documents (DC-7)');
  assert.equal(done.runner.calls.find((call) => call.args[0] === 'commit')!.args[5], [
    'Delivered from the design repository with npm run deliver -- all.',
    '',
    '- ui: 5 added, 0 changed, 0 removed',
    '- architecture: 1 added, 0 changed, 0 removed',
    '- documents: 1 added, 0 changed, 0 removed',
    '',
    'Design changes (content/ui/changes/):',
    '- DC-7: Cards (design: D-12)',
  ].join('\n'));
});

test('parts that go to the same repository and branch travel together; the others get their own clone, branch and baseline', async () => {
  const OTHER = 'https://git.example.test/devs/docs.git';
  const delivery = { repository: REMOTE, base: 'main', folder: 'design', parts: { documents: { repository: OTHER, base: 'develop', path: 'docs' } } };
  const w = deliverWorld({ design: designFiles(delivery), remotes: { [REMOTE]: {}, [OTHER]: {} } });
  const result = await deliver(w, 'ui', 'documents', '--yes', '--no-pr');
  assert.deepEqual(result, { branches: [`design/ui-${STAMP}`, `design/documents-${STAMP}`] });
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for ui…`,
    'ui: 5 added, 0 changed, 0 removed',
    `Sending the branch design/ui-${STAMP}…`,
    `Branch design/ui-${STAMP} sent to ${REMOTE} (no pull request, as asked).`,
    `Reading ${OTHER} (develop) for documents…`,
    'documents: 1 added, 0 changed, 0 removed',
    `Sending the branch design/documents-${STAMP}…`,
    `Branch design/documents-${STAMP} sent to ${OTHER} (no pull request, as asked).`,
  ]);
  assert.deepEqual(gitCalls(w).filter((call) => call.startsWith('clone')), [
    `clone --quiet --depth 1 --branch main -- ${REMOTE} T:/tmp/dezaign-deliver-1`,
    `clone --quiet --depth 1 --branch develop -- ${OTHER} T:/tmp/dezaign-deliver-2`,
  ]);
  // the second clone is in a folder of its own: it holds the documents at their path and nothing of the first
  assert.deepEqual(w.commits[1]!.clone, ['docs/readme.md']);
  assert.deepEqual(baselineOf(w, 'documents').delivered, hashes({ 'docs/readme.md': '# Doc\n' }));
  assert.equal(baselineOf(w, 'documents').base, 'develop');
  // two parts of one repository: one branch, one pull request
  const together = deliverWorld({ remotes: { [REMOTE]: {} } });
  await deliver(together, 'ui', 'documents', '--yes', '--no-pr');
  assert.deepEqual(together.output.lines.slice(0, 4), [`Reading ${REMOTE} (main) for ui, documents…`, 'ui: 5 added, 0 changed, 0 removed', 'documents: 1 added, 0 changed, 0 removed', `Sending the branch design/ui-documents-${STAMP}…`]);
});

test('a local repository is resolved by the port before git gets it, and a part can name its own folder, layout and path', async () => {
  const delivery = { repository: './dev', base: 'main', folder: 'design/', layout: 'package', paths: { ui: 'src/design' } };
  const w = deliverWorld({ design: designFiles(delivery), remotes: { 'D:/resolved/dev': {} } });
  await deliver(w, 'ui', 'documents', '--yes', '--no-pr');
  assert.equal(w.output.lines[0], 'Reading ./dev (main) for ui, documents…');
  assert.deepEqual(w.commits[0]!.clone, [
    'design/comments.json',
    'design/design.json',
    'design/documents/readme.md',
    'src/design/pages/home/page.md',
    'src/design/screenshots/home.png',
    'src/design/tokens/tokens.css',
  ]);
  assert.equal(w.runner.calls[0]!.args.at(-2), 'D:/resolved/dev');
});

test('a part with no repository of its own and none at the top is refused with the rule of core', async () => {
  const w = deliverWorld({ design: designFiles({ parts: { ui: { repository: REMOTE } } }) });
  await refusedLater(() => deliver(w, 'ui', 'documents', '--yes'), 'delivery-no-repository', 'documents: no repository for it in design.json "delivery" (nor "parts.documents.repository")', { part: 'documents' });
  assert.deepEqual([w.runner.calls, w.tempFolders.made], [[], []]);
});

test('the developers\' copy that changed since the last delivery or pull stops the delivery and lists what changed', async () => {
  // a first delivery over their files (what they had is the baseline's "before")
  const first = deliverWorld({ remotes: { [REMOTE]: { [TARGET('ui/tokens/tokens.css')]: 'theirs\n', [TARGET('ui/new.md')]: 'new\n' } } });
  await deliver(first, 'ui', '--yes', '--no-pr');
  const design = Object.fromEntries(first.design.files);
  // they changed one file and added another since: both are listed, in the order of their folder
  const changed = deliverWorld({ design, remotes: { [REMOTE]: { [TARGET('ui/tokens/tokens.css')]: 'someone else\n', [TARGET('ui/new.md')]: 'new\n', [TARGET('ui/zzz.md')]: 'added\n' } } });
  await refusedLater(() => deliver(changed, 'ui', '--yes'), 'delivery-copy-changed', `ui: the developers' copy changed since the last delivery or pull (2 file(s)):\n  ${TARGET('ui/tokens/tokens.css')}\n  ${TARGET('ui/zzz.md')}\nBring it here first: npm run deliver -- pull ui`, { part: 'ui', touched: [TARGET('ui/tokens/tokens.css'), TARGET('ui/zzz.md')] });
  assert.deepEqual(gitCalls(changed).length, 1);
  // 33 new files and the one of the baseline that is gone: 34, of which 30 are listed
  const many = Object.fromEntries(Array.from({ length: 33 }, (_, index) => [TARGET(`ui/f${String(index).padStart(2, '0')}.md`), 'x\n']));
  const crowded = deliverWorld({ design, remotes: { [REMOTE]: many } });
  const touched = [...Object.keys(many), TARGET('ui/tokens/tokens.css')];
  const listed = touched.slice(0, 30).map((target) => `  ${target}`).join('\n');
  assert.equal(touched.length, 34);
  await refusedLater(() => deliver(crowded, 'ui', '--yes'), 'delivery-copy-changed', `ui: the developers' copy changed since the last delivery or pull (34 file(s)):\n${listed}\nBring it here first: npm run deliver -- pull ui`, { part: 'ui', touched });
  assert.equal(listed.split('\n').at(-1), '  design/content/ui/f29.md');
});

test('a first delivery over files of the developers asks before it replaces them, unless it is a dry run', async () => {
  const there = { remotes: { [REMOTE]: { [TARGET('ui/old.md')]: 'theirs\n', [TARGET('ui/other.md')]: 'theirs\n' } } };
  const ASKED = "ui: the developers' repository already has 2 file(s) there and this repository never delivered nor pulled it. Replace them?";
  const QUESTION = `${ASKED} [y/N] `;
  const no = deliverWorld({ ...there, interactive: true, answers: ['n'] });
  await refusedLater(() => deliver(no, 'ui'), 'delivery-stopped-replace', 'stopped: nothing was sent (npm run deliver -- pull <part> brings their version here).');
  assert.deepEqual(no.prompt.questions, [QUESTION]);
  assert.equal(gitCalls(no).length, 1);
  const yes = deliverWorld({ ...there, interactive: true, answers: ['y'] });
  await deliver(yes, 'ui', '--no-pr');
  assert.deepEqual(yes.prompt.questions, [QUESTION]);
  assert.equal(yes.output.lines[1], 'ui: 5 added, 0 changed, 2 removed');
  const quiet = deliverWorld(there);
  await refusedLater(() => deliver(quiet, 'ui'), 'delivery-needs-yes', `${ASKED}\nRun again with --yes to go on (an agent asks the owner first).`, { question: ASKED });
  const dry = deliverWorld(there);
  await deliver(dry, 'ui', '--dry-run');
  assert.deepEqual(dry.prompt.questions, []);
});

test('what was delivered and is not merged yet is not delivered again, and a delivery that changes nothing says so', async () => {
  const first = deliverWorld();
  await deliver(first, 'ui', '--yes', '--no-pr');
  // the developers have not merged: their copy is as it was before, ours as delivered
  const waiting = deliverWorld({ design: Object.fromEntries(first.design.files), remotes: { [REMOTE]: { 'README.md': 'devs\n' } } });
  const result = await deliver(waiting, 'ui', '--yes');
  assert.deepEqual(result, { branches: [] });
  assert.deepEqual(waiting.output.lines, [`Reading ${REMOTE} (main) for ui…`, `ui: already delivered (branch design/ui-${STAMP}), waiting for its merge.`]);
  assert.deepEqual(gitCalls(waiting).length, 1);
  // merged: their copy is what was delivered, and there is nothing to send
  const merged = deliverWorld({ design: Object.fromEntries(first.design.files), remotes: { [REMOTE]: { 'README.md': 'devs\n', ...UI_FILES } } });
  await deliver(merged, 'ui', '--yes');
  assert.deepEqual(merged.output.lines, [`Reading ${REMOTE} (main) for ui…`, 'ui: 0 added, 0 changed, 0 removed', 'Nothing to deliver: the developers already have this version.']);
  assert.deepEqual(gitCalls(merged).length, 1);
});

test('the toolkit is delivered alone, with its folders and its root files, and the others are told when theirs differs', async () => {
  const w = deliverWorld();
  await deliver(w, 'toolkit', '--yes', '--no-pr');
  assert.equal(w.output.lines[1], 'toolkit: 7 added, 0 changed, 0 removed');
  assert.deepEqual(w.commits[0]!.clone.filter((path) => path !== 'README.md'), [
    'design/.agents/skills/design-toolkit/SKILL.md',
    'design/LICENSE',
    'design/README.fr.md',
    'design/README.md',
    'design/package.json',
    'design/toolkit/lib/runtime.js',
    'design/toolkit/tools/a.mjs',
  ]);
  assert.equal(w.checker.calls, 0);
  assert.equal(w.events.includes('changes'), false);
  // a design part says when the developers' toolkit is another version; it says nothing when it is the same or missing
  const note = "Note: the developers' toolkit is another version than yours. Deliver it apart when they agree: npm run deliver -- toolkit";
  const other = deliverWorld({ remotes: { [REMOTE]: { 'design/toolkit/lib/runtime.js': '// runtime 1\n' } } });
  await deliver(other, 'documents', '--dry-run');
  assert.equal(other.output.lines[1], note);
  const same = deliverWorld({ remotes: { [REMOTE]: { 'design/toolkit/lib/runtime.js': '// runtime 2\r\n' } } });
  await deliver(same, 'documents', '--dry-run');
  assert.equal(same.output.lines.includes(note), false);
  const none = deliverWorld();
  await deliver(none, 'documents', '--dry-run');
  assert.equal(none.output.lines.includes(note), false);
});

test('git that is not installed or that fails is an error with what git said', async () => {
  const missing = deliverWorld({ git: () => notInstalled('git') });
  await refusedLater(() => deliver(missing, 'ui', '--yes'), 'delivery-git-missing', 'git is needed (spawn git ENOENT)', { reason: 'spawn git ENOENT' });
  const failing = deliverWorld({ remotes: {} });
  await refusedLater(() => deliver(failing, 'ui', '--yes'), 'delivery-git-failed', `git clone --quiet --depth 1 --branch main -- ${REMOTE} T:/tmp/dezaign-deliver-1 failed:\nfatal: repository '${REMOTE}' does not exist\n`, { command: ['clone', '--quiet', '--depth', '1', '--branch', 'main', '--', REMOTE, 'T:/tmp/dezaign-deliver-1'], output: `fatal: repository '${REMOTE}' does not exist\n` });
  const noText = deliverWorld({ git: (call) => (call.args[0] === 'push' ? { status: 1, stdout: 'rejected' } : undefined) });
  await refusedLater(() => deliver(noText, 'ui', '--yes'), 'delivery-git-failed', `git push --quiet -u origin design/ui-${STAMP} failed:\nrejected`, { command: ['push', '--quiet', '-u', 'origin', `design/ui-${STAMP}`], output: 'rejected' });
  // the branch was committed but not pushed: no baseline
  assert.equal(noText.design.text('.delivery/ui.json'), undefined);
});

const CLONE_OUTPUT = "fatal: repository 'https://git.example.test/devs/app.git' does not exist\n";
const CLONE_COMMAND = ['clone', '--quiet', '--depth', '1', '--branch', 'main', '--', 'https://git.example.test/devs/app.git', 'T:/tmp/dezaign-deliver-1'];
const CLONE_FAILED = `git ${CLONE_COMMAND.join(' ')} failed:\n${CLONE_OUTPUT}`;
const CLONE_FAILED_PARAMS = { command: CLONE_COMMAND, output: CLONE_OUTPUT };

test('the temporary clone is removed when the delivery ends, by a success, a refusal or a failure', async () => {
  const done = deliverWorld();
  await deliver(done, 'ui', '--yes', '--no-pr');
  assert.deepEqual(done.tempFolders.made.map((made) => made.removed), [true]);
  const refused = deliverWorld({ interactive: true, answers: ['n'], remotes: { [REMOTE]: { [TARGET('ui/old.md')]: 'theirs\n' } } });
  await refusedLater(() => deliver(refused, 'ui'), 'delivery-stopped-replace', 'stopped: nothing was sent (npm run deliver -- pull <part> brings their version here).');
  assert.deepEqual(refused.tempFolders.made.map((made) => made.removed), [true]);
  const git = deliverWorld({ remotes: {} });
  await refusedLater(() => deliver(git, 'ui', '--yes'), 'delivery-git-failed', CLONE_FAILED, CLONE_FAILED_PARAMS);
  assert.deepEqual(git.tempFolders.made.map((made) => made.removed), [true]);
  // an error that is not a refusal too
  const crashed = deliverWorld({ git: () => { throw new Error('the adapter failed'); } });
  await assert.rejects(() => deliver(crashed, 'ui', '--yes'), { message: 'the adapter failed' });
  assert.deepEqual(crashed.tempFolders.made.map((made) => made.removed), [true]);
});

test('the steps come in the order of 0.1.x: check, what is open, the clone, the branch, the push, the baseline', async () => {
  const w = deliverWorld({ interactive: true, answers: ['y'], changes: [{ id: 'DC-1', status: 'doing' }] as Change[] });
  await deliver(w, 'ui', '--no-pr');
  assert.deepEqual(w.events, [
    'check', 'changes', 'comments', 'ask',
    'say', 'run:git clone',
    'say', 'run:git checkout', 'run:git add', 'run:git commit',
    'say', 'run:git push', 'write:.delivery/ui.json',
    'say',
  ]);
});

// -- pull

test('pull says when the developers\' version is the same, and writes the baseline', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: UI_FILES } });
  const result = await deliver(w, 'pull', 'ui');
  assert.deepEqual(result, { branches: [] });
  assert.deepEqual(w.output.lines, [`Reading ${REMOTE} (main) for ui…`, "ui: already the same as the developers' version."]);
  assert.equal(w.design.text('.delivery/ui.json'), `${JSON.stringify({ repository: REMOTE, base: 'main', branch: null, updated: NOW, before: hashes(UI_FILES), delivered: hashes(UI_FILES) }, null, 2)}\n`);
  assert.deepEqual(w.tempFolders.made.map((made) => made.removed), [true]);
  assert.deepEqual(w.events.includes('check') || w.events.includes('changes'), false);
});

test('pull lists what differs, replaces it after a yes, removes what they no longer have, and writes the baseline', async () => {
  const theirs = {
    ...UI_FILES,
    [TARGET('ui/tokens/tokens.css')]: ':root { --a: 2px; }\n',
    [TARGET('ui/screenshots/home.png')]: Uint8Array.from([1, 2, 0, 3]),
    [TARGET('ui/new/deep/x.md')]: '# New\n',
  };
  delete theirs[TARGET('ui/pages/home/page.md')];
  const w = deliverWorld({ remotes: { [REMOTE]: theirs }, interactive: true, answers: ['yes'] });
  await deliver(w, 'pull', 'ui');
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for ui…`,
    `ui: 4 file(s) differ from the developers' version, 1 of them to be deleted here:\n  ${TARGET('ui/new/deep/x.md')}\n  ${TARGET('ui/screenshots/home.png')}\n  ${TARGET('ui/tokens/tokens.css')}\n  ${TARGET('ui/pages/home/page.md')} (to be deleted)`,
    'ui: pulled. Look at the change (git diff), run npm run check, and commit it here.',
  ]);
  assert.deepEqual(w.prompt.questions, ["Replace them here with the developers' version, and delete 1 file(s) here? [y/N] "]);
  assert.equal(w.design.text('ui/tokens/tokens.css'), ':root { --a: 2px; }\n');
  assert.deepEqual(w.design.files.get('ui/screenshots/home.png'), Uint8Array.from([1, 2, 0, 3]));
  assert.equal(w.design.text('ui/new/deep/x.md'), '# New\n');
  assert.equal(w.design.files.has('ui/pages/home/page.md'), false);
  assert.deepEqual(baselineOf(w, 'ui').before, hashes(theirs));
  assert.deepEqual(baselineOf(w, 'ui').delivered, hashes(theirs));
  assert.equal(baselineOf(w, 'ui').branch, null);
});

test('pull --dry-run changes nothing here, and a no stops it; without a terminal it needs --yes', async () => {
  const theirs = { ...UI_FILES, [TARGET('ui/tokens/tokens.css')]: 'theirs\n' };
  const dry = deliverWorld({ remotes: { [REMOTE]: theirs } });
  await deliver(dry, 'pull', 'ui', '--dry-run');
  assert.deepEqual(dry.output.lines.at(-1), 'Dry run: nothing changed here.');
  assert.deepEqual(dry.design.writes, []);
  const no = deliverWorld({ remotes: { [REMOTE]: theirs }, interactive: true, answers: ['n'] });
  await refusedLater(() => deliver(no, 'pull', 'ui'), 'delivery-stopped-pull', 'stopped: nothing changed here.');
  assert.deepEqual(no.design.writes, []);
  const quiet = deliverWorld({ remotes: { [REMOTE]: theirs } });
  await refusedLater(() => deliver(quiet, 'pull', 'ui'), 'delivery-needs-yes', "Replace them here with the developers' version?\nRun again with --yes to go on (an agent asks the owner first).", { question: "Replace them here with the developers' version?" });
  const yes = deliverWorld({ remotes: { [REMOTE]: theirs } });
  await deliver(yes, 'pull', 'ui', '--yes');
  assert.equal(yes.design.text('ui/tokens/tokens.css'), 'theirs\n');
});

test('pull of the toolkit writes into the package, with the same paths as it delivers', async () => {
  const theirs = { 'design/toolkit/lib/runtime.js': '// runtime 3\n', 'design/toolkit/tools/b.mjs': '// b\n', 'design/package.json': '{"name":"theirs"}\n', 'design/README.md': '# Toolkit\n', 'design/LICENSE': 'MIT\n', 'design/README.fr.md': '# Boîte\n', 'design/.agents/skills/design-toolkit/SKILL.md': 'skill\n' };
  const w = deliverWorld({ remotes: { [REMOTE]: theirs } });
  await deliver(w, 'pull', 'toolkit', '--yes');
  assert.equal(w.toolkitPackage.text('toolkit/lib/runtime.js'), '// runtime 3\n');
  assert.equal(w.toolkitPackage.text('toolkit/tools/b.mjs'), '// b\n');
  assert.equal(w.toolkitPackage.files.has('toolkit/tools/a.mjs'), false);
  assert.equal(w.toolkitPackage.text('package.json'), '{"name":"theirs"}\n');
  assert.equal(w.toolkitPackage.text('other.txt'), 'not delivered\n');
  assert.deepEqual(baselineOf(w, 'toolkit').delivered, hashes(Object.fromEntries(Object.entries(theirs).map(([path, text]) => [path, text]))));
});

test('pull of a file that is in a folder of the part but not listed in what we deliver goes to the folder of the part here', async () => {
  const delivery = { repository: REMOTE, base: 'main', folder: 'design', paths: { documents: 'docs' } };
  const w = deliverWorld({ design: designFiles(delivery), remotes: { [REMOTE]: { 'docs/readme.md': '# Doc\n', 'docs/guide/new.md': 'new\n' } } });
  await deliver(w, 'pull', 'documents', '--yes');
  assert.equal(w.design.text('documents/guide/new.md'), 'new\n');
});

test('the fingerprints of a text ignore its line endings and those of a binary file are its bytes', async () => {
  const lf = deliverWorld({ remotes: { [REMOTE]: { ...Object.fromEntries(Object.entries(UI_FILES).map(([path, content]) => [path, typeof content === 'string' ? content.replace(/\n/g, '\r\n') : content])) } } });
  await deliver(lf, 'pull', 'ui');
  assert.equal(lf.output.lines.at(-1), "ui: already the same as the developers' version.");
  const changed = deliverWorld({ remotes: { [REMOTE]: { ...UI_FILES, [TARGET('ui/screenshots/home.png')]: Uint8Array.from([0, 159, 146, 150, 10]) } } });
  await deliver(changed, 'pull', 'ui', '--dry-run');
  assert.equal(changed.output.lines[1], `ui: 1 file(s) differ from the developers' version:\n  ${TARGET('ui/screenshots/home.png')}`);
});

test('a file that disappears between the listing and the read is a missing file, not a crash of the adapter', async () => {
  const w = deliverWorld();
  const read = w.design.readBytes.bind(w.design);
  w.design.readBytes = async (path) => (path === 'ui/tokens/tokens.css' ? null : read(path));
  await refusedLater(() => deliver(w, 'ui', '--yes', '--dry-run'), 'file-missing', 'No such file: ui/tokens/tokens.css', { path: 'ui/tokens/tokens.css', file: 'R:/design/ui/tokens/tokens.css' });
});

test('the use case keeps every path inside the roots of its ports', async () => {
  // a folder of design.json "delivery" the port does not accept (the core lets a `\` through, the port does not)
  const w = deliverWorld({ design: designFiles({ repository: REMOTE, base: 'main', folder: 'a\\b' }) });
  await assert.rejects(() => deliver(w, 'ui', '--yes', '--dry-run'), { message: /^Path not allowed: a\\b\/content\/ui$/ });
  // one that leaves the clone is refused before, by the core (DT-39)
  const out = deliverWorld({ design: designFiles({ repository: REMOTE, base: 'main', folder: '../x' }) });
  await assert.rejects(() => deliver(out, 'ui', '--yes', '--dry-run'), { code: 'delivery-path-unsafe' });
});

test('a baseline that names no branch is still waiting for its merge (a record of an older version)', async () => {
  const first = deliverWorld();
  await deliver(first, 'ui', '--yes', '--no-pr');
  const design: Record<string, string | Uint8Array> = Object.fromEntries(first.design.files);
  // `as`: the delivery above wrote this record, as the fake keeps it (bytes)
  const baseline: Baseline = JSON.parse(new TextDecoder().decode(design['.delivery/ui.json'] as Uint8Array));
  design['.delivery/ui.json'] = `${JSON.stringify({ ...baseline, branch: null })}\n`;
  const waiting = deliverWorld({ design, remotes: { [REMOTE]: { 'README.md': 'devs\n' } } });
  await deliver(waiting, 'ui', '--yes');
  assert.equal(waiting.output.lines.at(-1), 'ui: already delivered, waiting for its merge.');
});

// -- guards: what each condition of the use cases protects (every one of these fails when its guard is removed)

test('pull lists a file of ours that the developers do not have, but never removes design.json nor comments.json (they are outside the folders the part owns)', async () => {
  for (const missing of ['design.json', 'comments.json']) {
    const { [TARGET(missing)]: _gone, ...theirs } = UI_FILES;
    const w = deliverWorld({ remotes: { [REMOTE]: theirs } });
    const ours = { design: w.design.text('design.json'), comments: w.design.text('comments.json') };
    await deliver(w, 'pull', 'ui', '--yes');
    assert.deepEqual(w.output.lines, [
      `Reading ${REMOTE} (main) for ui…`,
      `ui: 1 file(s) differ from the developers' version:\n  ${TARGET(missing)}`,
      'ui: pulled. Look at the change (git diff), run npm run check, and commit it here.',
    ]);
    assert.deepEqual([w.design.text('design.json'), w.design.text('comments.json')], [ours.design, ours.comments]);
    // the baseline is the developers' version, as 0.1.x wrote it
    assert.deepEqual(baselineOf(w, 'ui').delivered, hashes(theirs));
    assert.deepEqual(baselineOf(w, 'ui').before, hashes(theirs));
  }
});

test('pull of the toolkit never removes a root file of the package that the developers do not have (LICENSE, package.json)', async () => {
  const theirs = { 'design/toolkit/lib/runtime.js': '// runtime 2\n', 'design/toolkit/tools/a.mjs': '// a\n', 'design/.agents/skills/design-toolkit/SKILL.md': 'skill\n', 'design/package.json': '{"name":"dezaign-toolkit"}\n', 'design/README.md': '# Toolkit\n', 'design/README.fr.md': '# Boîte\n' };
  const w = deliverWorld({ remotes: { [REMOTE]: theirs } });
  await deliver(w, 'pull', 'toolkit', '--yes');
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for toolkit…`,
    `toolkit: 1 file(s) differ from the developers' version:\n  design/LICENSE`,
    'toolkit: pulled. Look at the change (git diff), run npm run check, and commit it here.',
  ]);
  assert.equal(w.toolkitPackage.text('LICENSE'), 'MIT\n');
});

test('a part named next to `all` that has nothing here is an error, even though `all` alone only says it is skipped', async () => {
  const { 'architecture/diagrams/d.json': _diagram, ...withoutArchitecture } = designFiles();
  const w = deliverWorld({ design: withoutArchitecture });
  await refusedLater(() => deliver(w, 'all', 'architecture'), 'delivery-no-local-part', 'there is no content/architecture/ here: nothing to deliver', { part: 'architecture', pulling: false });
  assert.deepEqual([w.output.lines, w.tempFolders.made, w.runner.calls], [[], [], []]);
  await refusedLater(() => deliver(w, 'pull', 'all', 'architecture'), 'delivery-no-local-part', 'there is no content/architecture/ here: nothing to pull into (create the folder first)', { part: 'architecture', pulling: true });
});

test('the note about the developers\' toolkit is for a design delivery only: a toolkit delivery to another version says nothing of it', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: { 'design/toolkit/lib/runtime.js': '// runtime 1\n' } } });
  await deliver(w, 'toolkit', '--dry-run');
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for toolkit…`,
    'toolkit: 6 added, 1 changed, 0 removed',
    '  toolkit + design/toolkit/tools/a.mjs',
    '  toolkit + design/.agents/skills/design-toolkit/SKILL.md',
    '  toolkit + design/LICENSE',
    '  toolkit + design/package.json',
    '  toolkit + design/README.fr.md',
    '  toolkit + design/README.md',
    '  toolkit ~ design/toolkit/lib/runtime.js',
    'Dry run: nothing was sent.',
  ]);
});

test('a design without comments.json delivers its ui part without it, and pulls without it', async () => {
  const { 'comments.json': _comments, ...withoutComments } = designFiles();
  const dry = deliverWorld({ design: withoutComments });
  await deliver(dry, 'ui', '--dry-run');
  assert.deepEqual(dry.output.lines, [
    `Reading ${REMOTE} (main) for ui…`,
    'ui: 4 added, 0 changed, 0 removed',
    `  ui + ${TARGET('ui/pages/home/page.md')}`,
    `  ui + ${TARGET('ui/screenshots/home.png')}`,
    `  ui + ${TARGET('ui/tokens/tokens.css')}`,
    `  ui + ${TARGET('design.json')}`,
    'Dry run: nothing was sent.',
  ]);
  // theirs has one: not ours, so not compared, and not brought here (0.1.x listed only what it delivers)
  const { [TARGET('comments.json')]: _theirs, ...theirsWithout } = UI_FILES;
  const pull = deliverWorld({ design: withoutComments, remotes: { [REMOTE]: { ...theirsWithout, [TARGET('comments.json')]: '{"comments":[]}\n' } } });
  await deliver(pull, 'pull', 'ui', '--yes');
  assert.deepEqual(pull.output.lines, [`Reading ${REMOTE} (main) for ui…`, "ui: already the same as the developers' version."]);
  assert.equal(pull.design.files.has('comments.json'), false);
});

test('a damaged design.json is reported before the refusal of the request that needs only the arguments (the order of 0.1.x: parse, then check)', async () => {
  const broken = deliverWorld({ design: { 'design.json': '{' } });
  await refusedNotJson(() => deliver(broken), 'design.json');
  await refusedNotJson(() => deliver(broken, 'zap'), 'design.json');
  const missing = deliverWorld({ design: {} });
  await refusedLater(() => deliver(missing, 'zap'), 'file-missing', 'No such file: design.json', { path: 'design.json' });
});

// the refusals after which 0.1.x left the clone, each one reached by its own scenario
type Scenario = [DeliverWorld, () => Promise<unknown>];
const REFUSALS: Record<string, () => Scenario | Promise<Scenario>> = {
  'delivery-part-unreachable': () => {
    const w = deliverWorld({ remotes: { [REMOTE]: { [TARGET('ui')]: '../elsewhere' } } });
    return [w, () => deliver(w, 'pull', 'ui', '--yes')];
  },
  'delivery-copy-changed': async () => {
    const first = deliverWorld();
    await deliver(first, 'ui', '--yes', '--no-pr');
    const w = deliverWorld({ design: Object.fromEntries(first.design.files), remotes: { [REMOTE]: { [TARGET('ui/zzz.md')]: 'added\n' } } });
    return [w, () => deliver(w, 'ui', '--yes')];
  },
  'delivery-needs-yes': () => {
    const w = deliverWorld({ remotes: { [REMOTE]: { [TARGET('ui/old.md')]: 'theirs\n' } } });
    return [w, () => deliver(w, 'ui')];
  },
  'delivery-stopped-pull': () => {
    const w = deliverWorld({ interactive: true, answers: ['n'], remotes: { [REMOTE]: { ...UI_FILES, [TARGET('ui/tokens/tokens.css')]: 'theirs\n' } } });
    return [w, () => deliver(w, 'pull', 'ui')];
  },
  'delivery-stopped-replace': () => {
    const w = deliverWorld({ interactive: true, answers: ['n'], remotes: { [REMOTE]: { [TARGET('ui/old.md')]: 'theirs\n' } } });
    return [w, () => deliver(w, 'ui')];
  },
  'delivery-git-missing': () => {
    const w = deliverWorld({ git: () => notInstalled('git') });
    return [w, () => deliver(w, 'ui', '--yes')];
  },
  'delivery-git-failed': () => {
    const w = deliverWorld({ remotes: {} });
    return [w, () => deliver(w, 'ui', '--yes')];
  },
};

test('every refusal removes the temporary clone (one scenario per code)', async () => {
  for (const [code, scenario] of Object.entries(REFUSALS)) {
    const [w, action] = await scenario();
    await assert.rejects(action, (error) => (error as DesignError).code === code);
    assert.deepEqual([code, w.tempFolders.made.map((made) => made.removed)], [code, [true]]);
  }
});

test('a failure in the middle of the branch removes the clone: a file that goes missing while the branch is written, and nothing is written for it', async () => {
  // the file is read for its fingerprint, then gone when it is copied into the clone
  const w = deliverWorld();
  const read = w.design.readBytes.bind(w.design);
  let reads = 0;
  w.design.readBytes = async (path) => (path === 'ui/tokens/tokens.css' && (reads += 1) > 1 ? null : read(path));
  await refusedLater(() => deliver(w, 'ui', '--yes', '--no-pr'), 'file-missing', 'No such file: ui/tokens/tokens.css', { path: 'ui/tokens/tokens.css', file: 'R:/design/ui/tokens/tokens.css' });
  assert.equal(reads, 2);
  assert.deepEqual(w.tempFolders.made.map((made) => made.removed), [true]);
  assert.equal(w.tempFolders.made[0]!.files.writes.includes(`${TARGET('ui/tokens/tokens.css')}`), false);
  assert.deepEqual(w.runner.calls.map((call) => call.args[0]), ['clone', 'checkout']);
});

test('a clone that cannot be removed does not hide what the work failed with, nor a success', async () => {
  const failingRemove = (w: DeliverWorld) => {
    const make = w.tempFolders.make.bind(w.tempFolders);
    w.tempFolders.make = async (prefix) => ({ ...(await make(prefix)), remove: async () => { throw new Error('cannot remove the clone'); } });
  };
  // the work fails and the removal too: the error of the work first, with its message
  const both = deliverWorld({ git: () => { throw new Error('the adapter failed'); } });
  failingRemove(both);
  await assert.rejects(() => deliver(both, 'ui', '--yes'), (error) => {
    assert.equal(error instanceof AggregateError, true);
    assert.deepEqual([(error as AggregateError).message, (error as AggregateError).errors.map((inner: Error) => inner.message)], ['the adapter failed', ['the adapter failed', 'cannot remove the clone']]);
    return true;
  });
  // a refusal and the removal too: the refusal first
  const refused = deliverWorld({ remotes: {} });
  failingRemove(refused);
  await assert.rejects(() => deliver(refused, 'ui', '--yes'), (error) => {
    assert.equal(error instanceof AggregateError, true);
    assert.deepEqual([(error as AggregateError).message, ((error as AggregateError).errors[0] as DesignError).code, ((error as AggregateError).errors[1] as Error).message], [CLONE_FAILED, 'delivery-git-failed', 'cannot remove the clone']);
    return true;
  });
  // the work worked: the failure of the removal is the error
  const done = deliverWorld();
  failingRemove(done);
  await assert.rejects(() => deliver(done, 'ui', '--yes', '--no-pr'), { message: 'cannot remove the clone' });
});

test('the address of the repository comes after `--` so that git never takes it for an option, even `--upload-pack=...`', async () => {
  const hostile = '--upload-pack=touch /tmp/x';
  const w = deliverWorld({ design: designFiles({ repository: hostile, base: 'main', folder: 'design' }), remotes: { [hostile]: {} } });
  await deliver(w, 'ui', '--yes', '--no-pr');
  const [clone] = w.runner.calls;
  assert.deepEqual(clone!.args, ['clone', '--quiet', '--depth', '1', '--branch', 'main', '--', hostile, 'T:/tmp/dezaign-deliver-1']);
  assert.equal(clone!.args.indexOf(hostile), clone!.args.indexOf('--') + 1);
});

test('the user name and the token of a repository address are left out of what is said and of the errors', async () => {
  const secret = 'https://ana:s3cr3t@git.example.test/devs/app.git';
  const clean = 'https://git.example.test/devs/app.git';
  const delivery = { repository: secret, base: 'main', folder: 'design' };
  const ok = deliverWorld({ design: designFiles(delivery), remotes: { [secret]: {} }, origin: secret });
  await deliver(ok, 'documents', '--yes', '--no-pr');
  assert.deepEqual([ok.output.lines[0], ok.output.lines.at(-1)], [`Reading ${clean} (main) for documents…`, `Branch design/documents-${STAMP} sent to ${clean} (no pull request, as asked).`]);
  const noTool = deliverWorld({ design: designFiles(delivery), remotes: { [secret]: {} }, origin: secret });
  await deliver(noTool, 'documents', '--yes');
  assert.equal(noTool.output.lines.at(-1), `Branch design/documents-${STAMP} sent. Open its pull request into main on ${clean}.`);
  const failing = deliverWorld({ design: designFiles(delivery), remotes: {} });
  await refusedLater(() => deliver(failing, 'documents', '--yes'), 'delivery-git-failed', `git clone --quiet --depth 1 --branch main -- ${clean} T:/tmp/dezaign-deliver-1 failed:\nfatal: repository '${clean}' does not exist\n`, { command: ['clone', '--quiet', '--depth', '1', '--branch', 'main', '--', clean, 'T:/tmp/dezaign-deliver-1'], output: `fatal: repository '${clean}' does not exist\n` });
  // neither what a delivery keeps nor what a pull keeps holds them; git still gets the whole address
  const pull = deliverWorld({ design: designFiles(delivery), remotes: { [secret]: { [TARGET('ui/pages/home/page.md')]: '# Theirs\n' } } });
  await deliver(pull, 'pull', 'ui', '--yes');
  for (const [w, part] of [[ok, 'documents'], [pull, 'ui']] satisfies [DeliverWorld, string][]) {
    const kept = w.design.text(`.delivery/${part}.json`);
    assert.deepEqual([(JSON.parse(kept!) as WrittenBaseline).repository, kept!.match(/s3cr3t|\bana\b/g), w.runner.calls[0]!.args.at(-2)], [clean, null, secret]);
  }
});

test('the journal and the comments are read through the real use cases: what is in progress and open is asked about; no changes folder and a damaged comments.json count for none', async () => {
  const wired = (w: DeliverWorld, files: DesignFiles) => new DeliverDesignUseCase({ ...w, readChanges: new ReadChangesUseCase({ files }), listComments: new ListCommentsUseCase({ files }) });
  const comment = (id: string, status: string) => ({ id, status });
  const QUESTION = 'Still open: changes still in progress: DC-1; open review comments: 1. Deliver anyway? [y/N] ';
  const files = new MemoryDesignFiles({
    'ui/changes/DC-1-a.md': '---\nid: DC-1\ntitle: A\nstatus: in-progress\n---\n',
    'comments.json': JSON.stringify({ comments: [comment('C-1', 'open'), comment('C-2', 'done')] }),
  });
  const w = deliverWorld({ interactive: true, answers: ['y'] });
  await wired(w, files).execute({ args: ['ui', '--dry-run'], packaged: false });
  assert.deepEqual(w.prompt.questions, [QUESTION]);
  assert.equal(w.output.lines.at(-1), 'Dry run: nothing was sent.');
  // no ui/changes folder, no comments.json: nothing to ask
  const empty = deliverWorld({ interactive: true });
  await wired(empty, new MemoryDesignFiles()).execute({ args: ['ui', '--dry-run'], packaged: false });
  assert.deepEqual(empty.prompt.questions, []);
  // a comments.json that is not JSON counts as none (a data problem), a change file that is a folder too
  const damaged = deliverWorld({ interactive: true });
  await wired(damaged, new MemoryDesignFiles({ 'comments.json': '{', 'ui/changes/DC-2-b.md/inner.txt': 'x' })).execute({ args: ['ui', '--dry-run'], packaged: false });
  assert.deepEqual(damaged.prompt.questions, []);
  // a defect is not swallowed
  const defect = new MemoryDesignFiles();
  defect.list = async () => { throw new TypeError('a defect'); };
  await assert.rejects(() => wired(deliverWorld(), defect).execute({ args: ['ui', '--dry-run'], packaged: false }), { name: 'TypeError', message: 'a defect' });
});

const rooted = (delivery: object, remote?: Record<string, string>) => deliverWorld({ design: designFiles({ repository: REMOTE, base: 'main', ...delivery }), ...(remote ? { remotes: { [REMOTE]: remote } } : {}) });
const REFUSED_PATH = (part: string) => `${part}: its path in design.json "delivery" is the root of the developers' repository: give it a folder of its own, for example "paths": { "${part}": "design-${part}" }`;

test('a part whose path is the root of the developers\' repository is refused before the check, the clone and any write (deliver, pull, dry run)', async () => {
  for (const args of [['documents'], ['documents', '--dry-run'], ['pull', 'documents'], ['ui', 'documents']]) {
    const w = rooted({ folder: 'design', paths: { documents: '.' } });
    await refusedLater(() => deliver(w, ...args), 'delivery-path-root', REFUSED_PATH('documents'), { part: 'documents' });
    assert.deepEqual([w.events, w.tempFolders.made, w.runner.calls, w.design.writes], [[], [], [], []], args.join(' '));
  }
});

test('a design at the root of the developers\' repository ("." or "" as folder) is delivered to content/, with design.json there', async () => {
  for (const folder of ['.', '']) {
    // a file delivered before and no longer in the design, and one outside the delivered parts
    const w = rooted({ folder }, { 'content/ui/old.md': '# Old\n', 'README.md': 'theirs\n' });
    await deliver(w, 'ui', '--yes', '--no-pr');
    const sent = w.commits[0]!.clone;
    assert.deepEqual([sent.includes('content/ui/old.md'), sent.includes('README.md')], [false, true], folder);
    assert.deepEqual(sent.filter((path) => path.startsWith('content/')), ['content/comments.json', 'content/design.json', 'content/ui/pages/home/page.md', 'content/ui/screenshots/home.png', 'content/ui/tokens/tokens.css'], folder);
    assert.equal(baselineOf(w, 'ui').delivered!['content/design.json'] !== undefined, true);
  }
});

test('a pull from the root of the developers\' repository writes the files here', async () => {
  const theirs = { 'content/ui/pages/home/page.md': '# Theirs\n', 'content/design.json': designJson({ repository: REMOTE, base: 'main', folder: '.' }), 'content/comments.json': '{\n  "comments": []\n}\n' };
  const w = deliverWorld({ design: designFiles({ repository: REMOTE, base: 'main', folder: '.' }), remotes: { [REMOTE]: theirs } });
  await deliver(w, 'pull', 'ui', '--yes');
  assert.equal(w.design.text('ui/pages/home/page.md'), '# Theirs\n');
  assert.equal(w.design.text('ui/tokens/tokens.css'), undefined);
});

test('the toolkit with an empty folder goes to the root of the developers\' repository', async () => {
  const w = rooted({ folder: '.' });
  await deliver(w, 'toolkit', '--yes', '--no-pr');
  const sent = w.commits[0]!.clone;
  assert.deepEqual(sent.filter((path) => path.startsWith('toolkit/') || path === 'package.json'), ['package.json', 'toolkit/lib/runtime.js', 'toolkit/tools/a.mjs']);
  const theirs = deliverWorld({ design: designFiles({ repository: REMOTE, base: 'main', folder: '.' }), remotes: { [REMOTE]: { 'toolkit/tools/a.mjs': '// theirs\n', 'toolkit/tools/b.mjs': '// b\n', 'package.json': '{}\n' } } });
  await deliver(theirs, 'pull', 'toolkit', '--yes');
  // b.mjs is only theirs: its place here comes from the empty folder alone
  assert.deepEqual(['toolkit/tools/a.mjs', 'toolkit/tools/b.mjs', 'package.json'].map((path) => theirs.toolkitPackage.text(path)), ['// theirs\n', '// b\n', '{}\n']);
});

test('each repository is cloned in a temporary folder of its own, removed also when the second one is refused (DT-39)', async () => {
  const OTHER = 'https://git.example.test/devs/docs.git';
  const delivery = { repository: REMOTE, base: 'main', folder: 'design', parts: { documents: { repository: OTHER, base: 'develop', path: 'docs' } } };
  const done = deliverWorld({ design: designFiles(delivery), remotes: { [REMOTE]: {}, [OTHER]: {} } });
  await deliver(done, 'ui', 'documents', '--yes', '--no-pr');
  assert.deepEqual(done.tempFolders.made.map((made) => [made.files.root, made.removed]), [['T:/tmp/dezaign-deliver-1', true], ['T:/tmp/dezaign-deliver-2', true]]);
  const refused = deliverWorld({ design: designFiles(delivery), remotes: { [REMOTE]: {} } });
  await assert.rejects(deliver(refused, 'ui', 'documents', '--yes', '--no-pr'), { code: 'delivery-git-failed' });
  assert.deepEqual(refused.tempFolders.made.map((made) => made.removed), [true, true]);
});

test('a temporary file a killed write left, and a repository nested in the design, are neither sent nor removed from the developers\' copy (DT-39)', async () => {
  const temporary = '.page.md.0f8fad5b-d9cb-469f-a165-70867728950e.tmp';
  const w = deliverWorld({
    design: { ...designFiles(), [`ui/pages/home/${temporary}`]: 'half', 'ui/vendor/.git': 'gitdir: elsewhere\n' },
    remotes: { [REMOTE]: { [TARGET(`ui/pages/${temporary}`)]: 'theirs\n' } },
    interactive: true,
    answers: ['y'],
  });
  await deliver(w, 'ui', '--no-pr');
  assert.equal(w.output.lines[1], 'ui: 5 added, 0 changed, 0 removed');
  assert.deepEqual(w.commits[0]!.clone, [...UI_TARGETS, TARGET(`ui/pages/${temporary}`)].sort());
});

test('a clone that cannot be removed does not stop the next repository: both branches are sent, then its error is thrown (DT-39)', async () => {
  const OTHER = 'https://git.example.test/devs/docs.git';
  const delivery = { repository: REMOTE, base: 'main', folder: 'design', parts: { documents: { repository: OTHER, base: 'develop', path: 'docs' } } };
  // the removals of the folders named by their number fail
  const notRemovable = (w: DeliverWorld, ...numbers: number[]) => {
    const make = w.tempFolders.make.bind(w.tempFolders);
    w.tempFolders.make = async (prefix) => {
      const folder = await make(prefix);
      const number = w.tempFolders.made.length;
      return numbers.includes(number) ? { ...folder, remove: async () => { throw new Error(`cannot remove clone ${number}`); } } : folder;
    };
    return w;
  };
  const pushes = (w: DeliverWorld) => gitCalls(w).filter((call) => call.startsWith('push'));
  const one = notRemovable(deliverWorld({ design: designFiles(delivery), remotes: { [REMOTE]: {}, [OTHER]: {} } }), 1);
  await assert.rejects(deliver(one, 'ui', 'documents', '--yes', '--no-pr'), { message: 'cannot remove clone 1' });
  assert.deepEqual(pushes(one), [`push --quiet -u origin design/ui-${STAMP}`, `push --quiet -u origin design/documents-${STAMP}`]);
  const both = notRemovable(deliverWorld({ design: designFiles(delivery), remotes: { [REMOTE]: {}, [OTHER]: {} } }), 1, 2);
  await assert.rejects(deliver(both, 'ui', 'documents', '--yes', '--no-pr'), (error) => {
    assert.deepEqual((error as AggregateError).errors.map((inner: Error) => inner.message), ['cannot remove clone 1', 'cannot remove clone 2']);
    return true;
  });
  // an error of the work still stops at once, and comes first
  const failed = notRemovable(deliverWorld({ design: designFiles(delivery), remotes: { [OTHER]: {} } }), 1);
  await assert.rejects(deliver(failed, 'ui', 'documents', '--yes', '--no-pr'), (error) => {
    assert.deepEqual((error as AggregateError).errors.map((inner: Error & { code?: string }) => inner.code ?? inner.message), ['delivery-git-failed', 'cannot remove clone 1']);
    return true;
  });
  assert.equal(failed.tempFolders.made.length, 1);
});

// the developers' repository where a folder of the part is listed and cannot be reached: a file (what git writes for a link on
// Windows), or a link that leads outside or nowhere (listed as a file, nothing there for `kind`)
const unreachableWorld = (path: string, isLink: boolean) => {
  const w = deliverWorld({ remotes: { [REMOTE]: { [path]: '../../elsewhere' } } });
  if (isLink) {
    const make = w.tempFolders.make.bind(w.tempFolders);
    w.tempFolders.make = async (prefix) => {
      const folder = await make(prefix);
      const kind = folder.files.kind.bind(folder.files);
      folder.files.kind = async (asked) => (asked === path ? null : kind(asked));
      return folder;
    };
  }
  return w;
};

test('a folder of the part that is listed and cannot be reached stops deliver and pull: nothing here changes (DT-39)', async () => {
  const shapes: [string, boolean][] = [['design/content/ui', true], ['design/content/ui', false], ['design/content', true], ['design', false]];
  for (const [path, isLink] of shapes) {
    for (const args of [['pull', 'ui', '--yes'], ['pull', 'ui', '--dry-run'], ['ui', '--yes'], ['ui', '--dry-run']]) {
      const w = unreachableWorld(path, isLink);
      const before = w.design.paths();
      const message = `ui: ${path} in the developers' repository is not a folder that can be reached (a link that leads outside it or nowhere, or a file): put a folder there, or remove it`;
      await refusedLater(() => deliver(w, ...args), 'delivery-part-unreachable', message, { part: 'ui', path });
      assert.deepEqual([path, args, w.design.paths(), w.design.writes], [path, args, before, []]);
      assert.deepEqual(gitCalls(w).map((call) => call.split(' ')[0]), ['clone']);
    }
  }
});

test('a folder of the part that the developers do not have is an empty part, as in 0.1.x', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: { 'design/readme.md': 'x' } } });
  await deliver(w, 'pull', 'ui', '--yes');
  assert.deepEqual(w.design.paths().filter((path) => path.startsWith('ui/')), []);
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for ui…`,
    `ui: 5 file(s) differ from the developers' version, 3 of them to be deleted here:\n  ${TARGET('ui/pages/home/page.md')} (to be deleted)\n  ${TARGET('ui/screenshots/home.png')} (to be deleted)\n  ${TARGET('ui/tokens/tokens.css')} (to be deleted)\n  ${TARGET('design.json')}\n  ${TARGET('comments.json')}`,
    'ui: the developers\' repository has no file in design/content/ui: the pull empties this part here. If that is not expected, check "delivery" in design.json.',
    'ui: pulled. Look at the change (git diff), run npm run check, and commit it here.',
  ]);
});

// the developers no longer have one page: a pull would really delete it here
const withoutThePage = () => {
  const { [TARGET('ui/pages/home/page.md')]: _page, ...theirs } = UI_FILES;
  return theirs;
};
const ONE_DELETION = [
  `Reading ${REMOTE} (main) for ui…`,
  `ui: 1 file(s) differ from the developers' version, 1 of them to be deleted here:\n  ${TARGET('ui/pages/home/page.md')} (to be deleted)`,
];
const QUESTION_WITH_ONE = "Replace them here with the developers' version, and delete 1 file(s) here?";

test('a pull that deletes says so in a dry run, before a no and without a terminal, and deletes nothing', async () => {
  const remotes = { [REMOTE]: withoutThePage() };
  const dry = deliverWorld({ remotes });
  await deliver(dry, 'pull', 'ui', '--dry-run');
  assert.deepEqual(dry.output.lines, [...ONE_DELETION, 'Dry run: nothing changed here.']);
  const no = deliverWorld({ remotes, interactive: true, answers: ['n'] });
  await refusedLater(() => deliver(no, 'pull', 'ui'), 'delivery-stopped-pull', 'stopped: nothing changed here.');
  assert.deepEqual([no.output.lines, no.prompt.questions], [ONE_DELETION, [`${QUESTION_WITH_ONE} [y/N] `]]);
  const quiet = deliverWorld({ remotes });
  await refusedLater(() => deliver(quiet, 'pull', 'ui'), 'delivery-needs-yes', `${QUESTION_WITH_ONE}\nRun again with --yes to go on (an agent asks the owner first).`, { question: QUESTION_WITH_ONE });
  assert.deepEqual(quiet.output.lines, ONE_DELETION);
  for (const w of [dry, no, quiet]) assert.deepEqual([w.design.writes, w.design.text('ui/pages/home/page.md')], [[], '# Home\n']);
});

// the removals and the writes of files in the design, in the order they happen (the removals also in `events`)
const recordChanges = (w: DeliverWorld) => {
  const changes: string[] = [];
  const [remove, write] = [w.design.removeFile.bind(w.design), w.design.writeBytes.bind(w.design)];
  w.design.removeFile = (path) => {
    changes.push(`remove:${path}`);
    w.events.push(`remove:${path}`);
    return remove(path);
  };
  w.design.writeBytes = (path, bytes) => {
    changes.push(`write:${path}`);
    return write(path, bytes);
  };
  return changes;
};

test('under --yes the deletion is said before it is done, and nothing is asked', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: withoutThePage() } });
  recordChanges(w);
  await deliver(w, 'pull', 'ui', '--yes');
  assert.deepEqual(w.output.lines, [...ONE_DELETION, 'ui: pulled. Look at the change (git diff), run npm run check, and commit it here.']);
  assert.deepEqual(w.events.filter((event) => event === 'say' || event === 'ask' || event.startsWith('remove:')), ['say', 'say', 'remove:ui/pages/home/page.md', 'say']);
});

test('a pull deletes before it writes, so that a file renamed by its letter case only is not lost', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: { ...withoutThePage(), [TARGET('ui/pages/home/Page.md')]: '# Home\n' } } });
  const changes = recordChanges(w);
  await deliver(w, 'pull', 'ui', '--yes');
  assert.deepEqual(changes, ['remove:ui/pages/home/page.md', 'write:ui/pages/home/Page.md']);
});

test('a pull of the toolkit marks and removes the file of an owned folder, never a root file of the package', async () => {
  const theirs = { 'design/toolkit/lib/runtime.js': '// runtime 2\n', 'design/.agents/skills/design-toolkit/SKILL.md': 'skill\n', 'design/package.json': '{"name":"dezaign-toolkit"}\n', 'design/README.md': '# Toolkit\n', 'design/README.fr.md': '# Boîte\n' };
  const w = deliverWorld({ remotes: { [REMOTE]: theirs } });
  await deliver(w, 'pull', 'toolkit', '--yes');
  assert.deepEqual(w.output.lines, [
    `Reading ${REMOTE} (main) for toolkit…`,
    `toolkit: 2 file(s) differ from the developers' version, 1 of them to be deleted here:\n  design/toolkit/tools/a.mjs (to be deleted)\n  design/LICENSE`,
    'toolkit: pulled. Look at the change (git diff), run npm run check, and commit it here.',
  ]);
  assert.deepEqual([w.toolkitPackage.files.has('toolkit/tools/a.mjs'), w.toolkitPackage.text('LICENSE')], [false, 'MIT\n']);
  assert.deepEqual([await w.toolkitPackage.kind('toolkit/tools'), await w.toolkitPackage.kind('toolkit')], [null, 'folder']);
});

// a design with these documents, and developers who have those (`documents` is design/content/documents there)
const documentsWorld = (ours: Record<string, string>, theirs: Record<string, string>) => {
  const { 'documents/readme.md': _readme, ...rest } = designFiles();
  return deliverWorld({
    design: { ...rest, ...Object.fromEntries(Object.entries(ours).map(([path, text]) => [`documents/${path}`, text])) },
    remotes: { [REMOTE]: { 'README.md': 'devs\n', ...Object.fromEntries(Object.entries(theirs).map(([path, text]) => [TARGET(`documents/${path}`), text])) } },
  });
};
const documentsOf = (w: DeliverWorld) => w.design.paths().filter((path) => path.startsWith('documents/'));
const PULLED_DOCUMENTS = 'documents: pulled. Look at the change (git diff), run npm run check, and commit it here.';

test('a folder here that is a file there is replaced by it, and the next pull finds the same', async () => {
  const w = documentsWorld({ 'notes/sub/a.md': 'a\n', 'old.md': 'old\n', 'z.md': 'z\n' }, { notes: 'file\n', 'z.md': 'Z\n' });
  await deliver(w, 'pull', 'documents', '--yes');
  assert.equal(w.output.lines.at(-1), PULLED_DOCUMENTS);
  assert.deepEqual([documentsOf(w), w.design.text('documents/notes'), w.design.text('documents/z.md')], [['documents/notes', 'documents/z.md'], 'file\n', 'Z\n']);
  await deliver(w, 'pull', 'documents');
  assert.equal(w.output.lines.at(-1), "documents: already the same as the developers' version.");
});

test('a folder already empty gives way to their file, and the empty folders of the person elsewhere stay', async () => {
  const w = documentsWorld({ 'z.md': 'z\n' }, { notes: 'file\n', 'z.md': 'z\n' });
  await w.design.makeFolder('documents/notes/empty');
  await w.design.makeFolder('documents/mine');
  await deliver(w, 'pull', 'documents', '--yes');
  assert.deepEqual([w.design.text('documents/notes'), await w.design.kind('documents/mine')], ['file\n', 'folder']);
});

test('a folder that holds what the pull does not delete is refused before anything is asked or removed, in a dry run too', async () => {
  const temporary = '.a.01234567-89ab-cdef-0123-456789abcdef.tmp';
  for (const [kept, shown] of [[temporary, temporary], ['.git/config', '.git']]) {
    for (const args of [['--yes'], ['--dry-run']]) {
      const w = documentsWorld({ 'notes/a.md': 'a\n', [`notes/${kept}`]: 'x', 'old.md': 'old\n' }, { notes: 'file\n' });
      const before = documentsOf(w);
      await refusedLater(() => deliver(w, 'pull', 'documents', ...args), 'delivery-folder-in-the-way', `documents: ${TARGET('documents/notes')} is a file in the developers' repository and a folder here that holds what the pull does not delete (${TARGET(`documents/notes/${shown}`)}): move it away, then pull again.`, { part: 'documents', target: TARGET('documents/notes'), kept: [TARGET(`documents/notes/${shown}`)] });
      assert.deepEqual([documentsOf(w), w.design.writes], [before, []]);
    }
  }
});

test('an emptied part keeps its own folder and loses the folders emptied below it', async () => {
  const w = documentsWorld({ 'sub/deep/a.md': 'a\n' }, {});
  await deliver(w, 'pull', 'documents', '--yes');
  assert.deepEqual([await w.design.kind('documents'), await w.design.kind('documents/sub')], ['folder', null]);
});

test('a delivery replaces their folder by our file', async () => {
  const w = documentsWorld({ notes: 'file\n' }, { 'notes/a.md': 'a\n' });
  await deliver(w, 'documents', '--yes', '--no-pr');
  assert.deepEqual(w.commits[0]!.clone.filter((path) => path.startsWith(TARGET('documents/'))), [TARGET('documents/notes')]);
});

test('the pruning removes only empty folders: a file the same on both sides, an empty folder of the person and a file not delivered stay', async () => {
  const temporary = 'temp/.a.01234567-89ab-cdef-0123-456789abcdef.tmp';
  const same = { 'sub/keep.md': 'keep\n', 'sub/deep/keep.md': 'deep\n' };
  const w = documentsWorld({ ...same, 'sub/deep/gone.md': 'g\n', 'other/gone.md': 'g\n', 'temp/gone.md': 'g\n', [temporary]: 'x' }, same);
  await w.design.makeFolder('documents/other/mine');
  await deliver(w, 'pull', 'documents', '--yes');
  assert.deepEqual(documentsOf(w), ['documents/sub/deep/keep.md', 'documents/sub/keep.md', `documents/${temporary}`]);
  assert.deepEqual([w.design.text('documents/sub/keep.md'), w.design.text('documents/sub/deep/keep.md'), await w.design.kind('documents/other/mine')], ['keep\n', 'deep\n', 'folder']);
});

// every folder removal of the design fails as when another program is in the folder
const busyFolders = (w: DeliverWorld) => {
  const failure = Object.assign(new Error('EBUSY: resource busy or locked, rmdir'), { code: 'EBUSY' });
  w.design.removeFolder = async () => {
    throw failure;
  };
  return failure;
};
const STOPPED = 'documents: the pull stopped before its end: some files may already be deleted or replaced here. Run it again once the cause is fixed.';

test('an emptied folder that cannot be removed stays, and the pull goes on to its end', async () => {
  const w = documentsWorld({ 'g/gone.md': 'g\n', 'h.md': 'h\n', 'm.md': 'm\n' }, { 'm.md': 'M\n' });
  busyFolders(w);
  await deliver(w, 'pull', 'documents', '--yes');
  assert.equal(w.output.lines.at(-1), PULLED_DOCUMENTS);
  assert.deepEqual([documentsOf(w), w.design.text('documents/m.md'), await w.design.kind('documents/g'), w.design.files.has('.delivery/documents.json')], [['documents/m.md'], 'M\n', 'folder', true]);
});

test('a defect of a folder removal while pruning is not taken for a busy folder: it stops the pull', async () => {
  const w = documentsWorld({ 'g/gone.md': 'g\n' }, {});
  const failure = new TypeError('not a function');
  w.design.removeFolder = async () => {
    throw failure;
  };
  await assert.rejects(() => deliver(w, 'pull', 'documents', '--yes'), (error) => error === failure);
  assert.deepEqual([w.output.lines.at(-1), w.design.files.has('.delivery/documents.json')], [STOPPED, false]);
});

test('a folder that cannot be removed where their file goes stops the pull with its own error', async () => {
  const w = documentsWorld({ 'z.md': 'z\n' }, { notes: 'file\n', 'z.md': 'z\n' });
  await w.design.makeFolder('documents/notes');
  const failure = busyFolders(w);
  await assert.rejects(() => deliver(w, 'pull', 'documents', '--yes'), (error) => error === failure);
  assert.deepEqual([w.output.lines.at(-1), w.design.files.has('.delivery/documents.json')], [STOPPED, false]);
});

test('a file that arrives in the folder after the first check is not removed with it', async () => {
  const w = documentsWorld({ 'notes/a.md': 'a\n' }, { notes: 'file\n' });
  const remove = w.design.removeFile.bind(w.design);
  w.design.removeFile = async (path) => {
    await w.design.write('documents/notes/new.md', 'new\n');
    return remove(path);
  };
  const kept = TARGET('documents/notes/new.md');
  await refusedLater(() => deliver(w, 'pull', 'documents', '--yes'), 'delivery-folder-in-the-way', `documents: ${TARGET('documents/notes')} is a file in the developers' repository and a folder here that holds what the pull does not delete (${kept}): move it away, then pull again.`, { part: 'documents', target: TARGET('documents/notes'), kept: [kept] });
  assert.deepEqual([w.design.text('documents/notes/new.md'), w.output.lines.at(-1), w.design.files.has('.delivery/documents.json')], ['new\n', STOPPED, false]);
});

test('a pull that fails while it changes the files says so, throws the same error and records nothing', async () => {
  const w = documentsWorld({ 'gone.md': 'gone\n' }, { 'a.md': 'a\n', 'm.md': 'm\n' });
  const failure = new Error('EPERM');
  const write = w.design.writeBytes.bind(w.design);
  w.design.writeBytes = async (path, bytes) => {
    if (path === 'documents/m.md') throw failure;
    return write(path, bytes);
  };
  await assert.rejects(() => deliver(w, 'pull', 'documents', '--yes'), (error) => error === failure);
  assert.equal(w.output.lines.at(-1), STOPPED);
  assert.deepEqual([documentsOf(w), w.design.files.has('.delivery/documents.json')], [['documents/a.md'], false]);
});

// the clone on a system that takes no account of letter case: each name of a path is looked up whatever its case
const caseless = (w: DeliverWorld) => {
  const make = w.tempFolders.make.bind(w.tempFolders);
  w.tempFolders.make = async (prefix) => {
    const folder = await make(prefix);
    const { files } = folder;
    const [kind, list] = [files.kind.bind(files), files.list.bind(files)];
    const actual = async (path: string) => {
      let found = '';
      for (const name of path ? path.split('/') : []) {
        const entry = (await list(found)).find((listed) => listed.name.toLowerCase() === name.toLowerCase());
        found = found ? `${found}/${entry?.name ?? name}` : entry?.name ?? name;
      }
      return found;
    };
    files.kind = async (path) => kind(await actual(path));
    files.list = async (path) => list(await actual(path));
    return folder;
  };
  return w;
};

test('a link or a file whose name differs in letter case only is refused too, on the folder of the part or above it (DT-39)', async () => {
  // [what the developers have, what is a link there, the folder refused]
  const shapes: [string, boolean, string][] = [
    ['design/content/UI', true, 'design/content/ui'],
    ['design/content/Ui', false, 'design/content/ui'],
    ['design/Content', true, 'design/content'],
    ['Design', false, 'design'],
  ];
  for (const [there, isLink, path] of shapes) {
    for (const args of [['pull', 'ui', '--yes'], ['ui', '--yes']]) {
      const w = unreachableWorld(there, isLink);
      const before = w.design.paths();
      await assert.rejects(deliver(w, ...args), { code: 'delivery-part-unreachable', params: { part: 'ui', path } });
      assert.deepEqual([there, args, w.design.paths(), w.design.writes], [there, args, before, []]);
    }
  }
});

test('a real folder of another letter case is absent where the case counts, and followed where it does not (DT-39)', async () => {
  const counted = deliverWorld({ remotes: { [REMOTE]: { 'design/Content/readme.md': 'x' } } });
  await deliver(counted, 'ui', '--yes', '--no-pr');
  assert.equal(counted.commits.length, 1);
  const ignored = caseless(deliverWorld({ remotes: { [REMOTE]: { 'design/Content/ui': '../../elsewhere' } } }));
  await assert.rejects(deliver(ignored, 'pull', 'ui', '--yes'), { code: 'delivery-part-unreachable', params: { part: 'ui', path: 'design/content/ui' } });
});

const deliverWithNpm = (w: DeliverWorld, npm: DeliveryInput['npm'], ...args: string[]) => useCaseFor(w, args).execute({ args, packaged: false, npm });
const npmDryRun = (nothing: string, action: string) => `Dry run (npm's dry-run option is on): ${nothing}. To ${action}: run it again with npm's --no-dry-run option (before the command name with npx)`;

// design.json is damaged: reading it first would stop with file-not-json instead (CR-17)
test('deliver and pull refuse an unknown option before design.json is read, and nothing is checked, cloned or written', async () => {
  for (const args of [['ui', '--dryrun'], ['pull', 'ui', '--dryrun']]) {
    const w = deliverWorld({ design: { ...designFiles(), 'design.json': '{x' } });
    await refusedLater(() => deliver(w, ...args), 'unknown-argument', 'unknown argument "--dryrun" (options: --dry-run, --yes, --no-pr, --message <text>)', { arg: '--dryrun' });
    assert.deepEqual([w.events, w.design.reads, w.design.writes, w.tempFolders.made], [[], [], [], []]);
  }
});

test('npm\'s dry run: deliver commits, pushes and writes nothing, and its last line says where the dry run came from', async () => {
  const w = deliverWorld();
  assert.deepEqual(await deliverWithNpm(w, { dryRun: 'true' }, 'ui', '--yes'), { branches: [] });
  assert.equal(w.output.lines.at(-1), npmDryRun('nothing was sent', 'deliver'));
  assert.deepEqual([gitCalls(w).filter((call) => /^(commit|push)/.test(call)), w.design.writes], [[], []]);
});

test('npm\'s dry run: pull changes nothing here, and its last line says where the dry run came from', async () => {
  const w = deliverWorld({ remotes: { [REMOTE]: { [TARGET('ui/pages/home/page.md')]: '# Theirs\n' } } });
  await deliverWithNpm(w, { dryRun: 'true' }, 'pull', 'ui', '--yes');
  assert.equal(w.output.lines.at(-1), npmDryRun('nothing changed here', 'pull'));
  assert.deepEqual([w.design.writes, w.design.text('ui/pages/home/page.md')], [[], '# Home\n']);
});

test('npm\'s no-pr option (an empty npm_config_pr) sends the branch and runs no gh', async () => {
  const w = deliverWorld({ origin: 'https://github.com/devs/app.git' });
  const result = await deliverWithNpm(w, { pr: '' }, 'ui', '--yes');
  assert.equal(result.branches.length, 1);
  assert.deepEqual([gitCalls(w).filter((call) => call.startsWith('push')).length, w.runner.calls.filter((call) => call.command === 'gh')], [1, []]);
  assert.equal(w.output.lines.at(-1), `Branch ${result.branches[0]} sent to ${REMOTE} (no pull request, as asked).`);
});

test('a dry run of a pull with nothing to change writes no baseline', async () => {
  const same = { [REMOTE]: { [TARGET('ui/pages/home/page.md')]: '# Home\n', [TARGET('ui/screenshots/home.png')]: BINARY, [TARGET('ui/tokens/tokens.css')]: ':root { --a: 1px; }\n', [TARGET('design.json')]: designJson(), [TARGET('comments.json')]: '{\n  "comments": []\n}\n' } };
  for (const [args, npm, last] of [[['--dry-run'], undefined, 'Dry run: nothing changed here.'], [[], { dryRun: 'true' }, npmDryRun('nothing changed here', 'pull')]] satisfies [string[], DeliveryInput['npm'], string][]) {
    const w = deliverWorld({ remotes: same });
    await deliverWithNpm(w, npm, 'pull', 'ui', ...args);
    assert.deepEqual(w.output.lines.slice(1), ["ui: already the same as the developers' version.", last]);
    assert.deepEqual(w.design.writes, []);
  }
});

// -- the baselines an earlier version wrote with the credentials of the repository address
const SECRET = 'https://ana:s3cr3t@git.example.test/devs/app.git';
const keptText = (repository: string) => `${JSON.stringify({ repository, base: 'main', branch: null, updated: '2030-01-02T00:00:00.000Z', before: {}, delivered: {} }, null, 2)}\n`;
const removed = (part: string) => `${part}: the user name, password or token of the repository address was removed from .delivery/${part}.json. If a password or token was there and the file was ever committed, revoke it: git's history still holds it.`;
const oldWorld = (kept: Record<string, string | Uint8Array>, options: DeliverWorldOptions = {}) => deliverWorld({ design: { ...designFiles(), ...kept }, remotes: { [REMOTE]: {} }, ...options });

test('an old baseline is cleaned even when the delivery waits for its merge: the rest of the file is as it was, the line is said first, no branch is sent', async () => {
  const first = deliverWorld({ remotes: { [REMOTE]: {} } });
  await deliver(first, 'ui', '--yes', '--no-pr');
  const clean = first.design.text('.delivery/ui.json')!;
  const old = clean.replace(REMOTE, SECRET);
  assert.equal(old.includes('s3cr3t'), true); // the fixture holds the credentials
  const waiting = deliverWorld({ design: { ...Object.fromEntries(first.design.files), '.delivery/ui.json': old }, remotes: { [REMOTE]: {} } });
  assert.deepEqual(await deliver(waiting, 'ui', '--yes'), { branches: [] });
  assert.equal(waiting.design.text('.delivery/ui.json'), clean);
  assert.deepEqual(waiting.output.lines, [removed('ui'), `Reading ${REMOTE} (main) for ui…`, `ui: already delivered (branch design/ui-${STAMP}), waiting for its merge.`]);
  assert.deepEqual(gitCalls(waiting).map((call) => call.split(' ')[0]), ['clone']);
});

test('an old baseline is cleaned when there is nothing to deliver, and when it is the one of a part that is not asked', async () => {
  const merged = oldWorld({ '.delivery/ui.json': keptText(SECRET) }, { remotes: { [REMOTE]: { ...UI_FILES, [TARGET('design.json')]: designJson() } }, interactive: true });
  // their copy is the one this repository delivered
  const kept: Baseline = JSON.parse(merged.design.text('.delivery/ui.json')!);
  kept.delivered = hashes({ ...UI_FILES, [TARGET('design.json')]: designJson() });
  await merged.design.write('.delivery/ui.json', `${JSON.stringify(kept, null, 2)}\n`);
  await deliver(merged, 'ui', '--yes');
  assert.deepEqual(merged.output.lines, [removed('ui'), `Reading ${REMOTE} (main) for ui…`, 'ui: 0 added, 0 changed, 0 removed', 'Nothing to deliver: the developers already have this version.']);
  assert.equal(merged.design.text('.delivery/ui.json')!.includes('s3cr3t'), false);
  const other = oldWorld({ '.delivery/documents.json': keptText(SECRET) });
  await deliver(other, 'ui', '--yes', '--no-pr');
  assert.equal(other.design.text('.delivery/documents.json'), keptText(REMOTE));
  assert.deepEqual(other.output.lines.slice(0, 2), [removed('documents'), `Reading ${REMOTE} (main) for ui…`]);
});

test('each old baseline is written once and said once, in the order of the parts, before the check; a clean one is not written', async () => {
  const w = oldWorld({ '.delivery/toolkit.json': keptText(SECRET), '.delivery/ui.json': keptText(SECRET), '.delivery/documents.json': keptText(REMOTE) }, { check: { passed: false, output: 'error a.json: broken' } });
  await assert.rejects(() => deliver(w, 'ui'), { code: 'delivery-check-failed' });
  assert.deepEqual(w.events, ['write:.delivery/ui.json', 'say', 'write:.delivery/toolkit.json', 'say', 'check']);
  assert.deepEqual(w.output.lines, [removed('ui'), removed('toolkit')]);
  assert.deepEqual([w.design.text('.delivery/ui.json'), w.design.text('.delivery/toolkit.json')], [keptText(REMOTE), keptText(REMOTE)]);
});

test('a pull cleans the old baseline of a part it does not pull', async () => {
  const w = oldWorld({ '.delivery/documents.json': keptText(SECRET) }, { remotes: { [REMOTE]: { [TARGET('ui/pages/home/page.md')]: '# Theirs\n' } } });
  await deliver(w, 'pull', 'ui', '--yes');
  assert.equal(w.design.text('.delivery/documents.json'), keptText(REMOTE));
  assert.equal(w.output.lines[0], removed('documents'));
});

test('a dry run of deliver and of pull leaves an old baseline as it is and says nothing of it', async () => {
  for (const [args, npm] of [[['ui', '--dry-run'], undefined], [['ui'], { dryRun: 'true' }], [['pull', 'ui', '--dry-run'], undefined], [['pull', 'ui'], { dryRun: 'true' }]] satisfies [string[], DeliveryInput['npm']][]) {
    const w = oldWorld({ '.delivery/documents.json': keptText(SECRET) });
    await deliverWithNpm(w, npm, ...args);
    assert.deepEqual([w.design.writes, w.design.text('.delivery/documents.json'), w.output.lines.includes(removed('documents'))], [[], keptText(SECRET), false], args.join(' '));
  }
});

test('an old baseline that is not UTF-8 stops the run before anything is written or cloned, another old one included', async () => {
  const latin1 = Uint8Array.from(Buffer.from(keptText(SECRET).replace('"main"', '"mé"'), 'latin1'));
  // the part that holds it asked or not
  for (const args of [['documents'], ['pull', 'documents'], ['ui'], ['pull', 'ui']]) {
    // ui comes first in the parts: it is not written although it could be
    const w = oldWorld({ '.delivery/ui.json': keptText(SECRET), '.delivery/documents.json': latin1 });
    await assert.rejects(() => deliver(w, ...args), { code: 'file-not-utf8' });
    assert.deepEqual([w.design.writes, w.design.text('.delivery/ui.json'), w.design.files.get('.delivery/documents.json'), w.tempFolders.made], [[], keptText(SECRET), latin1, []], args.join(' '));
  }
});

test('a refused request reads and writes no baseline', async () => {
  const w = oldWorld({ '.delivery/ui.json': keptText(SECRET) });
  await assert.rejects(() => deliver(w, 'zap'), { code: 'delivery-unknown-part' });
  const none = deliverWorld({ design: { ...designFiles(null), '.delivery/ui.json': keptText(SECRET) } });
  await assert.rejects(() => deliver(none, 'ui'), { code: 'delivery-config' });
  assert.deepEqual([w.design.reads, w.design.writes, none.design.reads, none.design.writes], [['design.json'], [], ['design.json'], []]);
  // a part with nothing here is refused before any record is touched
  const { 'documents/readme.md': _readme, ...withoutDocuments } = designFiles();
  for (const args of [['documents'], ['pull', 'documents']]) {
    const absent = deliverWorld({ design: { ...withoutDocuments, '.delivery/ui.json': keptText(SECRET) } });
    await assert.rejects(() => deliver(absent, ...args), { code: 'delivery-no-local-part' });
    assert.deepEqual([absent.design.writes, absent.design.text('.delivery/ui.json')], [[], keptText(SECRET)], args.join(' '));
  }
});

test('a record that is not UTF-8 and holds no credential stops nothing and is left as it is', async () => {
  const latin1 = Uint8Array.from(Buffer.from(keptText(REMOTE).replace('"main"', '"mé"'), 'latin1'));
  for (const args of [['ui', '--yes', '--no-pr'], ['pull', 'ui', '--yes']]) {
    const w = oldWorld({ '.delivery/documents.json': latin1 }, { remotes: { [REMOTE]: { [TARGET('ui/pages/home/page.md')]: '# Theirs\n' } }, interactive: true, answers: ['y'] });
    if (args[0] === 'ui') w.design.files.set('.delivery/ui.json', Buffer.from(`${JSON.stringify({ delivered: hashes({ [TARGET('ui/pages/home/page.md')]: '# Theirs\n' }) })}\n`));
    await deliver(w, ...args);
    assert.deepEqual([w.design.files.get('.delivery/documents.json'), w.design.writes.includes('.delivery/documents.json'), w.output.lines.includes(removed('documents'))], [latin1, false, false], args.join(' '));
  }
});

const systemError = (code: string) => Object.assign(new Error(`${code}: refused`), { code });
const refusing = (w: DeliverWorld, method: 'read' | 'write', path: string, error: Error) => {
  const real = w.design[method].bind(w.design) as (path: string, ...rest: string[]) => Promise<unknown>;
  // one signature for the two methods: which one is replaced is chosen at run time
  (w.design as Record<typeof method, typeof real>)[method] = async (asked, ...rest) => {
    if (asked === path) throw error;
    return real(asked, ...rest);
  };
  return w;
};

test('the record of a part not asked that the system refuses is said and does not stop a delivery nor a pull; the other records are cleaned', async () => {
  const kept = { '.delivery/documents.json': keptText(SECRET), '.delivery/toolkit.json': keptText(SECRET) };
  const refusals: ['read' | 'write', string, string][] = [
    ['write', 'EPERM', 'documents: .delivery/documents.json still holds the user name, password or token of the repository address and could not be written (EPERM): remove it by hand.'],
    ['read', 'EACCES', 'documents: .delivery/documents.json could not be read (EACCES), so it was not checked for a user name, password or token of the repository address.'],
  ];
  for (const [method, code, line] of refusals) {
    for (const [args, branches] of [[['ui', '--yes', '--no-pr'], 1], [['pull', 'ui', '--yes'], 0]] satisfies [string[], number][]) {
      const w = refusing(oldWorld(kept, { remotes: { [REMOTE]: { [TARGET('ui/pages/home/page.md')]: '# Theirs\n' } }, interactive: true, answers: ['y'] }), method, '.delivery/documents.json', systemError(code));
      if (args[0] === 'ui') await w.design.write('.delivery/ui.json', `${JSON.stringify({ delivered: hashes({ [TARGET('ui/pages/home/page.md')]: '# Theirs\n' }) })}\n`);
      assert.equal((await deliver(w, ...args)).branches.length, branches, args.join(' '));
      assert.deepEqual(w.output.lines.slice(0, 2), [line, removed('toolkit')], args.join(' '));
      assert.equal(w.design.text('.delivery/toolkit.json'), keptText(REMOTE));
    }
  }
});

test('the record of an asked part that the system refuses stops a delivery and a pull before the clone, and a defect is never swallowed', async () => {
  for (const method of ['read', 'write'] as const) {
    for (const args of [['documents', '--yes', '--no-pr'], ['pull', 'documents', '--yes']]) {
      const asked = refusing(oldWorld({ '.delivery/documents.json': keptText(SECRET) }), method, '.delivery/documents.json', systemError('EPERM'));
      await assert.rejects(() => deliver(asked, ...args), { code: 'EPERM' });
      assert.deepEqual([asked.tempFolders.made, asked.output.lines], [[], []], `${method} ${args.join(' ')}`);
    }
    const defect = refusing(oldWorld({ '.delivery/documents.json': keptText(SECRET) }), method, '.delivery/documents.json', new TypeError('a defect'));
    await assert.rejects(() => deliver(defect, 'ui', '--yes', '--no-pr'), { name: 'TypeError', message: 'a defect' });
  }
});

test('a record that is not JSON stops the delivery without quoting it, and is left as it is', async () => {
  const cut = `{\n  "repository": "${SECRET}`;
  const quoted = keptText(SECRET).replace('s3cr3t', 's3"cr3t');
  for (const text of [cut, quoted]) {
    for (const args of [['ui', '--yes', '--no-pr'], ['ui', '--dry-run']]) {
      const w = oldWorld({ '.delivery/ui.json': text });
      await assert.rejects(() => deliver(w, ...args), (error) => {
        assert.deepEqual([(error as DesignError).code, (error as DesignError).message, (error as DesignError).params, ((error as DesignError).cause as Error).name], ['delivery-baseline-damaged', '.delivery/ui.json is not valid JSON: restore it from git, or remove it. It may hold a user name, password or token of the repository address.', { part: 'ui' }, 'SyntaxError']);
        return true;
      });
      assert.deepEqual([w.design.writes, w.design.text('.delivery/ui.json')], [[], text], args.join(' '));
    }
  }
});

test('the password of an ssh address that git repeats without its scheme is left out of a failed clone and a failed push', async () => {
  const ssh = 'ssh://ana:s3cr%23t@git.example.test/devs/app.git';
  const delivery = { repository: ssh, base: 'main', folder: 'design' };
  const refusal = 'ana:s3cr#t@git.example.test: Permission denied (publickey).\n';
  for (const verb of ['clone', 'push']) {
    const w = deliverWorld({ design: designFiles(delivery), remotes: { [ssh]: {} }, git: (call) => (call.args[0] === verb ? { status: 128, stderr: refusal } : undefined) });
    await assert.rejects(() => deliver(w, 'documents', '--yes', '--no-pr'), (error) => {
      assert.deepEqual([(error as DesignError).code, (error as DesignError).params.output, (error as DesignError).message.split('\n').slice(1)], ['delivery-git-failed', 'git.example.test: Permission denied (publickey).\n', ['git.example.test: Permission denied (publickey).', '']]);
      return true;
    });
  }
});

// -- a credential written in design.json: the ui part sends that file, so it is refused (DT-112)
const delivering = (repository: string, more: object = {}) => ({ repository, base: 'main', folder: 'design', ...more });
const refusal = (keys: string) => `ui: this part sends design.json, where ${keys} holds a password, a token or a user name that may be one: nothing was sent. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials, then deliver again. The other parts can be delivered without ui. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.`;
const untouched = (w: DeliverWorld) => [w.events, w.output.lines, w.design.writes, w.tempFolders.made, w.runner.calls];
const NOTHING_DONE = [[], [], [], [], []];
const assertRefused = async (w: DeliverWorld, action: () => unknown, keys: string[], shown: string) => {
  await refusedLater(action, 'delivery-credential-in-design', refusal(shown), { keys });
  assert.deepEqual(untouched(w), NOTHING_DONE);
};

test('a password in design.json refuses the ui part, whatever the options and the parts asked with it: nothing is checked, asked, cloned or written', async () => {
  const cases = [[['ui']], [['ui', 'documents']], [['documents', 'ui']], [['all']], [['ui', '--yes']], [['ui', '--no-pr']], [['ui', '--dry-run']], [['ui'], { dryRun: 'true' }]] satisfies [string[], DeliveryInput['npm']?][];
  for (const [args, npm] of cases) {
    const w = deliverWorld({ design: designFiles(delivering(SECRET)), remotes: { [SECRET]: {} } });
    await assertRefused(w, () => deliverWithNpm(w, npm, ...args), ['delivery.repository'], '"delivery.repository"');
  }
});

test('a user name alone in an http address refuses the ui part too: it may be a token', async () => {
  for (const repository of ['https://s3cr3t@git.example.test/devs/app.git', 'http://s3cr3t@git.example.test/devs/app.git']) {
    const w = deliverWorld({ design: designFiles(delivering(repository)), remotes: { [repository]: {} } });
    await assertRefused(w, () => deliver(w, 'ui', '--yes'), ['delivery.repository'], '"delivery.repository"');
  }
});

test('every address of "delivery" counts, those of the parts not asked too: the keys of the passwords are said first, then those of the names', async () => {
  const other = deliverWorld({ design: designFiles(delivering(REMOTE, { parts: { documents: { repository: SECRET } } })) });
  await assertRefused(other, () => deliver(other, 'ui'), ['delivery.parts.documents.repository'], '"delivery.parts.documents.repository"');
  const both = deliverWorld({ design: designFiles(delivering('https://s3cr3t@git.example.test/a.git', { parts: { documents: { repository: SECRET } } })) });
  await assertRefused(both, () => deliver(both, 'ui'), ['delivery.parts.documents.repository', 'delivery.repository'], '"delivery.parts.documents.repository", "delivery.repository"');
});

test('neither the message nor the params show a key that holds a credential, nor a control character of a key', async () => {
  const named = deliverWorld({ design: designFiles(delivering(REMOTE, { parts: { [SECRET]: {} } })) });
  await assertRefused(named, () => deliver(named, 'ui'), ['delivery.parts.<key with a credential>'], '"delivery.parts.<key with a credential>"');
  const control = deliverWorld({ design: designFiles(delivering(REMOTE, { parts: { 'a\u001bb': { repository: SECRET } } })) });
  await assertRefused(control, () => deliver(control, 'ui'), ['delivery.parts.a\\u001bb.repository'], '"delivery.parts.a\\u001bb.repository"');
});

test('a part that does not send design.json is delivered with a password in the address, and git receives the whole address', async () => {
  const cases = [[['documents'], {}], [['toolkit'], {}], [['all'], { features: { ui: false } }]] satisfies [string[], object][];
  for (const [args, extra] of cases) {
    const w = deliverWorld({ design: { ...designFiles(), 'design.json': designJson(delivering(SECRET), extra) }, remotes: { [SECRET]: {} } });
    assert.equal((await deliver(w, ...args, '--yes', '--no-pr')).branches.length, 1, args.join(' '));
    assert.equal(w.runner.calls[0]!.args.at(-2), SECRET, args.join(' '));
    assert.equal(w.commits[0]!.clone.includes(TARGET('design.json')), false, args.join(' '));
  }
});

test('a pull of the ui part is never refused: it sends nothing', async () => {
  const w = deliverWorld({ design: designFiles(delivering(SECRET)), remotes: { [SECRET]: { [TARGET('ui/pages/home/page.md')]: '# Theirs\n' } } });
  await deliver(w, 'pull', 'ui', '--yes');
  assert.deepEqual([w.design.text('ui/pages/home/page.md'), w.runner.calls[0]!.args.at(-2)], ['# Theirs\n', SECRET]);
});

test('an ssh address with a user name is delivered with the ui part', async () => {
  for (const repository of ['ssh://git@git.example.test/devs/app.git', 'git@git.example.test:devs/app.git']) {
    const w = deliverWorld({ design: designFiles(delivering(repository)), remotes: { [repository]: {} } });
    assert.equal((await deliver(w, 'ui', '--yes', '--no-pr')).branches.length, 1, repository);
    assert.equal(w.runner.calls[0]!.args.at(-2), repository);
  }
});

test('the refusal comes after the old records are cleaned and before the check; a dry run writes nothing', async () => {
  const design = { ...designFiles(delivering(SECRET)), '.delivery/ui.json': keptText(SECRET) };
  const check = { passed: false, output: 'error a.json: broken' };
  const real = deliverWorld({ design, check });
  await refusedLater(() => deliver(real, 'ui'), 'delivery-credential-in-design', refusal('"delivery.repository"'), { keys: ['delivery.repository'] });
  assert.deepEqual([real.events, real.output.lines, real.design.text('.delivery/ui.json')], [['write:.delivery/ui.json', 'say'], [removed('ui')], keptText(REMOTE)]);
  const dry = deliverWorld({ design, check });
  await assertRefused(dry, () => deliver(dry, 'ui', '--dry-run'), ['delivery.repository'], '"delivery.repository"');
  assert.equal(dry.design.text('.delivery/ui.json'), keptText(SECRET));
});

test('a password or a token anywhere in design.json refuses the ui part; a user name alone outside "delivery" does not (DT-112)', async () => {
  const stray = deliverWorld({ design: { ...designFiles(), 'design.json': designJson(delivering(REMOTE), { delivery_old: { repository: SECRET } }) } });
  await assertRefused(stray, () => deliver(stray, 'ui'), ['delivery_old.repository'], '"delivery_old.repository"');
  const name = deliverWorld({ design: { ...designFiles(), 'design.json': designJson(delivering(REMOTE), { homepage: 'https://ana@git.example.test/' }) } });
  assert.equal((await deliver(name, 'ui', '--yes', '--no-pr')).branches.length, 1);
});

const hiddenRefusal = "ui: this part sends design.json, where a key is written twice and a value that is not read holds a password, a token or a user name that may be one: nothing was sent. Write each key once. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials, then deliver again. The other parts can be delivered without ui. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.";
const written = (delivery: string) => `{ "name": "Shop", "pages": [], "components": [], ${delivery} }\n`;

test('a credential hidden by a key written twice refuses the ui part, without its value, and the text is read with its escapes (DT-112)', async () => {
  const cases = [
    written(`"delivery": { "repository": "${SECRET}", "repository": "${REMOTE}" }`),
    written(`"delivery": { "repository": "${SECRET}" }, "delivery": { "repository": "${REMOTE}" }`),
    written(`"delivery": { "repository": "https:\\/\\/s3cr3t\\u0040git.example.test/x", "repository": "${REMOTE}" }`),
  ];
  for (const text of cases) {
    const w = deliverWorld({ design: { ...designFiles(), 'design.json': text } });
    await refusedLater(() => deliver(w, 'ui', '--yes'), 'delivery-hidden-credential', hiddenRefusal, {});
    assert.deepEqual(untouched(w), NOTHING_DONE, text);
    assert.equal((await deliver(w, 'documents', '--yes', '--no-pr')).branches.length, 1);
  }
});

test('a folder, a path or a branch that holds a credential stops deliver and pull of any part, naming its key only (DT-112)', async () => {
  const cases = [[{ folder: SECRET }, 'delivery.folder'], [{ paths: { documents: SECRET } }, 'delivery.paths.documents'], [{ base: SECRET }, 'delivery.base'], [{ parts: { documents: { base: SECRET } } }, 'delivery.parts.documents.base']] satisfies [object, string][];
  for (const [settings, key] of cases) {
    const message = `documents: "${key}" in design.json holds a password, a token or a user name that may be one, where a folder or a branch is expected: nothing was sent or changed. Write the folder or the branch there. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.`;
    for (const args of [['documents'], ['documents', '--dry-run'], ['pull', 'documents'], ['pull', 'documents', '--dry-run']]) {
      const w = deliverWorld({ design: designFiles({ repository: REMOTE, ...settings }) });
      await refusedLater(() => deliver(w, ...args), 'delivery-credential-in-setting', message, { part: 'documents', key });
      assert.deepEqual(untouched(w), NOTHING_DONE, `${key} ${args.join(' ')}`);
    }
  }
});

// an answer of `git ls-files -z`
const listed = (...files: string[]) => ({ status: 0, stdout: files.map((file) => `design/content/${file}\0`).join('') });

// the documents (or other parts) delivered over `theirs`, git ignoring `ignored`: what the clone held at each `add --all`, and the
// paths forced back
async function staging(theirs: string[], ignored: string[] = [], parts = ['documents'], design = designFiles()) {
  const staged: string[][] = [];
  const forced: string[][] = [];
  const w: DeliverWorld = deliverWorld({
    design,
    remotes: { [REMOTE]: Object.fromEntries(theirs.map((file) => [`design/content/${file}`, 'theirs\n'])) },
    git: (call) => {
      if (call.args[0] === 'add') staged.push(w.tempFolders.made.at(-1)!.files.paths().sort());
      if (call.args[0] === '--literal-pathspecs') forced.push(call.args);
      return call.args[0] === 'ls-files' ? listed(...ignored) : undefined;
    },
  });
  await deliver(w, ...parts, '--yes', '--no-pr');
  return { staged, forced };
}
const FORCE = ['--literal-pathspecs', 'add', '--force', '--'];

// git keeps the name its index holds where letter case does not count: the old name must be gone from it before the new one is written
test('the removals are staged before the first write, and only what is removed, written again and ignored is forced back', async () => {
  const doc = 'design/content/documents/readme.md';
  assert.deepEqual(await staging(['documents/Readme.md'], ['documents/readme.md']), { staged: [[], [doc]], forced: [[...FORCE, doc]] });
  // git may list a path in another letter case than the one written
  assert.deepEqual(await staging(['documents/Readme.md'], ['documents/README.md']), { staged: [[], [doc]], forced: [[...FORCE, doc]] });
  assert.deepEqual(await staging(['documents/Readme.md']), { staged: [[], [doc]], forced: [] });
  assert.deepEqual(await staging(['documents/readme.md'], ['documents/readme.md']), { staged: [[doc]], forced: [] });
  assert.deepEqual(await staging(['documents/old.md'], ['documents/readme.md', 'documents/old.md']), { staged: [[], [doc]], forced: [] });
});

test('every part\'s removals are staged before the first part is written', async () => {
  const { staged, forced } = await staging(['ui/old.md', 'documents/Readme.md'], ['documents/readme.md', 'ui/pages/home/page.md'], ['ui', 'documents']);
  assert.deepEqual(staged, [[], [
    'design/content/comments.json',
    'design/content/design.json',
    'design/content/documents/readme.md',
    'design/content/ui/pages/home/page.md',
    'design/content/ui/screenshots/home.png',
    'design/content/ui/tokens/tokens.css',
  ]]);
  assert.deepEqual(forced, [[...FORCE, 'design/content/documents/readme.md']]);
});

test('the paths forced back go in batches of 50', async () => {
  const names = Array.from({ length: 51 }, (_, index) => `d${String(index).padStart(2, '0')}.md`);
  const design = { ...designFiles(), ...Object.fromEntries(names.map((name) => [`documents/${name}`, 'ours\n'])) };
  const { forced } = await staging(names.map((name) => `documents/${name.toUpperCase()}`), names.map((name) => `documents/${name}`), ['documents'], design);
  const paths = names.map((name) => `design/content/documents/${name}`);
  assert.deepEqual(forced, [[...FORCE, ...paths.slice(0, 50)], [...FORCE, paths[50]]]);
});

test('a removal git cannot stage stops the delivery before anything is written', async () => {
  const w = deliverWorld({
    remotes: { [REMOTE]: { 'design/content/documents/old.md': 'theirs\n' } },
    git: (call) => (call.args[0] === 'add' ? { status: 128, stderr: 'fatal: index is locked\n' } : undefined),
  });
  await refusedLater(() => deliver(w, 'documents', '--yes', '--no-pr'), 'delivery-git-failed', 'git add --all failed:\nfatal: index is locked\n', { command: ['add', '--all'], output: 'fatal: index is locked\n' });
  assert.deepEqual(gitCalls(w).map((call) => call.split(' ')[0]), ['clone', 'checkout', 'add']);
  assert.deepEqual(w.tempFolders.made.map((made) => [made.files.paths(), made.removed]), [[[], true]]);
  assert.deepEqual(w.design.writes, []);
});

test('a path git cannot force back stops the delivery before the commit', async () => {
  const w = deliverWorld({
    remotes: { [REMOTE]: { 'design/content/documents/Readme.md': 'theirs\n' } },
    git: (call) => {
      if (call.args[0] === 'ls-files') return listed('documents/readme.md');
      return call.args[0] === '--literal-pathspecs' ? { status: 128, stderr: 'fatal: index is locked\n' } : undefined;
    },
  });
  const command = ['--literal-pathspecs', 'add', '--force', '--', 'design/content/documents/readme.md'];
  await refusedLater(() => deliver(w, 'documents', '--yes', '--no-pr'), 'delivery-git-failed', `git ${command.join(' ')} failed:\nfatal: index is locked\n`, { command, output: 'fatal: index is locked\n' });
  assert.deepEqual(gitCalls(w).map((call) => call.split(' ')[0]), ['clone', 'checkout', 'add', 'ls-files', '--literal-pathspecs']);
  assert.deepEqual(w.tempFolders.made.map((made) => made.removed), [true]);
  assert.deepEqual(w.design.writes, []);
});

test('a list of the ignored files that fails, or is cut short, stops the delivery before the commit', async () => {
  const command = ['ls-files', '-z', '--others', '--ignored', '--exclude-standard'];
  const refused = async (answer: Answer, code: string, message: string, params: Record<string, unknown>) => {
    const w = deliverWorld({
      remotes: { [REMOTE]: { 'design/content/documents/Readme.md': 'theirs\n' } },
      git: (call) => (call.args[0] === 'ls-files' ? answer : undefined),
    });
    await refusedLater(() => deliver(w, 'documents', '--yes', '--no-pr'), code, message, params);
    assert.deepEqual(gitCalls(w).map((call) => call.split(' ')[0]), ['clone', 'checkout', 'add', 'ls-files']);
    assert.deepEqual(w.tempFolders.made.map((made) => made.removed), [true]);
    assert.deepEqual(w.design.writes, []);
  };
  await refused({ status: 128, stderr: 'fatal: bad index\n' }, 'delivery-git-failed', `git ${command.join(' ')} failed:\nfatal: bad index\n`, { command, output: 'fatal: bad index\n' });
  const reason = 'stdout overflowed: more than 1048576 bytes';
  await refused({ status: null, stdout: 'design/content/documents/readme.md\0', error: reason }, 'delivery-git-missing', `git is needed (${reason})`, { reason });
});
