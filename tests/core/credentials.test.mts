// Rules of the credentials of the delivery (toolkit/tools/core/credentials.mts). Every secret here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import * as c from '../../dist/toolkit/tools/core/credentials.mjs';
import type { CredentialKind } from '../../dist/toolkit/tools/core/credentials.mjs';
import { designError, refused } from './helpers/refused.mts';

// Each `!` below: the test builds or reads that element just above, so it is there.

const DAMAGED = '.dezaign-credentials is not valid: { "https://host": { "token": "…" } } or { "https://host": { "username": "…", "password": "…" } } is expected. Its content is not shown.';
const ORIGIN = 'https://h.test';
const TOKEN = { username: 'x-access-token', password: 'tok-invented' };
const PAIR = { username: 'ana', password: 'p%/@é invented' };

test('a secret goes to https, and to http on this machine only: the origin, without the user name', () => {
  const accepted: [string, string][] = [
    ['https://github.com/o/r.git', 'https://github.com'],
    ['HTTPS://GitHub.com:443/o/r', 'https://github.com'],
    ['https://ana@h.test:8443/r', 'https://h.test:8443'],
    ['https://ana:@h.test/r', 'https://h.test'],
    ['http://localhost:3000/r', 'http://localhost:3000'],
    ['http://127.0.0.1/r', 'http://127.0.0.1'],
    ['http://[::1]:8/r', 'http://[::1]:8'],
    ['https://[2001:db8::1]/r', 'https://[2001:db8::1]'],
  ];
  for (const [address, origin] of accepted) assert.equal(c.signInOrigin(address), origin, address);
});

test('no origin for another address, another scheme, a password in the address or a host a git setting cannot name', () => {
  const addresses = [
    'http://h.test/r', 'http://localhost.h.test/r', 'http://127.0.0.2/r', 'ssh://git@h.test/r', 'git@h.test:o/r.git', 'git://h.test/r', '../dev', 'C:\\dev\\repo', '/srv/repo', 'file:///srv/repo', '',
    'https://ana:s3cr3t-invented@h.test/r', 'https:h.test/r', 'https://', 'https://h.test:99999/r', 'https://a=b.test/r', 'https://*.test/r', 'https://h.test\\@other.test/r', 'https://h.test/a b',
  ];
  for (const address of addresses) assert.equal(c.signInOrigin(address), null, address);
});

test('no origin for a host git would not read as it is written: not ASCII, percent-encoded or another form of an address', () => {
  for (const address of ['https://é.test/r', 'https://ana@h\u00e9.test/r', 'https://h%C3%A9.test/r', 'https://\u212A.test/r', 'https://ｈ.test/r', 'http://127.1/r', 'https:///h.test/r']) assert.equal(c.signInOrigin(address), null, address);
  assert.equal(c.signInOrigin('https://é@h.test/r'), 'https://h.test');
});

test('the kind of credential chosen, any other answer is none', () => {
  assert.deepEqual(['t', 'T', ' token ', 'p', 'Password'].map(c.kindAnswer), ['token', 'token', 'token', 'password', 'password']);
  assert.deepEqual(['', 'y', 'tok', 'n'].map(c.kindAnswer), [null, null, null, null]);
});

test('a credential is what was typed, trimmed; an empty part, a line break or a NUL gives none', () => {
  assert.equal(c.TOKEN_USER, 'x-access-token');
  assert.deepEqual(c.credentialOf('token', '', '  tok-invented\n'), TOKEN);
  assert.deepEqual(c.credentialOf('password', ' ana ', 'p%/@é invented'), PAIR);
  for (const [kind, username, secret] of [['token', '', ''], ['token', '', '  '], ['token', '', 'a\nb'], ['token', '', 'a\rb'], ['token', '', 'a\0b'], ['password', '', 'x'], ['password', 'ana', ''], ['password', 'a\nb', 'x']] as [CredentialKind, string, string][]) {
    assert.equal(c.credentialOf(kind, username, secret), null, JSON.stringify([kind, username, secret]));
  }
});

test('the saved credential of an origin: a token, or a user name and a password, a byte order mark allowed', () => {
  const file = JSON.stringify({ [ORIGIN]: { token: 'tok-invented' }, 'https://two.test': { password: PAIR.password, username: 'ana' } });
  assert.deepEqual(c.savedCredential(file, ORIGIN), TOKEN);
  assert.deepEqual(c.savedCredential(`\uFEFF${file}`, 'https://two.test'), PAIR);
  assert.equal(c.savedCredential(file, 'https://other.test'), null);
  for (const origin of ['__proto__', 'constructor', 'toString']) assert.equal(c.savedCredential(file, origin), null, origin);
  assert.deepEqual(c.savedCredential('{"__proto__":{"token":"tok-invented"}}', '__proto__'), TOKEN);
});

