// How `deliver` and `deliver pull` sign in (DT-116): the saved credential, else git's own sign-in, else a question; what is
// offered to save. git is scripted and answers as git does when it cannot sign in. Every secret here is invented, and after
// each run none is found where it must not be (helpers/no-secret.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeliverDesignUseCase, PullDesignUseCase } from '../../dist/toolkit/tools/app/deliver/use-cases.mjs';
import { REMOTE, deliverWorld, designFiles, gitVerbOf as verbOf } from './helpers/deliver-world.mts';
import { assertNoSecret } from './helpers/no-secret.mts';
import type { DeliverWorld, DeliverWorldOptions } from './helpers/deliver-world.mts';
import type { Answer, RunCall } from './helpers/fake-process-runner.mts';
// Each `!` below: the test builds or reads that element just above, so it is there (a git call always has a verb).

const ORIGIN = 'https://git.example.test';
const STAMP = '203103040000';
const TOKEN = 'tok-invented-1';
const OTHER_TOKEN = 'tok-invented-2';
const PASSWORD = 'pw-invented %/@é';
const SECRETS = [TOKEN, OTHER_TOKEN, PASSWORD];
const SAME_HOST = 'https://git.example.test/devs/docs.git';
const OTHER_HOST = 'https://other.example.test/devs/docs.git';
const FILE = '.dezaign-credentials';
const LS_FILES = ['ls-files', '--', `:(icase)${FILE}`];
const NO_REPOSITORY = 'fatal: not a git repository (or any of the parent directories): .git\n';
const DUBIOUS = "fatal: detected dubious ownership in repository at 'R:/design'\n";
const CHECK_IGNORE = ['check-ignore', '--quiet', '--no-index', '--', FILE];
const QUESTION = `git could not sign in to ${ORIGIN}. Give a token (t), or a user name and a password (p)? Used for this run only. Anything else stops. [t/p] `;
const TOKEN_ASKED = 'Token (not shown): ';
const SAVE = `Save it for ${ORIGIN} in R:/design/${FILE}? Plain text, readable by who can read your files; ignored by git and never delivered. [y/N] `;
const SAVED = `Saved in ${FILE} (ignored by git). Remove the file to forget it.`;
const NOT_IGNORED = `Not saved: git does not ignore ${FILE} here. Add .dezaign-* to .gitignore, then try again.`;
const TRACKED = `${FILE} is tracked by git: run git rm --cached on it, ignore it (.dezaign-*), and revoke what it holds if it was ever committed.`;
const NETWORK = { GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };
const HINT = '\nSome hosts need a given user name: run it again, choose "user name and password" (p), and give the token as the password.';

// a server: `guarded` names the commands that need a sign-in, `accepts` what it takes (by repository when it is a function)
type ServerOptions = {
  guarded?: string[];
  accepts?: string[] | ((url: string) => string[]);
  echo?: boolean;
  also?: (verb: string[], call: RunCall) => Answer | undefined;
};
function server({ guarded = ['clone', 'push'], accepts = [TOKEN], echo = false, also }: ServerOptions = {}) {
  let url: string | null = null;
  return (call: RunCall) => {
    const [verb] = verbOf(call.args);
    const early = also?.(verbOf(call.args), call);
    if (early) return early;
    if (verb === 'clone') url = call.args.at(-2)!;
    if (!guarded.includes(verb!)) return undefined;
    const given = call.env?.DEZAIGN_GIT_PASSWORD;
    const taken = typeof accepts === 'function' ? accepts(url!) : accepts;
    if (given !== undefined && taken.includes(given)) return undefined;
    const origin = new URL(url!).origin;
    if (given === undefined) return { status: 128, stderr: `fatal: could not read Username for '${origin}': terminal prompts disabled\n` };
    return { status: 128, stderr: `${echo ? `trace: ${given}\n` : ''}fatal: Authentication failed for '${url}'\n` };
  };
}

