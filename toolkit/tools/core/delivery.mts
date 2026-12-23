// Pure rules of `npm run deliver` / `deliver pull`: reading the arguments, checking what is asked against design.json
// "delivery", where each part goes, which parts travel together, whether two file maps are the same. No I/O (app/deliver does
// the files, git and the questions).
import { flagsOf, isDryRunFromNpm, isNpmOptionOff, npmDryRunLine, readArguments, valueOf, wordsOf } from './command-line.mjs';
import type { AcceptedArguments } from './command-line.mjs';
import { DesignError } from './errors.mjs';
import { DELIVERY_PARTS, LAYOUT, UI_LAYOUT, cleanSegments, isGitFolder, joinPath, uiPath, isTemporaryName } from './layout.mjs';
import type { Change } from './journal.mjs';
import type { Delivery, DeliveryPart, DeliveryTarget, DesignConfig } from '../../lib/core/design-config.js';

/** path -> hash of a file. */
export type Hashes = Record<string, string>;

/** What the delivery of a part kept of its last run (.delivery/), not checked. */
export interface Baseline {
  delivered?: Hashes;
  before?: Hashes;
  /** the branch of the last delivery, null after a pull */
  branch?: string | null;
}

/** What a delivery adds, changes and removes. */
export interface Summary {
  added: string[];
  changed: string[];
  removed: string[];
}

/** The parts that can be delivered: the parts of the design, then the toolkit itself. */
export const PARTS = Object.freeze([...DELIVERY_PARTS, 'toolkit']);

const DELIVERY_ARGUMENTS: AcceptedArguments = {
  flags: ['--dry-run', '--yes', '--no-pr'],
  values: { '--message': '"New home page"' },
  hint: 'options: --dry-run, --yes, --no-pr, --message <text>',
};

/** `npm_config_dry_run` and `npm_config_pr`, set when `--dry-run` or `--no-pr` was given to npm itself. */
export interface NpmDeliveryOptions {
  dryRun?: string | undefined;
  pr?: string | undefined;
}

/**
 * The arguments of the command: its flags, --message <text>, `pull` first, the parts asked (one word each or separated by
 * commas). Any other option is refused.
 * @returns `dryRunFromNpm`: the dry run comes from npm alone, not from the command line
 */
export function parseArguments(args: string[], npm: NpmDeliveryOptions = {}) {
  const read = readArguments(args, DELIVERY_ARGUMENTS);
  const flags = new Set(flagsOf(read));
  const dryRunFromNpm = isDryRunFromNpm(flags.has('--dry-run'), npm.dryRun);
  if (dryRunFromNpm) flags.add('--dry-run');
  if (isNpmOptionOff(npm.pr)) flags.add('--no-pr');
  const customMessage = valueOf(read, '--message') ?? null;
  const words = wordsOf(read);
  const pulling = words[0] === 'pull';
  const asked = (pulling ? words.slice(1) : words).flatMap((word) => word.split(',')).map((word) => word.trim()).filter(Boolean);
  return { flags, customMessage, pulling, asked, dryRunFromNpm };
}

