// Pure rules of the credentials `deliver` asks for when git cannot sign in by itself (DT-116): which addresses may be given a
// secret, the local file that keeps it, how git receives it, and what is said. No I/O (app/deliver does the file, git and the
// questions). No message, parameter nor cause made here holds a secret.
import { withoutCredentials } from './delivery.mjs';
import { DesignError } from './errors.mjs';
import { LAYOUT, PRIVATE_FILES } from './layout.mjs';
import { newlineOf } from './tree.mjs';

export interface Credential {
  username: string;
  password: string;
}

/** What the person gives: a token alone, or a user name and a password. */
export type CredentialKind = 'token' | 'password';

/** The user name sent with a token: the usual hosts take any name with a personal token. */
export const TOKEN_USER = 'x-access-token';
const isToken = (credential: Credential) => credential.username === TOKEN_USER;

// The addresses that may be given a secret are written with their scheme (git reads `https:host` as another thing), with no
// backslash nor space (which the URL standard and git do not read the same way).
const WEB_ADDRESS = /^https?:\/\/[^\s\\]+$/i;
// The characters of a host: the origin goes into the name of a git setting, where `=` would end the name and `*` match any host
const HOST = /^(?:[a-z0-9._-]+|\[[0-9a-f:.]+\])$/;
/** The hosts a secret may be sent to over http://: it does not leave the machine. */
const LOCAL_HOSTS: readonly string[] = Object.freeze(['localhost', '127.0.0.1', '[::1]']);

/**
 * The origin (`https://host[:port]`) a secret may be sent to for a repository, null when none may: not https://, http:// to
 * another machine, ssh, a local path, an address that already holds a password, or a host that is not written as it is read.
 * A user name alone is left out.
 */
export function signInOrigin(address: string): string | null {
  if (!WEB_ADDRESS.test(address)) return null;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.password || !HOST.test(url.hostname) || (url.protocol === 'http:' && !LOCAL_HOSTS.includes(url.hostname))) return null;
  return isHostAsWritten(address, url.hostname) ? url.origin : null;
}