test('only the entry of the origin asked is judged: a damaged one beside it is left as it is, its own is replaced', () => {
  const file = '{"https://h.test":{"token":"tok-invented"},"https://two.test":5}';
  assert.deepEqual(c.savedCredential(file, ORIGIN), TOKEN);
  assert.equal(c.withSavedCredential('{"https://h.test":7,"https://two.test":5}', ORIGIN, TOKEN), '{\n  "https://h.test": {\n    "token": "tok-invented"\n  },\n  "https://two.test": 5\n}\n');
});

test('a file or an entry of another shape is refused, and its text is not shown', () => {
  const entries = [null, 'tok-invented', [], {}, { token: '' }, { token: 1 }, { token: 'a\nb' }, { token: 'a', username: 'b' }, { username: 'a' }, { password: 'a' }, { username: '', password: 'a' }, { username: 'a', password: '' }, { username: 'a', password: 'b', other: 'c' }, { username: 'a\nb', password: 'c' }, { username: 'a', password: 2 }];
  for (const entry of entries) refused(() => c.savedCredential(JSON.stringify({ [ORIGIN]: entry }), ORIGIN), 'delivery-credentials-damaged', DAMAGED);
  for (const text of ['', 'tok-invented', '[]', 'null', '"a"', '{"a":']) refused(() => c.savedCredential(text, ORIGIN), 'delivery-credentials-damaged', DAMAGED);
  // the parser's error quotes the file: it is not kept, so nothing that shows the error whole shows the secret
  assert.throws(() => c.savedCredential('{"https://h.test":{"token":tok-invented}}', ORIGIN), (error) => {
    assert.deepEqual([(error as Error).cause, inspect(error).includes('tok-inv')], [undefined, false]);
    return true;
  });
  designError(c.credentialsDamagedError(), 'delivery-credentials-damaged', DAMAGED);
});

test('saving keeps the other entries, writes a token as a token and ends with a newline', () => {
  assert.equal(c.withSavedCredential(null, ORIGIN, TOKEN), '{\n  "https://h.test": {\n    "token": "tok-invented"\n  }\n}\n');
  assert.equal(c.withSavedCredential('{"https://two.test":{"token":"other-invented"},"https://h.test":{"token":"old-invented"}}', ORIGIN, { username: 'ana', password: 'pw-invented' }),
    '{\n  "https://two.test": {\n    "token": "other-invented"\n  },\n  "https://h.test": {\n    "username": "ana",\n    "password": "pw-invented"\n  }\n}\n');
  assert.deepEqual(c.savedCredential(c.withSavedCredential('{}', '__proto__', TOKEN), '__proto__'), TOKEN);
  refused(() => c.withSavedCredential('[]', ORIGIN, TOKEN), 'delivery-credentials-damaged', DAMAGED);
});

test('git is given the credential by a helper of the origin, the secret only in the environment', () => {
  assert.deepEqual(c.helperArguments(ORIGIN), [
    '-c', 'credential.helper=',
    '-c', 'credential.https://h.test.helper=!f() { test "$1" = get && printf \'username=%s\\npassword=%s\\n\' "$DEZAIGN_GIT_USERNAME" "$DEZAIGN_GIT_PASSWORD"; }; f',
  ]);
  const local = 'http://127.0.0.1:8080';
  assert.deepEqual(c.helperArguments(local), [
    '-c', 'credential.helper=',
    '-c', 'credential.http://127.0.0.1:8080.helper=!f() { test "$1" = get && printf \'username=%s\\npassword=%s\\n\' "$DEZAIGN_GIT_USERNAME" "$DEZAIGN_GIT_PASSWORD"; }; f',
    '-c', 'http.http://127.0.0.1:8080.proxy=',
  ]);
  assert.deepEqual(c.helperEnvironment(PAIR), { DEZAIGN_GIT_USERNAME: 'ana', DEZAIGN_GIT_PASSWORD: PAIR.password });
  assert.deepEqual({ ...c.NETWORK_ENVIRONMENT }, { GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });
  assert.equal(Object.isFrozen(c.NETWORK_ENVIRONMENT), true);
});