/** Checks the request against the configuration; throws the first problem, with the text the command prints. */
export function checkRequest({ delivery, asked, pulling, packaged }: { delivery?: Delivery; asked: string[]; pulling: boolean; packaged: boolean }) {
  const word = pulling ? 'pull' : 'deliver';
  if (!delivery?.repository && !Object.values(delivery?.parts ?? {}).some((part) => part?.repository)) {
    throw new DesignError('delivery-config', 'no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")');
  }
  if (!asked.length) throw new DesignError('delivery-nothing-asked', `say what to ${word}: ${[...PARTS, 'all'].join(', ')} (several: ui documents)`);
  const unknown = asked.filter((part) => part !== 'all' && !PARTS.includes(part));
  if (unknown.length) throw new DesignError('delivery-unknown-part', `unknown part: ${unknown.join(', ')} (${[...PARTS, 'all'].join(', ')})`);
  if (asked.includes('toolkit') && asked.length > 1) throw new DesignError('delivery-toolkit-alone', 'the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
  if (asked.includes('toolkit') && packaged) throw new DesignError('delivery-toolkit-packaged', 'the toolkit is installed as a package here: the developers update it with npm (npm install --save-dev dezaign-toolkit@latest in the folder of the package.json that has the toolkit), it is not delivered');
}

/** The parts to consider: the ones asked, or with `all` every design part not turned off in "features" plus the others asked. */
export function candidateParts(asked: string[], features: DesignConfig['features']): string[] {
  const all = asked.includes('all');
  return [...new Set(all ? [...DELIVERY_PARTS.filter((name) => features?.[name] !== false), ...asked.filter((name) => name !== 'all')] : asked)];
}

/** The error text of a part with nothing here when it was asked by its name. */
export const noLocalPart = (part: string, pulling: boolean) => `there is no content/${part}/ here: nothing to ${pulling ? 'pull into' : 'deliver'}${pulling ? ' (create the folder first)' : ''}`;
/** The note of a part with nothing here that `all` skips. */
export const skippedPart = (part: string, pulling: boolean) => `${part}: no content/${part}/ here, not ${pulling ? 'pulled' : 'sent'}.`;

/** Whether a repository is a local path (not a URL). */
export const isLocal = (url: string) => /^(\.|\/|[A-Za-z]:[\\/])/.test(url);

// the `.` and empty segments of a folder of design.json are dropped, as the join of 0.1.x did ('' is the root of the repository)
const folderOf = (delivery: DeliveryTarget, own: DeliveryTarget) => cleanSegments(own.folder ?? delivery.folder ?? 'design');

/** The error of a part whose path is the root of the developers' repository: it would own every file there. */
export const deliveryPathRootError = (part: string) => new DesignError('delivery-path-root', `${part}: its path in design.json "delivery" is the root of the developers' repository: give it a folder of its own, for example "paths": { "${part}": "design-${part}" }`, { part });

/** The error of a path of design.json "delivery" that leaves the developers' repository or enters git's own folder. */
export const deliveryPathUnsafeError = (part: string, path: string) => new DesignError('delivery-path-unsafe', `${part}: "${path}" in design.json "delivery" is not a safe path (".." and ".git" are refused)`, { part, path });

// `\` separates folders too on Windows
const isUnsafePath = (path: string) => path.split(/[\\/]/).some((segment) => segment === '..' || isGitFolder(segment));

/** The folder of the developers' repository that holds the design: <folder>/content, or <folder> when the toolkit is a package there. */
export function designFolder(delivery: DeliveryTarget, own: DeliveryTarget = {}) {
  const folder = folderOf(delivery, own);
  return (own.layout ?? delivery.layout) === 'package' ? folder : joinPath(folder, 'content');
}

/** Where a part goes: repository (with `local` telling a path to resolve), branch, folder, host and path. */
export function targetOf(delivery: Delivery, part: string) {
  const own: DeliveryPart = delivery.parts?.[part] ?? {};
  const repository = own.repository ?? delivery.repository;
  if (!repository) throw new DesignError('delivery-no-repository', `${part}: no repository for it in design.json "delivery" (nor "parts.${part}.repository")`, { part });
  const path = cleanSegments(own.path ?? delivery.paths?.[part] ?? joinPath(designFolder(delivery, own), part));
  // the toolkit part goes by `folder`, not by a path of its own
  if (!path && part !== 'toolkit') throw deliveryPathRootError(part);
  const folder = folderOf(delivery, own);
  // the design folder is made from `folder`: checking it covers both
  for (const written of [folder, path]) if (isUnsafePath(written)) throw deliveryPathUnsafeError(part, written);
  return {
    repository,
    local: isLocal(repository),
    base: own.base ?? delivery.base ?? 'main',
    folder,
    host: own.host ?? delivery.host ?? null,
    path,
  };
}

/**
 * The parts that go to the same repository and branch travel together: one clone, one branch, one pull request.
 * @param targetFor the target of a part; `url` is its repository, resolved by the caller when local
 */
export function groupParts<T extends { url: string; base: string }>(parts: string[], targetFor: (part: string) => T) {
  const groups: { target: T; parts: string[] }[] = [];
  for (const part of parts) {
    const target = targetFor(part);
    const group = groups.find((item) => item.target.url === target.url && item.target.base === target.base);
    if (group) group.parts.push(part);
    else groups.push({ target, parts: [part] });
  }
  return groups;
}

/** Whether two maps (path -> hash) hold the same entries; false when one is missing. */
export const same = (a: Hashes | null | undefined, b: Hashes | null | undefined) => Boolean(a && b && Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value));