const world = (options: Omit<DeliverWorldOptions, 'git'> & { server?: ServerOptions } = {}) => deliverWorld({ interactive: true, ...options, git: server(options.server) });
const withFile = (content: unknown, delivery?: object) => ({ ...designFiles(delivery), [FILE]: typeof content === 'string' ? content : JSON.stringify(content) });
const saved = (token = TOKEN) => ({ [ORIGIN]: { token } });
const deliver = (w: DeliverWorld, ...args: string[]) => new DeliverDesignUseCase(w).execute({ args: ['ui', '--no-pr', ...args], packaged: false });
const gitRuns = (w: DeliverWorld) => w.runner.calls.map((call) => verbOf(call.args)[0]);
const signed = (w: DeliverWorld) => w.runner.calls.filter((call) => call.env?.DEZAIGN_GIT_PASSWORD !== undefined).map((call) => verbOf(call.args)[0]);
const ended = async (w: DeliverWorld, action: () => Promise<unknown>) => {
  const error = await action().then(() => null, (thrown: Error & { code: string; params?: unknown }) => thrown);
  assertNoSecret(w, SECRETS, error);
  return error && { code: error.code, message: error.message, params: error.params };
};
const run = (w: DeliverWorld, ...args: string[]) => ended(w, () => deliver(w, ...args));
const sent = (w: DeliverWorld) => w.output.lines.at(-1)!.startsWith(`Branch design/ui-${STAMP} sent`);

test('git signs in by itself: clone and push get no credential, only an environment that stops git from asking', async () => {
  const w = world({ server: { guarded: [] } });
  assert.equal(await run(w), null);
  assert.deepEqual(w.runner.calls.map((call) => [verbOf(call.args)[0], call.args[0] === '-c', call.env]), [
    ['clone', false, NETWORK],
    ['checkout', false, undefined],
    ['add', false, undefined],
    ['commit', false, undefined],
    ['push', false, NETWORK],
  ]);
  assert.deepEqual(w.prompt.questions, []);
  assert.deepEqual(w.design.reads.filter((path) => path === FILE), [FILE]);
});

test('a command that succeeds is not a refusal, whatever it says', async () => {
  const w = world({ server: { guarded: [], also: ([verb]) => (verb === 'push' ? { status: 0, stderr: 'remote: The requested URL returned error: 403\n' } : undefined) } });
  assert.equal(await run(w), null);
  assert.deepEqual([w.prompt.questions, gitRuns(w)], [[], ['clone', 'checkout', 'add', 'commit', 'push']]);
});

test('a saved credential is used first, at the clone and at the push, after git says it does not track the file', async () => {
  const w = world({ design: withFile(saved()) });
  assert.equal(await run(w), null);
  assert.deepEqual(gitRuns(w), ['ls-files', 'clone', 'checkout', 'add', 'commit', 'push']);
  assert.deepEqual([w.runner.calls[0]!.args, w.runner.calls[0]!.cwd, w.runner.calls[0]!.env], [LS_FILES, 'R:/design', { LC_ALL: 'C' }]);
  const clone = w.runner.calls[1]!;
  assert.deepEqual(clone.args.slice(0, 3), ['-c', 'credential.helper=', '-c']);
  assert.equal(clone.args[3]!.startsWith(`credential.${ORIGIN}.helper=!f()`), true);
  assert.deepEqual(clone.args.slice(4, 6), ['clone', '--quiet']);
  assert.deepEqual(clone.env, { ...NETWORK, DEZAIGN_GIT_USERNAME: 'x-access-token', DEZAIGN_GIT_PASSWORD: TOKEN });
  assert.deepEqual(signed(w), ['clone', 'push']);
  assert.deepEqual([w.prompt.questions, w.privateWrites, w.design.reads.filter((path) => path === FILE)], [[], [], [FILE]]);
});

test('asked at the clone: a token, used for the push too, then offered for saving once the delivery is done', async () => {
  const w = world({ answers: ['t', TOKEN, ''] });
  assert.equal(await run(w), null);
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED, SAVE]);
  assert.deepEqual(w.prompt.secrets, [TOKEN_ASKED]);
  assert.deepEqual(gitRuns(w), ['clone', 'clone', 'checkout', 'add', 'commit', 'push', 'ls-files']);
  assert.deepEqual(signed(w), ['clone', 'push']);
  assert.equal(sent(w), true);
  assert.deepEqual(w.privateWrites, []);
});