// git compares the host as it is written: one the URL standard rewrites (not ASCII, percent-encoded, a short IPv4 address)
// would never be given the secret, and the person would read that it was refused
function isHostAsWritten(address: string, hostname: string) {
  // `!`: the address has passed WEB_ADDRESS
  const authority = /^https?:\/\/([^/?#]*)/i.exec(address)![1]!;
  const host = authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '');
  // ASCII is asked first: lower case turns some other letters into ASCII ones (the Kelvin sign into k)
  return /^[\x21-\x7e]*$/.test(host) && host.toLowerCase() === hostname;
}

/** The kind the person chose (t or token, p or password), null for any other answer: the run stops. */
export function kindAnswer(answer: string): CredentialKind | null {
  const said = answer.trim().toLowerCase();
  if (said === 't' || said === 'token') return 'token';
  return said === 'p' || said === 'password' ? 'password' : null;
}

// git's helper protocol is one value a line, ended by NUL: a value that holds one of these would say something else
const fitsGit = (value: string) => value !== '' && !/[\0\r\n]/.test(value);

/**
 * The credential made of what was typed or pasted, trimmed; null when a part is empty or holds a line break or a NUL.
 * @param username not read for a token
 */
export function credentialOf(kind: CredentialKind, username: string, secret: string): Credential | null {
  const credential = { username: kind === 'token' ? TOKEN_USER : username.trim(), password: secret.trim() };
  return fitsGit(credential.username) && fitsGit(credential.password) ? credential : null;
}

/**
 * The error of a credentials file of another shape. It keeps no cause, against CR-89: the parser's error quotes the file, which
 * holds nothing but secrets.
 */
export const credentialsDamagedError = () =>
  new DesignError('delivery-credentials-damaged', `${LAYOUT.credentials} is not valid: { "https://host": { "token": "…" } } or { "https://host": { "username": "…", "password": "…" } } is expected. Its content is not shown.`);

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

// the entries of the file, by origin; a byte order mark, which some editors add, is left out
function entriesOf(text: string) {
  let entries: unknown;
  try {
    entries = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw credentialsDamagedError();
  }
  if (!isPlainObject(entries)) throw credentialsDamagedError();
  return entries;
}

/** The credential the file keeps for an origin, null when it has none; a file or an entry of another shape is an error. */
export function savedCredential(text: string, origin: string): Credential | null {
  const entries = entriesOf(text);
  if (!Object.hasOwn(entries, origin)) return null;
  const entry = entries[origin];
  if (!isPlainObject(entry)) throw credentialsDamagedError();
  const names = Object.keys(entry).sort().join();
  const { token, username, password } = entry;
  if (names === 'token' && typeof token === 'string' && fitsGit(token)) return { username: TOKEN_USER, password: token };
  if (names === 'password,username' && typeof username === 'string' && typeof password === 'string' && fitsGit(username) && fitsGit(password)) return { username, password };
  throw credentialsDamagedError();
}

/**
 * The text of the file with this credential for the origin, the other entries kept.
 * @param text the file as it is, null when there is none
 */
export function withSavedCredential(text: string | null, origin: string, credential: Credential): string {
  const entry = isToken(credential) ? { token: credential.password } : { username: credential.username, password: credential.password };
  // a computed name in a literal is a property of its own, whatever it is (`__proto__`)
  return `${JSON.stringify({ ...(text === null ? {} : entriesOf(text)), [origin]: entry }, null, 2)}\n`;
}

/** Added to the environment of the git commands that reach the repository: git never asks by itself, and says why in English. */
export const NETWORK_ENVIRONMENT = Object.freeze({ GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });

const USERNAME_VARIABLE = 'DEZAIGN_GIT_USERNAME';
const PASSWORD_VARIABLE = 'DEZAIGN_GIT_PASSWORD';
// git runs it with sh: it answers `get` only, so nothing is stored nor erased; `\n` is read by printf
const HELPER = `!f() { test "$1" = get && printf 'username=%s\\npassword=%s\\n' "$${USERNAME_VARIABLE}" "$${PASSWORD_VARIABLE}"; }; f`;

/**
 * The arguments, before the git command, that give it the credential of `helperEnvironment` for this origin only, and leave the
 * person's own credential helpers out. Over http:// (this machine only) no proxy is used: it would read the secret, sent in
 * clear. No secret is in them.
 */
export const helperArguments = (origin: string) => ['-c', 'credential.helper=', '-c', `credential.${origin}.helper=${HELPER}`, ...(origin.startsWith('http:') ? ['-c', `http.${origin}.proxy=`] : [])];

/** The variables the helper of `helperArguments` reads. */
export const helperEnvironment = (credential: Credential): Record<string, string> => ({ [USERNAME_VARIABLE]: credential.username, [PASSWORD_VARIABLE]: credential.password });

/**
 * Whether what git said (in English, see NETWORK_ENVIRONMENT) is a refusal to sign in to this origin over http. A sign-in git
 * asks for another address (after a redirect) is none, and so is a repository not found: git cannot tell a private one from a
 * wrong address.
 */
export const needsSignIn = (gitSaid: string, origin: string) =>
  /Authentication failed for '|The requested URL returned error: 403\b/.test(gitSaid) ||
  [...gitSaid.matchAll(/could not read (?:Username|Password) for '([^'\n]*)'/g)].some((asked) => signInOrigin(asked[1]!) === origin);

/** A text without the secret of a credential: as written, as an address writes it, and as the header of a request sends it. */
export function withoutSecret(text: string, credential: Credential | null): string {
  if (!credential) return text;
  const { username, password } = credential;
  const header = base64(`${username}:${password}`);
  return [header, encodeURIComponent(password.toWellFormed()), password].reduce((said, secret) => said.replaceAll(secret, '***'), text);
}

// without Node's Buffer (a core has no global of Node): the bytes of the UTF-8 text, one character each, in base64
const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

/** The text of a .gitignore that ignores the private files: the rule is added at the end, where it wins over the lines above. */
export function withPrivateRule(ignoreText: string): string {
  if (ignoreText.trimEnd().split(/\r?\n/).at(-1) === PRIVATE_FILES) return ignoreText;
  const end = newlineOf(ignoreText);
  return `${ignoreText}${ignoreText && !ignoreText.endsWith('\n') ? end : ''}${PRIVATE_FILES}${end}`;
}

// -- what is asked and said

/** The question when git cannot sign in: which kind of credential is given. */
export const signInQuestion = (origin: string) => `git could not sign in to ${origin}. Give a token (t), or a user name and a password (p)? Used for this run only. Anything else stops. [t/p] `;
export const TOKEN_QUESTION = 'Token (not shown): ';
export const USER_NAME_QUESTION = 'User name: ';
export const PASSWORD_QUESTION = 'Password (not shown): ';
/** What git said, as it may be shown: without what an address holds before its `@`. The secret is taken out by the caller. */
const reasonOf = (gitSaid: string) => withoutCredentials(gitSaid.trimEnd());
/** git's reason, said before the question and in the refusal when nobody can be asked. */
export const gitSaidLine = (gitSaid: string) => `git said:\n${reasonOf(gitSaid)}`;
/** Said before the question when the credential of the file was refused. */
export const savedRefusedLine = (origin: string) => `${origin} refused what ${LAYOUT.credentials} holds for it.`;

/**
 * The text of the refusal that stops the run. A refused token also says what to do for a host that wants a given user name.
 * @param fromFile the credential is the one the file keeps
 * @param gitSaid what git said; the secret, and what an address holds before its `@`, are taken out of it here
 */
export function signInRefusedMessage(origin: string, credential: Credential, fromFile: boolean, gitSaid: string) {
  const token = isToken(credential);
  const refused = fromFile ? `what ${LAYOUT.credentials} holds for it` : token ? 'the token' : 'the user name and password';
  const hint = token ? '\nSome hosts need a given user name: run it again, choose "user name and password" (p), and give the token as the password.' : '';
  return `${origin} refused ${refused}:\n${withoutCredentials(withoutSecret(gitSaid, credential))}${hint}`;
}

/** The refusal when git cannot sign in and nobody can be asked. */
export const signInNeededMessage = (origin: string, gitSaid: string) =>
  `git could not sign in to ${origin}, and nobody can be asked here (no terminal, or --yes). Sign in with git, run npx dezaign deliver in a terminal without --yes, or write ${LAYOUT.credentials} next to ${LAYOUT.designFile}: { "${origin}": { "token": "…" } } or { "${origin}": { "username": "…", "password": "…" } }. Keep it out of git (${PRIVATE_FILES} in .gitignore).\n${gitSaidLine(gitSaid)}`;
export const SIGN_IN_STOPPED_MESSAGE = 'stopped: no credentials were given.';
export const TRACKED_MESSAGE = `${LAYOUT.credentials} is tracked by git: run git rm --cached on it, ignore it (${PRIVATE_FILES}), and revoke what it holds if it was ever committed.`;

/** The offer to keep a credential git accepted (`path`: the file, absolute). */
export const saveQuestion = (origin: string, path: string, replaces: boolean) => `Save it for ${origin} in ${path}? ${replaces ? 'It replaces what the file holds for it. ' : ''}Plain text, readable by who can read your files; ignored by git and never delivered. [y/N] `;
/** The line when saving added the rule to the .gitignore of the design folder (`path`: that file). */
export const ignoreRuleAddedLine = (path: string) => `Added ${PRIVATE_FILES} to ${path}.`;
export const SAVED_LINE = `Saved in ${LAYOUT.credentials} (ignored by git). Remove the file to forget it.`;
export const NOT_IGNORED_LINE = `Not saved: git does not ignore ${LAYOUT.credentials} here. Add ${PRIVATE_FILES} to .gitignore, then try again.`;
/** The line when git cannot tell whether it tracks or ignores the file: nothing is written. */
export const notCheckedLine = (gitSaid: string) => `Not saved: git could not check ${LAYOUT.credentials} here:\n${reasonOf(gitSaid)}`;

/**
 * The line for a failure that saving may meet: a refusal of the toolkit, one of the system, or a path the files port does not
 * allow (a link that leads outside). Null for anything else, a defect.
 * @param file the file that was being read or written
 */
export function notSavedLine(file: string, error: unknown): string | null {
  if (error instanceof DesignError) return `Not saved: ${error.message}`;
  if (!(error instanceof Error)) return null;
  const reason = 'code' in error ? String(error.code) : error.message.startsWith('Path not allowed: ') ? 'path not allowed' : null;
  return reason === null ? null : `Not saved: ${file} could not be read or written (${reason}).`;
}

// -- the two questions git answers before a secret is used or saved

/** Added to the environment of those commands: the answer "no repository" is read in English. */
export const ENGLISH_ENVIRONMENT = Object.freeze({ LC_ALL: 'C' });
/** The file in any letter case, as Windows and macOS open it. */
export const TRACKED_PATHSPEC = `:(icase)${LAYOUT.credentials}`;
/**
 * Whether git said there is no repository here. Any other failure, a repository it refuses to read included, says nothing of the
 * file.
 */
export const isNoRepository = (status: number | null, gitSaid: string) => status === 128 && gitSaid.includes('not a git repository (or any');