/** The folders of the package the toolkit part delivers. */
export const TOOLKIT_FOLDERS = Object.freeze(['toolkit', '.agents']);
/** Whether a file at the root of the package goes with the toolkit part (the READMEs, the licence, the package and git files). */
export const isToolkitRootFile = (name: string) => /^(README.*\.md|LICENSE|package(-lock)?\.json|\.gitignore|\.gitattributes)$/.test(name);

/** Whether a target path is inside one of the folders a part owns. */
export const isOwned = (owned: readonly string[], target: string) => owned.some((dir) => target.startsWith(`${dir}/`));

const UTF8 = new TextDecoder('utf-8', { ignoreBOM: true });

/**
 * What a file's fingerprint is computed from: a text file's text with LF newlines (git may write CRLF on one side, LF on the other;
 * a byte order mark stays in the text), any other file's bytes. A file is text when its first 8000 bytes hold no zero.
 */
export const hashInput = (bytes: Uint8Array): string | Uint8Array => (bytes.subarray(0, 8000).includes(0) ? bytes : UTF8.decode(bytes).replace(/\r\n/g, '\n'));

/** The targets whose hash differs between two maps (path -> hash), the ones of `remote` first. */
export const differing = (remote: Hashes, local: Hashes) => [...new Set([...Object.keys(remote), ...Object.keys(local)])].filter((target) => remote[target] !== local[target]);

/**
 * Of `targets`, the ones a part removes from a side: absent from `other`, in a folder the part owns. A pull: of what differs, what the
 * developers do not have; a delivery: of what they have, what is not here.
 */
export const ownedAndAbsent = (targets: string[], other: Hashes, owned: string[]) => targets.filter((target) => other[target] === undefined && isOwned(owned, target));

/** Whether a pull leaves nothing of the part's folders here: it deletes files and the developers have none in those folders. */
export const isEmptiedByPull = (remote: Hashes, owned: string[], deleted: string[]) => deleted.length > 0 && !Object.keys(remote).some((target) => isOwned(owned, target));

/** The files that changed in the developers' copy since this repository saw it (neither the delivered nor the earlier version). */
export function changedSinceBaseline(remote: Hashes, baseline: Baseline) {
  const known = baseline.delivered ?? {};
  return [...new Set([...Object.keys(remote), ...Object.keys(known)])].filter((target) => remote[target] !== known[target] && remote[target] !== baseline.before?.[target]);
}

/** Whether the developers' copy is neither the one before the last delivery nor the one delivered (the baseline is null before any). */
export const copyChanged = (baseline: Baseline | null, remote: Hashes) => Boolean(baseline) && !same(remote, baseline!.before) && !same(remote, baseline!.delivered); // `!`: Boolean() does not narrow

/** Whether this very content is delivered already and waits for its merge (the developers' copy is still the one before it). */
// `!`: as above
export const waitingForMerge = (baseline: Baseline | null, local: Hashes, remote: Hashes) => Boolean(baseline) && same(local, baseline!.delivered) && same(remote, baseline!.before) && !same(baseline!.before, baseline!.delivered);