test('asked at the push only, for a repository anybody can read: a user name and a password', async () => {
  const w = world({ server: { guarded: ['push'], accepts: [PASSWORD] }, answers: ['Password', 'ana', PASSWORD, ''] });
  assert.equal(await run(w), null);
  assert.deepEqual(w.prompt.questions, [QUESTION, 'User name: ', 'Password (not shown): ', SAVE]);
  assert.deepEqual(w.prompt.secrets, ['Password (not shown): ']);
  assert.deepEqual(gitRuns(w), ['clone', 'checkout', 'add', 'commit', 'push', 'push', 'ls-files']);
  assert.deepEqual(w.runner.calls.at(-2)!.env, { ...NETWORK, DEZAIGN_GIT_USERNAME: 'ana', DEZAIGN_GIT_PASSWORD: PASSWORD });
});

test('a typed credential that is refused stops the run, without the secret git may repeat', async () => {
  const token = world({ server: { accepts: [], echo: true }, answers: ['t', TOKEN] });
  assert.deepEqual(await run(token), { code: 'delivery-sign-in-refused', message: `${ORIGIN} refused the token:\ntrace: ***\nfatal: Authentication failed for '${REMOTE}'${HINT}`, params: { origin: ORIGIN, fromFile: false } });
  assert.deepEqual([token.prompt.questions, gitRuns(token), token.tempFolders.made.map((made) => made.removed)], [[QUESTION, TOKEN_ASKED], ['clone', 'clone'], [true]]);
  const pair = world({ server: { accepts: [] }, answers: ['p', 'ana', PASSWORD] });
  assert.equal((await run(pair))!.message, `${ORIGIN} refused the user name and password:\nfatal: Authentication failed for '${REMOTE}'`);
});

test('one question per repository: taken at the clone then refused at the push stops the run, and nothing is offered', async () => {
  const w = world({
    server: { also: ([verb]) => (verb === 'push' ? { status: 128, stderr: 'fatal: The requested URL returned error: 403\n' } : undefined) },
    answers: ['t', TOKEN],
  });
  assert.equal((await run(w))!.message, `${ORIGIN} refused the token:\nfatal: The requested URL returned error: 403${HINT}`);
  assert.deepEqual([w.prompt.questions, w.privateWrites, w.design.writes], [[QUESTION, TOKEN_ASKED], [], []]);
});

test('a refused saved credential is said before the question', async () => {
  const w = world({ design: withFile(saved(OTHER_TOKEN)), answers: ['t', TOKEN, ''] });
  assert.equal(await run(w), null);
  assert.deepEqual(w.output.lines.slice(1, 3), [`${ORIGIN} refused what ${FILE} holds for it.`, `git said:\nfatal: Authentication failed for '${REMOTE}'`]);
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED, SAVE.replace('? Plain', '? It replaces what the file holds for it. Plain')]);
});

test('a saved credential taken at the clone and refused at the push (a token that only reads) is asked again', async () => {
  const w = world({
    design: withFile(saved(OTHER_TOKEN)),
    server: { accepts: [TOKEN, OTHER_TOKEN], also: ([verb], call) => (verb === 'push' && call.env!.DEZAIGN_GIT_PASSWORD === OTHER_TOKEN ? { status: 128, stderr: 'fatal: The requested URL returned error: 403\n' } : undefined) },
    answers: ['t', TOKEN, ''],
  });
  assert.equal(await run(w), null);
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED, SAVE.replace('? Plain', '? It replaces what the file holds for it. Plain')]);
  assert.equal(w.output.lines.includes(`${ORIGIN} refused what ${FILE} holds for it.`), true);
});

test('nobody to ask (no terminal, or --yes): a refused saved credential stops the run and no other identity is tried', async () => {
  for (const [interactive, args] of [[false, []], [true, ['--yes']]] as [boolean, string[]][]) {
    const w = world({ interactive, design: withFile(saved(OTHER_TOKEN)) });
    assert.deepEqual(await run(w, ...args), { code: 'delivery-sign-in-refused', message: `${ORIGIN} refused what ${FILE} holds for it:\nfatal: Authentication failed for '${REMOTE}'${HINT}`, params: { origin: ORIGIN, fromFile: true } });
    assert.deepEqual([w.prompt.questions, gitRuns(w)], [[], ['ls-files', 'clone']]);
  }
});