test('what git says when it needs a sign-in, and what is none', () => {
  const needed = [
    "fatal: could not read Username for 'https://h.test': terminal prompts disabled",
    "fatal: could not read Password for 'https://ana@h.test': terminal prompts disabled",
    "remote: no\nfatal: Authentication failed for 'https://h.test/r.git/'",
    "fatal: unable to access 'https://h.test/r.git/': The requested URL returned error: 403",
  ];
  for (const said of needed) assert.equal(c.needsSignIn(said, ORIGIN), true, said);
  // the address git quotes is compared by origin: its user name, port and letter case
  assert.equal(c.needsSignIn("fatal: could not read Password for 'https://ana%40x@H.test:443': terminal prompts disabled", ORIGIN), true);
  for (const asked of ['https://other.test', 'https://h.test:8443', 'http://h.test', 'https://ana@other.test', 'https://h\u00e9.test', '']) {
    assert.equal(c.needsSignIn(`fatal: could not read Username for '${asked}': terminal prompts disabled`, ORIGIN), false, asked);
  }
  const other = [
    "fatal: unable to access 'https://h.test/r.git/': The requested URL returned error: 404",
    "fatal: repository 'https://h.test/r.git/' not found",
    'git@h.test: Permission denied (publickey).\nfatal: Could not read from remote repository.',
    ' ! [rejected] a -> a (non-fast-forward)',
    '',
  ];
  for (const said of other) assert.equal(c.needsSignIn(said, ORIGIN), false, said);
});

test('the secret is taken out of a text: as written, encoded as in an address, and as a request header', () => {
  // base64 of the UTF-8 bytes of "ana:p%/@é invented"
  const header = 'YW5hOnAlL0DDqSBpbnZlbnRlZA==';
  assert.equal(c.withoutSecret(`a ${PAIR.password} b p%25%2F%40%C3%A9%20invented c Basic ${header} ${PAIR.password}`, PAIR), 'a *** b *** c Basic *** ***');
  assert.equal(c.withoutSecret('nothing here, ana', PAIR), 'nothing here, ana');
  assert.equal(c.withoutSecret(PAIR.password, null), PAIR.password);
  assert.equal(c.withoutSecret('x \ud800 y', { username: 'ana', password: '\ud800' }), 'x *** y');
});

test('the rule of the private files is added at the end of a .gitignore, unless it is its last line', () => {
  const cases: [string, string][] = [
    ['', '.dezaign-*\n'],
    ['a', 'a\n.dezaign-*\n'],
    ['a\n', 'a\n.dezaign-*\n'],
    ['a\r\nb', 'a\r\nb\r\n.dezaign-*\r\n'],
    ['.dezaign-*\n!.dezaign-credentials\n', '.dezaign-*\n!.dezaign-credentials\n.dezaign-*\n'],
    ['a\n.dezaign-*\n', 'a\n.dezaign-*\n'],
    ['.dezaign-*', '.dezaign-*'],
  ];
  for (const [before, after] of cases) assert.equal(c.withPrivateRule(before), after, JSON.stringify(before));
});

test('what is asked and said, word for word', () => {
  assert.equal(c.signInQuestion(ORIGIN), 'git could not sign in to https://h.test. Give a token (t), or a user name and a password (p)? Used for this run only. Anything else stops. [t/p] ');
  assert.deepEqual([c.TOKEN_QUESTION, c.USER_NAME_QUESTION, c.PASSWORD_QUESTION], ['Token (not shown): ', 'User name: ', 'Password (not shown): ']);
  assert.equal(c.savedRefusedLine(ORIGIN), 'https://h.test refused what .dezaign-credentials holds for it.');
  assert.equal(c.saveQuestion(ORIGIN, '/d/.dezaign-credentials', false), 'Save it for https://h.test in /d/.dezaign-credentials? Plain text, readable by who can read your files; ignored by git and never delivered. [y/N] ');
  assert.equal(c.ignoreRuleAddedLine('/d/.gitignore'), 'Added .dezaign-* to /d/.gitignore.');
  assert.equal(c.SAVED_LINE, 'Saved in .dezaign-credentials (ignored by git). Remove the file to forget it.');
  assert.equal(c.NOT_IGNORED_LINE, 'Not saved: git does not ignore .dezaign-credentials here. Add .dezaign-* to .gitignore, then try again.');
  assert.equal(c.saveQuestion(ORIGIN, '/d/f', true), 'Save it for https://h.test in /d/f? It replaces what the file holds for it. Plain text, readable by who can read your files; ignored by git and never delivered. [y/N] ');
  assert.equal(c.gitSaidLine('fatal: x\n'), 'git said:\nfatal: x');
  assert.equal(c.notCheckedLine('fatal: https://ana@h.test/r\n'), 'Not saved: git could not check .dezaign-credentials here:\nfatal: https://h.test/r');
});