/** What a delivery adds, changes and removes in the developers' copy (maps of path -> hash). */
export function summaryOf(local: Hashes, remote: Hashes): Summary {
  return {
    added: Object.keys(local).filter((target) => !(target in remote)),
    changed: Object.keys(local).filter((target) => target in remote && remote[target] !== local[target]),
    removed: Object.keys(remote).filter((target) => !(target in local)),
  };
}

/** Whether a summary has nothing to deliver. */
export const isEmptySummary = ({ added, changed, removed }: Summary) => !added.length && !changed.length && !removed.length;
/** The count line of a part. */
export const countLine = (part: string, { added, changed, removed }: Summary) => `${part}: ${added.length} added, ${changed.length} changed, ${removed.length} removed`;
/** The lines of a dry run for a part: + added, ~ changed, - removed. */
export const dryRunLines = (part: string, { added, changed, removed }: Summary) => [...added.map((target) => `+ ${target}`), ...changed.map((target) => `~ ${target}`), ...removed.map((target) => `- ${target}`)].map((line) => `  ${part} ${line}`);

/** The notes of what is still open in the design (changes in progress, open comments), or an empty list. */
export function openNotes(changes: Change[], openComments: unknown[]): string[] {
  const open = changes.filter((change) => change.status !== 'done');
  return [
    open.length && `changes still in progress: ${open.map((change) => change.id ?? change.file).join(', ')}`,
    openComments.length && `open review comments: ${openComments.length}`,
  ].filter(Boolean) as string[]; // the falsy entries (0) are filtered out
}

/** The time stamp of a branch name, from an ISO date: yyyymmddhhmm. */
export const stampOf = (iso: string) => iso.slice(0, 16).replace(/[-:T]/g, '');

/** The name of the delivery branch (`done`: the changes done; a single one with an id is named at the end). */
export const branchName = (parts: string[], stamp: string, done: Change[]) => `design/${parts.length === DELIVERY_PARTS.length ? 'all' : parts.join('-')}-${stamp}${done.length === 1 && done[0]!.id ? `-${done[0]!.id.toLowerCase()}` : ''}`; // `!`: one change

/** The first line of the commit and of the pull request. */
export const deliveryTitle = (customMessage: string | null | undefined, parts: string[], done: Change[]) => customMessage ?? `design: deliver ${parts.join(', ')}${done.length ? ` (${done.map((change) => change.id).filter(Boolean).join(', ')})` : ''}`;

/** The body of the commit and of the pull request. */
export function deliveryBody(asked: string[], summaries: (Summary & { part: string })[], done: Change[]) {
  return [
    `Delivered from the design repository with npm run deliver -- ${asked.join(' ')}.`,
    '',
    ...summaries.map((summary) => `- ${countLine(summary.part, summary)}`),
    ...(done.length ? ['', `Design changes (content/${uiPath(UI_LAYOUT.changes)}/):`, ...done.map((change) => `- ${change.id ?? change.file}: ${change.title ?? ''} (design: ${change.design ?? '?'})`)] : []),
  ].join('\n');
}

/** The text of the baseline file of a part: what was there before, what was delivered, and where. */
export const baselineText = ({ repository, base, branch, updated, before, delivered }: Baseline & { repository: string; base: string; branch: string | null; updated: string }) => `${JSON.stringify({ repository: withoutCredentials(repository), base, branch, updated, before, delivered }, null, 2)}\n`;

// -- what the command says and asks (the texts of 0.1.x, one function per line; the use case only orders them)

/** Whether an answer to a question of the command is a yes: y, yes, o or oui, whatever the case and the spaces around. */
export const isYesAnswer = (answer: string) => ['y', 'yes', 'o', 'oui'].includes(answer.trim().toLowerCase());
/** The question as it is asked on the terminal (the answer is typed after the space). */
export const confirmPrompt = (question: string) => `${question} [y/N] `;