test('nobody to ask and nothing saved: the run stops and says how to sign in', async () => {
  for (const [interactive, args] of [[false, []], [true, ['--yes']]] as [boolean, string[]][]) {
    const w = world({ interactive });
    assert.deepEqual(await run(w, ...args), { code: 'delivery-sign-in-needed', message: `git could not sign in to ${ORIGIN}, and nobody can be asked here (no terminal, or --yes). Sign in with git, run npx dezaign deliver in a terminal without --yes, or write ${FILE} next to design.json: { "${ORIGIN}": { "token": "…" } } or { "${ORIGIN}": { "username": "…", "password": "…" } }. Keep it out of git (.dezaign-* in .gitignore).\ngit said:\nfatal: could not read Username for '${ORIGIN}': terminal prompts disabled`, params: { origin: ORIGIN } });
    assert.deepEqual([w.prompt.questions, gitRuns(w)], [[], ['clone']]);
  }
});

test('--yes with a terminal uses the saved credential and offers nothing', async () => {
  const w = world({ design: withFile(saved()) });
  assert.equal(await run(w, '--yes'), null);
  assert.deepEqual([w.prompt.questions, sent(w)], [[], true]);
});

test('any other answer, or an empty value, stops the run: nothing more is asked or run', async () => {
  const cases: [string[], number][] = [[['n'], 1], [[''], 1], [['t', '  '], 2], [['p', '', PASSWORD], 3]];
  for (const [answers, asked] of cases) {
    const w = world({ answers });
    assert.deepEqual(await run(w), { code: 'delivery-sign-in-stopped', message: 'stopped: no credentials were given.', params: {} });
    assert.deepEqual([w.prompt.questions.length, gitRuns(w)], [asked, ['clone']]);
  }
});

const TWO_REPOSITORIES = (other: string) => ({ repository: REMOTE, base: 'main', folder: 'design', parts: { documents: { repository: other } } });
const both = (w: DeliverWorld) => ended(w, () => new DeliverDesignUseCase(w).execute({ args: ['ui', 'documents', '--no-pr'], packaged: false }));
const twoWorld = (other: string, options: Parameters<typeof world>[0] = {}) => world({ design: designFiles(TWO_REPOSITORIES(other)), remotes: { [REMOTE]: {}, [other]: {} }, ...options });

test('two repositories on one host are asked once', async () => {
  const w = twoWorld(SAME_HOST, { answers: ['t', TOKEN, ''] });
  assert.equal(await both(w), null);
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED, SAVE]);
  assert.deepEqual(signed(w), ['clone', 'push', 'clone', 'push']);
});

test('a second repository of the host that refuses what the first took gets its own question; the last one taken is offered', async () => {
  const w = twoWorld(SAME_HOST, { server: { accepts: (url: string) => (url === REMOTE ? [TOKEN] : [OTHER_TOKEN]) }, answers: ['t', TOKEN, 't', OTHER_TOKEN, 'y'] });
  assert.equal(await both(w), null);
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED, QUESTION, TOKEN_ASKED, SAVE]);
  assert.deepEqual(w.output.lines.filter((line) => line.includes('refused what')), []);
  assert.equal(w.design.text(FILE), `${JSON.stringify(saved(OTHER_TOKEN), null, 2)}\n`);
});

test('a credential is never sent to another host: each host is asked, and each one offered', async () => {
  const w = twoWorld(OTHER_HOST, { server: { accepts: (url: string) => (url === REMOTE ? [TOKEN] : [OTHER_TOKEN]) }, answers: ['t', TOKEN, 't', OTHER_TOKEN, 'y', 'y'] });
  assert.equal(await both(w), null);
  assert.deepEqual(w.runner.calls.filter((call) => call.env?.DEZAIGN_GIT_PASSWORD !== undefined).map((call) => [new URL(call.args[3]!.slice('credential.'.length, call.args[3]!.indexOf('.helper='))).host, call.env!.DEZAIGN_GIT_PASSWORD]), [
    ['git.example.test', TOKEN],
    ['git.example.test', TOKEN],
    ['other.example.test', OTHER_TOKEN],
    ['other.example.test', OTHER_TOKEN],
  ]);
  assert.equal(w.design.text(FILE), `${JSON.stringify({ [ORIGIN]: { token: TOKEN }, 'https://other.example.test': { token: OTHER_TOKEN } }, null, 2)}\n`);
});

test('a dry run asks to clone and never offers to save', async () => {
  const w = world({ answers: ['t', TOKEN] });
  assert.equal(await run(w, '--dry-run'), null);
  assert.deepEqual([w.prompt.questions, w.privateWrites], [[QUESTION, TOKEN_ASKED], []]);
});