test('a refusal says what was refused, without the secret; a refused token says what to do when a host needs a user name', () => {
  const hint = '\nSome hosts need a given user name: run it again, choose "user name and password" (p), and give the token as the password.';
  assert.equal(c.signInRefusedMessage(ORIGIN, TOKEN, false, 'said tok-invented'), `https://h.test refused the token:\nsaid ***${hint}`);
  assert.equal(c.signInRefusedMessage(ORIGIN, PAIR, false, 'said'), 'https://h.test refused the user name and password:\nsaid');
  assert.equal(c.signInRefusedMessage(ORIGIN, PAIR, true, 'said'), 'https://h.test refused what .dezaign-credentials holds for it:\nsaid');
  // a trace line repeats the address as design.json writes it, with a token as its user name
  assert.equal(c.signInRefusedMessage(ORIGIN, PAIR, false, "trace: run_command: git-remote-https origin https://tok-in-address@h.test/r"), 'https://h.test refused the user name and password:\ntrace: run_command: git-remote-https origin https://h.test/r');
  assert.equal(c.signInRefusedMessage(ORIGIN, TOKEN, true, 'said'), `https://h.test refused what .dezaign-credentials holds for it:\nsaid${hint}`);
});

test('what stops a run that cannot sign in, word for word', () => {
  assert.equal(c.signInNeededMessage(ORIGIN, 'fatal: https://ana@h.test/r\n'), 'git could not sign in to https://h.test, and nobody can be asked here (no terminal, or --yes). Sign in with git, run npx dezaign deliver in a terminal without --yes, or write .dezaign-credentials next to design.json: { "https://h.test": { "token": "…" } } or { "https://h.test": { "username": "…", "password": "…" } }. Keep it out of git (.dezaign-* in .gitignore).\ngit said:\nfatal: https://h.test/r');
  assert.equal(c.SIGN_IN_STOPPED_MESSAGE, 'stopped: no credentials were given.');
  assert.equal(c.TRACKED_MESSAGE, '.dezaign-credentials is tracked by git: run git rm --cached on it, ignore it (.dezaign-*), and revoke what it holds if it was ever committed.');
});

test('a failure that saving may meet is a line that names the file; a defect is none', () => {
  assert.equal(c.notSavedLine('.gitignore', Object.assign(new Error('x'), { code: 'EACCES' })), 'Not saved: .gitignore could not be read or written (EACCES).');
  assert.equal(c.notSavedLine('.gitignore', new Error('Path not allowed: .gitignore')), 'Not saved: .gitignore could not be read or written (path not allowed).');
  assert.equal(c.notSavedLine('.gitignore', c.credentialsDamagedError()), `Not saved: ${DAMAGED}`);
  assert.deepEqual([new TypeError('Path not'), new Error('x'), 'Path not allowed: x', null].map((error) => c.notSavedLine('f', error)), [null, null, null, null]);
});

test('no repository is git saying so, and nothing else', () => {
  const none = 'fatal: not a git repository (or any of the parent directories): .git';
  assert.deepEqual([c.isNoRepository(128, none), c.isNoRepository(128, "fatal: detected dubious ownership in repository at '/d'"), c.isNoRepository(128, 'fatal: not a git repository: /d/.git/worktrees/x'), c.isNoRepository(1, none), c.isNoRepository(null, none)], [true, false, false, false, false]);
  assert.deepEqual([c.ENGLISH_ENVIRONMENT, c.TRACKED_PATHSPEC], [{ LC_ALL: 'C' }, ':(icase).dezaign-credentials']);
});

test('the file the shipped skill shows is one the toolkit reads (CR-79)', () => {
  const skill = readFileSync(new URL('../../.agents/skills/design-toolkit/SKILL.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const blocks = [...skill.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1]!).filter((block) => block.includes('"https://'));
  assert.equal(blocks.length, 1);
  assert.deepEqual(['https://github.com', 'https://git.example.com'].map((origin) => c.savedCredential(blocks[0]!, origin)), [
    { username: 'x-access-token', password: 'the token of the person' },
    { username: 'the user name', password: 'the password' },
  ]);
});