/**
 * A text without the user name and the token a repository URL may carry (`https://user:token@host/x` shows `https://host/x`): every
 * message that shows a repository goes through it, so a secret kept in design.json is never printed. What a delivery keeps goes
 * through it too. It cuts from :// up to the last @ before the first /, an ASCII space, a tab or a line break, so a password written
 * with an @ or a Unicode space is wholly removed. A third slash is passed over, except after `file` (the path of a local file). No scheme
 * is scanned, so the time stays linear.
 */
export const withoutCredentials = (text: string) => text.replace(/((?<!\bfile):\/\/\/?|:\/\/)[^\t-\r /]+@/gi, '$1');

/** The text of a baseline file without the credentials an earlier version kept in its repository address (the rest as it is). */
export const cleanedBaseline = (text: string) =>
  text.replace(/("repository"\s*:\s*)("(?:[^"\\]|\\.)*")/g, (_, key: string, value: string) => `${key}${withoutCredentials(value)}`);

/** The line said when the credentials an earlier version kept are removed. */
export const credentialsRemovedLine = (part: string) =>
  `${part}: the user name, password or token of the repository address was removed from ${LAYOUT.delivery}/${part}.json. If a password or token was there and the file was ever committed, revoke it: git's history still holds it.`;

const percentDecoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return text;
  }
};

/**
 * What a program that was given `address` said, without the credentials: those of the addresses it writes with their scheme, and the
 * `user:password@` of `address` that it repeats without one (ssh names whom it refuses so), as written and with its %xx read. A user
 * name alone stays there (`git@github.com: Permission denied`).
 */
export const withoutSecretsOf = (output: string, address: string) => {
  const said = withoutCredentials(output);
  const written = /:\/\/([^\t-\r /]+)@/.exec(address)?.[1];
  if (!written?.includes(':')) return said;
  return [written, percentDecoded(written)].reduce((text, userInfo) => text.replaceAll(`${userInfo}@`, ''), said);
};

/** The line said when a record that holds credentials, of a part not asked, cannot be written (`code`: the system's). */
export const credentialsKeptLine = (part: string, code: string) =>
  `${part}: ${LAYOUT.delivery}/${part}.json still holds the user name, password or token of the repository address and could not be written (${code}): remove it by hand.`;

/** The line said when the record of a part not asked cannot be read (`code`: the system's). */
export const baselineUnreadLine = (part: string, code: string) =>
  `${part}: ${LAYOUT.delivery}/${part}.json could not be read (${code}), so it was not checked for a user name, password or token of the repository address.`;

/** The lines of the output of the check that are errors (they start with `error`). */
export const errorLinesOf = (output: string) => output.split('\n').filter((line) => line.startsWith('error'));

/** The ISO 8601 date of a time in milliseconds since 1970 (UTC). */
export const isoOf = (milliseconds: number) => new Date(milliseconds).toISOString();

/** The question about the open changes and comments. */
export const stillOpenQuestion = (notes: string[]) => `Still open: ${notes.join('; ')}. Deliver anyway?`;
/** The line before a repository is cloned. */
export const readingLine = (repository: string, base: string, parts: string[]) => `Reading ${withoutCredentials(repository)} (${base}) for ${parts.join(', ')}…`;