test('a run that fails after the sign-in offers nothing, and its git error holds neither the helper nor the secret', async () => {
  const w = world({
    server: { also: ([verb], call) => (verb === 'push' && call.env!.DEZAIGN_GIT_PASSWORD ? { status: 1, stderr: `remote: hook declined ${TOKEN}\n` } : undefined) },
    answers: ['t', TOKEN],
  });
  assert.deepEqual(await run(w), { code: 'delivery-git-failed', message: `git push --quiet -u origin design/ui-${STAMP} failed:\nremote: hook declined ***\n`, params: { command: ['push', '--quiet', '-u', 'origin', `design/ui-${STAMP}`], output: 'remote: hook declined ***\n' } });
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED]);
});

test('another failure of the signed clone is the git error, with the command without its settings', async () => {
  const w = world({ design: withFile(saved()), server: { also: ([verb]) => (verb === 'clone' ? { status: 128, stderr: 'fatal: repository not found\n' } : undefined) } });
  const error = await run(w);
  assert.deepEqual([error!.code, error!.message, w.prompt.questions], ['delivery-git-failed', `git clone --quiet --depth 1 --branch main -- ${REMOTE} T:/tmp/dezaign-deliver-1 failed:\nfatal: repository not found\n`, []]);
});

test('git that does not start is said as before', async () => {
  const w = world({ server: { also: () => ({ status: null, error: 'spawn git ENOENT' }) } });
  assert.deepEqual(await run(w), { code: 'delivery-git-missing', message: 'git is needed (spawn git ENOENT)', params: { reason: 'spawn git ENOENT' } });
});

test('saving: the file keeps its other entries and the rule already there changes nothing else', async () => {
  const w = world({ design: withFile({ 'https://kept.test': { username: 'bo', password: 'kept-invented' } }), answers: ['t', TOKEN, 'yes'] });
  assert.equal(await run(w), null);
  const text = `${JSON.stringify({ 'https://kept.test': { username: 'bo', password: 'kept-invented' }, [ORIGIN]: { token: TOKEN } }, null, 2)}\n`;
  assert.deepEqual(w.prompt.questions, [QUESTION, TOKEN_ASKED, SAVE]);
  assert.deepEqual(w.privateWrites, [[FILE, text]]);
  assert.deepEqual(w.runner.calls.slice(-2).map((call) => [call.args, call.cwd, call.env]), [[LS_FILES, 'R:/design', { LC_ALL: 'C' }], [CHECK_IGNORE, 'R:/design', { LC_ALL: 'C' }]]);
  assert.equal(w.output.lines.at(-1), SAVED);
  assert.deepEqual(w.design.writes, ['.delivery/ui.json', FILE]);
});

// git check-ignore answers `statuses` in turn (128: outside a repository)
const ignoring = (...statuses: (number | null)[]) => ({ also: ([verb]: string[]) => {
  if (verb !== 'check-ignore') return undefined;
  // `as`: a call past the list is answered with status undefined, which the code under test takes as no status
  const status = statuses.shift() as number | null;
  return { status, stderr: status === 128 ? NO_REPOSITORY : '' };
} });
const saving = async (server: ServerOptions, files: Record<string, string | Uint8Array> = {}) => {
  const w = world({ design: { ...designFiles(), ...files }, server, answers: ['t', TOKEN, 'y'] });
  assert.equal(await run(w), null);
  return w;
};

test('saving where the file is not ignored: the rule is added in the design folder, said, and git is asked again', async () => {
  const missing = await saving(ignoring(1, 0));
  assert.equal(missing.design.text('.gitignore'), '.dezaign-*\n');
  assert.deepEqual(missing.output.lines.slice(-2), ['Added .dezaign-* to R:/design/.gitignore.', SAVED]);
  assert.deepEqual(missing.design.writes, ['.delivery/ui.json', '.gitignore', FILE]);
  const there = await saving(ignoring(1, 0), { '.gitignore': 'a\n' });
  assert.equal(there.design.text('.gitignore'), 'a\n.dezaign-*\n');
});

test('saving in a folder in no repository: the rule is written and the file saved', async () => {
  const none = ignoring(128, 128).also;
  const w = await saving({ also: (args) => (args[0] === 'ls-files' ? { status: 128, stderr: NO_REPOSITORY } : none(args)) });
  assert.deepEqual([w.design.text('.gitignore'), w.privateWrites.length, w.output.lines.at(-1)], ['.dezaign-*\n', 1, SAVED]);
});

test('nothing is saved when git still does not ignore the file', async () => {
  for (const [files, written] of [[{}, ['Added .dezaign-* to R:/design/.gitignore.']], [{ '.gitignore': '.dezaign-*\n' }, []]] as [Record<string, string>, string[]][]) {
    const w = await saving(ignoring(1, 1), files);
    assert.deepEqual(w.output.lines.slice(-1 - written.length), [...written, NOT_IGNORED]);
    assert.deepEqual(w.privateWrites, []);
  }
});

const UNCHECKED = `Not saved: git could not check ${FILE} here:\n`;

test('git that cannot tell whether it tracks the file: nothing is asked nor written, and it is said', async () => {
  for (const [answer, reason] of [[{ status: 128, stderr: DUBIOUS }, DUBIOUS.trimEnd()], [{ status: null, error: 'spawn git ENOENT' }, 'spawn git ENOENT']] as [Answer, string][]) {
    const w = await saving({ also: ([verb]) => (verb === 'ls-files' ? answer : undefined) });
    assert.deepEqual([w.prompt.questions, w.output.lines.at(-1), w.privateWrites, w.design.writes], [[QUESTION, TOKEN_ASKED], `${UNCHECKED}${reason}`, [], ['.delivery/ui.json']]);
  }
});

test('git that cannot tell whether it ignores the file: nothing is written, or only the rule it was asked after', async () => {
  const first = await saving({ also: ([verb]) => (verb === 'check-ignore' ? { status: 128, stderr: DUBIOUS } : undefined) });
  assert.deepEqual([first.output.lines.at(-1), first.privateWrites, first.design.writes], [`${UNCHECKED}${DUBIOUS.trimEnd()}`, [], ['.delivery/ui.json']]);
  const second = await saving(ignoring(1, null));
  assert.deepEqual([second.output.lines.at(-1), second.privateWrites, second.design.writes], [UNCHECKED, [], ['.delivery/ui.json', '.gitignore']]);
});

const BAD_IGNORE = 'Not saved: .gitignore is not UTF-8 text: save it as UTF-8 first';
const failing = (code: string) => () => Promise.reject(Object.assign(new Error(`${code}: ${TOKEN}`), { code }));

test('after the delivery, a failure that saving may meet is one line that names the file, and the run succeeds', async () => {
  const bytes = await saving(ignoring(1), { '.gitignore': Uint8Array.from([255]) });
  assert.deepEqual([bytes.output.lines.at(-1), bytes.privateWrites, bytes.design.files.get('.gitignore')], [BAD_IGNORE, [], Uint8Array.from([255])]);
  const ignored = world({ answers: ['t', TOKEN, 'y'], server: ignoring(1) });
  const write = ignored.design.write;
  ignored.design.write = (path, text) => (path === '.gitignore' ? failing('EACCES')() : write(path, text));
  assert.equal(await run(ignored), null);
  assert.deepEqual([ignored.output.lines.at(-1), ignored.privateWrites], ['Not saved: .gitignore could not be read or written (EACCES).', []]);
  for (const [reject, line] of [
    [failing('EACCES'), `Not saved: ${FILE} could not be read or written (EACCES).`],
    [() => Promise.reject(new Error(`Path not allowed: ${FILE}`)), `Not saved: ${FILE} could not be read or written (path not allowed).`],
  ] as [() => Promise<never>, string][]) {
    const w = world({ answers: ['t', TOKEN, 'y'] });
    w.privateFiles.writePrivate = reject;
    assert.equal(await run(w), null);
    assert.equal(w.output.lines.at(-1), line);
  }
});

test('a file that cannot be written once the rule is added: the rule line, then the failure names the file', async () => {
  const w = world({ answers: ['t', TOKEN, 'y'], server: ignoring(1, 0) });
  w.privateFiles.writePrivate = failing('EACCES');
  assert.equal(await run(w), null);
  assert.deepEqual(w.output.lines.slice(-2), ['Added .dezaign-* to R:/design/.gitignore.', `Not saved: ${FILE} could not be read or written (EACCES).`]);
});