/** The line of a pull with nothing to change. */
export const alreadySameLine = (part: string) => `${part}: already the same as the developers' version.`;
/** The lines naming the files of a part that differ from the developers' version; the ones in `deleted` are marked. */
export const differLines = (part: string, changed: string[], deleted: string[]) => {
  const marked = new Set(deleted);
  const count = marked.size ? `, ${marked.size} of them to be deleted here` : '';
  return `${part}: ${changed.length} file(s) differ from the developers' version${count}:\n${changed.map((target) => `  ${target}${marked.has(target) ? ' (to be deleted)' : ''}`).join('\n')}`;
};
/** The line of a pull that empties a part here (`owned`: the folders of the part). */
export const emptiedLine = (part: string, owned: string[]) => `${part}: the developers' repository has no file in ${owned.join(', ')}: the pull empties this part here. If that is not expected, check "delivery" in design.json.`;
const PULL_DRY_RUN_LINE = 'Dry run: nothing changed here.';
/** The last line of a dry run of a pull. */
export const pullDryRunLine = (fromNpm: boolean) => (fromNpm ? npmDryRunLine('nothing changed here', 'pull') : PULL_DRY_RUN_LINE);
/** The question before a pull replaces files here, naming how many it deletes here when it deletes some. */
export const pullQuestion = (deleted: number) => `Replace them here with the developers' version${deleted ? `, and delete ${deleted} file(s) here` : ''}?`;
/** The line of a pull that failed while it changed the files of a part here (the error follows it). */
export const pullStoppedLine = (part: string) => `${part}: the pull stopped before its end: some files may already be deleted or replaced here. Run it again once the cause is fixed.`;
/** The line after a pull. */
export const pulledLine = (part: string) => `${part}: pulled. Look at the change (git diff), run npm run check, and commit it here.`;

/** The question before a delivery replaces a copy this repository never delivered nor pulled. */
export const replaceQuestion = (part: string, count: number) => `${part}: the developers' repository already has ${count} file(s) there and this repository never delivered nor pulled it. Replace them?`;
/** The line of a part delivered already and waiting for its merge (`branch` is null or absent when the baseline names none). */
export const alreadyDeliveredLine = (part: string, branch: string | null | undefined) => `${part}: already delivered${branch ? ` (branch ${branch})` : ''}, waiting for its merge.`;
/** The note when the developers' toolkit is not the one of this package. */
export const OTHER_TOOLKIT_LINE = "Note: the developers' toolkit is another version than yours. Deliver it apart when they agree: npm run deliver -- toolkit";
/** The line when the developers already have this version. */
export const NOTHING_TO_DELIVER_LINE = 'Nothing to deliver: the developers already have this version.';
const DELIVER_DRY_RUN_LINE = 'Dry run: nothing was sent.';
/** The last line of a dry run of a delivery. */
export const deliverDryRunLine = (fromNpm: boolean) => (fromNpm ? npmDryRunLine('nothing was sent', 'deliver') : DELIVER_DRY_RUN_LINE);
/** The line before the branch is pushed. */
export const sendingLine = (branch: string) => `Sending the branch ${branch}…`;
/** The line of a branch sent with no pull request asked for. */
export const sentNoPullRequestLine = (branch: string, repository: string) => `Branch ${branch} sent to ${withoutCredentials(repository)} (no pull request, as asked).`;
/** The line of a pull request opened (its address as the tool printed it). */
export const pullRequestOpenedLine = (output: string) => `Pull request opened: ${withoutCredentials(output.trim())}`;
/** The line of a branch sent whose pull request the person opens (`program` is the tool that was tried, or null). */
export const branchSentLine = (branch: string, base: string, program: string | null, repository: string) => `Branch ${branch} sent. Open its pull request into ${base}${program ? ` (${program} is not installed or not signed in)` : ''} on ${withoutCredentials(repository)}.`;

/**
 * Whether a file of a tree is one of the design: git's own folder (of a repository nested in it) and the temporary file a
 * killed write left are not sent, nor read in the developers' copy.
 */
export function isDeliverable(path: string) {
  const segments = path.split('/');
  // `!`: a split gives at least one segment
  return !segments.some(isGitFolder) && !isTemporaryName(segments.at(-1)!);
}

/** Of the files of a folder that a pull must replace with a file, the ones it does not delete (the names compared as Windows and macOS open them). */
export const keptUnder = (files: string[], deleted: string[]) => files.filter((file) => !deleted.some((gone) => mayBeSameName(gone, file)));

/** Whether two names may be one for a file system that takes no account of letter case nor of how an accent is written (Windows, macOS). */
export const mayBeSameName = (first: string, second: string) => first.normalize('NFC').toLowerCase() === second.normalize('NFC').toLowerCase();