test('a credentials file damaged during the delivery is said, and nothing is asked about saving', async () => {
  const w = world({ answers: ['t', TOKEN, 'y'] });
  const write = w.design.write;
  w.design.write = async (path, text) => {
    await write(path, text);
    await write(FILE, '{');
  };
  assert.equal((await deliver(w)).branches.length, 1);
  assert.deepEqual([w.prompt.questions, w.output.lines.at(-1)], [[QUESTION, TOKEN_ASKED], `Not saved: ${FILE} is not valid: { "https://host": { "token": "…" } } or { "https://host": { "username": "…", "password": "…" } } is expected. Its content is not shown.`]);
});

test('a defect is never taken for a failure to save', async () => {
  const defect = world({ answers: ['t', TOKEN, 'y'] });
  const thrown = new TypeError('defect');
  defect.privateFiles.writePrivate = () => Promise.reject(thrown);
  await assert.rejects(() => deliver(defect), (error) => error === thrown);
});

const HOSTS_ANSWERS = (...saves: string[]) => ({ server: { accepts: (url: string) => (url === REMOTE ? [TOKEN] : [OTHER_TOKEN]) }, answers: ['t', TOKEN, 't', OTHER_TOKEN, ...saves] });
const OTHER_ONLY = `${JSON.stringify({ 'https://other.example.test': { token: OTHER_TOKEN } }, null, 2)}\n`;

test('a refused offer, or a failed save, does not stop the offer of the next host', async () => {
  const no = twoWorld(OTHER_HOST, HOSTS_ANSWERS('n', 'y'));
  assert.equal(await both(no), null);
  assert.deepEqual([no.prompt.questions.length, no.design.text(FILE)], [6, OTHER_ONLY]);
  const refused = twoWorld(OTHER_HOST, HOSTS_ANSWERS('y', 'y'));
  const write = refused.privateFiles.writePrivate;
  let calls = 0;
  refused.privateFiles.writePrivate = (path, text) => (calls++ ? write(path, text) : failing('EACCES')());
  assert.equal(await both(refused), null);
  assert.deepEqual([refused.output.lines.slice(-2), refused.design.text(FILE)], [[`Not saved: ${FILE} could not be read or written (EACCES).`, SAVED], OTHER_ONLY]);
});

test('git\'s reason is kept when nobody can be asked, without a user name of the address', async () => {
  const delivery = { repository: 'https://ana@git.example.test/devs/app.git', base: 'main', folder: 'design' };
  const forbidden = { also: ([verb]: string[]) => (verb === 'push' ? { status: 128, stderr: `fatal: unable to access '${delivery.repository}/': The requested URL returned error: 403\n` } : undefined), guarded: [] };
  for (const interactive of [false, true]) {
    const w = world({ interactive, design: designFiles(delivery), remotes: { [delivery.repository]: {} }, server: forbidden, answers: ['n'] });
    const error = await ended(w, () => new DeliverDesignUseCase(w).execute({ args: ['documents', '--no-pr'], packaged: false }));
    const reason = `git said:\nfatal: unable to access '${REMOTE}/': The requested URL returned error: 403`;
    if (interactive) assert.deepEqual([w.output.lines.at(-1), w.prompt.questions, error!.code], [reason, [QUESTION], 'delivery-sign-in-stopped']);
    else assert.deepEqual([error!.code, error!.message.endsWith(`\n${reason}`)], ['delivery-sign-in-needed', true]);
  }
});

test('the header git may repeat, the user name and password in base64, is not shown', async () => {
  const header = Buffer.from(`ana:${PASSWORD}`).toString('base64');
  const w = world({ server: { also: ([verb], call) => (verb === 'clone' && call.env!.DEZAIGN_GIT_PASSWORD ? { status: 128, stderr: `> Authorization: Basic ${header}\nfatal: Authentication failed for '${REMOTE}'\n` } : undefined) }, answers: ['p', 'ana', PASSWORD] });
  assert.equal((await run(w))!.message, `${ORIGIN} refused the user name and password:\n> Authorization: Basic ***\nfatal: Authentication failed for '${REMOTE}'`);
});

test('a file git tracks is not used: the run stops before the repository is reached', async () => {
  const w = world({ design: withFile(saved()), server: { also: ([verb]) => (verb === 'ls-files' ? { stdout: `${FILE}\n` } : undefined) } });
  assert.deepEqual(await run(w), { code: 'delivery-credentials-tracked', message: TRACKED, params: {} });
  assert.deepEqual(gitRuns(w), ['ls-files']);
});

test('a file is used when git finds no repository, or cannot tell whether it tracks it', async () => {
  const w = world({ design: withFile(saved()), server: { also: ([verb]) => (verb === 'ls-files' ? { status: 128, stderr: NO_REPOSITORY, stdout: 'x' } : undefined) } });
  assert.equal(await run(w), null);
  assert.deepEqual(signed(w), ['clone', 'push']);
  const unknown = world({ design: withFile(saved()), server: { also: ([verb]) => (verb === 'ls-files' ? { status: 128, stderr: DUBIOUS } : undefined) } });
  assert.equal(await run(unknown), null);
  assert.deepEqual(signed(unknown), ['clone', 'push']);
});

test('a file git tracks that is not there any more is not written: said, and nothing is asked about saving', async () => {
  const w = world({ server: { also: ([verb]) => (verb === 'ls-files' ? { stdout: `${FILE}\n` } : undefined) }, answers: ['t', TOKEN, 'y'] });
  assert.equal(await run(w), null);
  assert.deepEqual([w.prompt.questions, w.output.lines.at(-1), w.privateWrites], [[QUESTION, TOKEN_ASKED], TRACKED, []]);
});

test('a damaged or empty file stops the run without showing its content', async () => {
  for (const content of [`{ "${ORIGIN}": { "token": "${TOKEN}" `, '']) {
    const w = world({ design: withFile(content) });
    const error = await ended(w, () => new DeliverDesignUseCase(w).execute({ args: ['documents', '--no-pr'], packaged: false }));
    assert.deepEqual([error!.code, gitRuns(w)], ['delivery-credentials-damaged', ['ls-files']]);
  }
});

test('a pull signs in the same way, and offers to save once every repository is done', async () => {
  const theirs = { 'design/content/ui/pages/home/page.md': '# Theirs\n' };
  const remotes = { [REMOTE]: theirs, [OTHER_HOST]: { 'design/content/documents/readme.md': '# Theirs\n' } };
  const w = world({ design: designFiles(TWO_REPOSITORIES(OTHER_HOST)), remotes, server: { accepts: (url: string) => (url === REMOTE ? [TOKEN] : [OTHER_TOKEN]) }, answers: ['t', TOKEN, 'y', 't', OTHER_TOKEN, 'y', 'n', 'n'] });
  assert.equal(await ended(w, () => new PullDesignUseCase(w).execute({ args: ['pull', 'ui', 'documents'], packaged: false })), null);
  assert.deepEqual(w.prompt.questions.map((question) => question.slice(0, 7)), ['git cou', 'Token (', 'Replace', 'git cou', 'Token (', 'Replace', 'Save it', 'Save it']);
  const dry = world({ remotes: { [REMOTE]: theirs }, answers: ['t', TOKEN] });
  assert.equal(await ended(dry, () => new PullDesignUseCase(dry).execute({ args: ['pull', 'ui', '--dry-run'], packaged: false })), null);
  assert.deepEqual(dry.prompt.questions, [QUESTION, TOKEN_ASKED]);
});

test('the credentials of a run are not kept for the next one', async () => {
  const w = world({ answers: ['t', TOKEN, '', 'n'] });
  const useCase = new DeliverDesignUseCase(w);
  await useCase.execute({ args: ['documents', '--no-pr'], packaged: false });
  await assert.rejects(() => useCase.execute({ args: ['architecture', '--no-pr'], packaged: false }), { code: 'delivery-sign-in-stopped' });
});

test('ssh and local addresses are run as before: no environment, no setting, no question, no file', async () => {
  for (const repository of ['git@git.example.test:devs/app.git', './dev']) {
    const resolved = repository === './dev' ? 'D:/resolved/dev' : repository;
    const w = deliverWorld({ interactive: true, design: withFile('not read', { repository, base: 'main', folder: 'design' }), remotes: { [resolved]: {} } });
    assert.equal(await run(w), null);
    assert.deepEqual([w.runner.calls.map((call) => [call.args[0], call.env]), w.prompt.questions, w.design.reads.includes(FILE)], [[['clone', undefined], ['checkout', undefined], ['add', undefined], ['commit', undefined], ['push', undefined]], [], false]);
  }
});
