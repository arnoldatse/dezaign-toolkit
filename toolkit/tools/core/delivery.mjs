// Pure rules of `npm run deliver` / `deliver pull`: reading the arguments, checking what is asked against design.json
// "delivery", where each part goes, which parts travel together, whether two file maps are the same. No I/O (app/deliver does
// the files, git and the questions).
import { DesignError } from './errors.mjs';
import { DELIVERY_PARTS, UI_LAYOUT, cleanSegments, joinPath, uiPath } from './layout.mjs';

/** The parts that can be delivered: the parts of the design, then the toolkit itself. */
export const PARTS = Object.freeze([...DELIVERY_PARTS, 'toolkit']);

/**
 * The arguments of the command: flags (--x), --message <text>, `pull` first, the parts asked (one word each or separated by commas).
 * @param {string[]} args
 */
export function parseArguments(args) {
  const flags = new Set(args.filter((arg) => arg.startsWith('--') && arg !== '--message'));
  const messageIndex = args.indexOf('--message');
  const customMessage = messageIndex >= 0 ? args[messageIndex + 1] : null;
  const words = args.filter((arg, index) => !arg.startsWith('--') && (messageIndex < 0 || index !== messageIndex + 1));
  const pulling = words[0] === 'pull';
  const asked = (pulling ? words.slice(1) : words).flatMap((word) => word.split(',')).map((word) => word.trim()).filter(Boolean);
  return { flags, customMessage, pulling, asked };
}

/** Checks the request against the configuration; throws the first problem, with the text the command prints. */
export function checkRequest({ delivery, asked, pulling, packaged }) {
  const word = pulling ? 'pull' : 'deliver';
  if (!delivery?.repository && !Object.values(delivery?.parts ?? {}).some((part) => part?.repository)) {
    throw new DesignError('delivery-config', 'no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")');
  }
  if (!asked.length) throw new DesignError('delivery-nothing-asked', `say what to ${word}: ${[...PARTS, 'all'].join(', ')} (several: ui documents)`);
  const unknown = asked.filter((part) => part !== 'all' && !PARTS.includes(part));
  if (unknown.length) throw new DesignError('delivery-unknown-part', `unknown part: ${unknown.join(', ')} (${[...PARTS, 'all'].join(', ')})`);
  if (asked.includes('toolkit') && asked.length > 1) throw new DesignError('delivery-toolkit-alone', 'the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
  if (asked.includes('toolkit') && packaged) throw new DesignError('delivery-toolkit-packaged', 'the toolkit is installed as a package here: the developers update it with npm (npm update dezaign), it is not delivered');
}

/** The parts to consider: the ones asked, or with `all` every design part not turned off in "features" plus the others asked. */
export function candidateParts(asked, features) {
  const all = asked.includes('all');
  return [...new Set(all ? [...DELIVERY_PARTS.filter((name) => features?.[name] !== false), ...asked.filter((name) => name !== 'all')] : asked)];
}

/** The error text of a part with nothing here when it was asked by its name. */
export const noLocalPart = (part, pulling) => `there is no content/${part}/ here: nothing to ${pulling ? 'pull into' : 'deliver'}${pulling ? ' (create the folder first)' : ''}`;
/** The note of a part with nothing here that `all` skips. */
export const skippedPart = (part, pulling) => `${part}: no content/${part}/ here, not ${pulling ? 'pulled' : 'sent'}.`;

/** Whether a repository is a local path (not a URL). */
export const isLocal = (url) => /^(\.|\/|[A-Za-z]:[\\/])/.test(url);

// the `.` and empty segments of a folder of design.json are dropped, as the join of 0.1.x did ('' is the root of the repository)
const folderOf = (delivery, own) => cleanSegments(own.folder ?? delivery.folder ?? 'design');

/** The error of a part whose path is the root of the developers' repository: it would own every file there. */
export const deliveryPathRootError = (part) => new DesignError('delivery-path-root', `${part}: its path in design.json "delivery" is the root of the developers' repository: give it a folder of its own, for example "paths": { "${part}": "design-${part}" }`, { part });

/** The folder of the developers' repository that holds the design: <folder>/content, or <folder> when the toolkit is a package there. */
export function designFolder(delivery, own = {}) {
  const folder = folderOf(delivery, own);
  return (own.layout ?? delivery.layout) === 'package' ? folder : joinPath(folder, 'content');
}

/** Where a part goes: repository (with `local` telling a path to resolve), branch, folder, host and path. */
export function targetOf(delivery, part) {
  const own = delivery.parts?.[part] ?? {};
  const repository = own.repository ?? delivery.repository;
  if (!repository) throw new DesignError('delivery-no-repository', `${part}: no repository for it in design.json "delivery" (nor "parts.${part}.repository")`, { part });
  const path = cleanSegments(own.path ?? delivery.paths?.[part] ?? joinPath(designFolder(delivery, own), part));
  // the toolkit part goes by `folder`, not by a path of its own
  if (!path && part !== 'toolkit') throw deliveryPathRootError(part);
  return {
    repository,
    local: isLocal(repository),
    base: own.base ?? delivery.base ?? 'main',
    folder: folderOf(delivery, own),
    host: own.host ?? delivery.host ?? null,
    path,
  };
}

/**
 * The parts that go to the same repository and branch travel together: one clone, one branch, one pull request.
 * @param {string[]} parts
 * @param {(part: string) => { url: string, base: string }} targetFor the target of a part; `url` is its repository, resolved by the caller when local
 */
export function groupParts(parts, targetFor) {
  const groups = [];
  for (const part of parts) {
    const target = targetFor(part);
    const group = groups.find((item) => item.target.url === target.url && item.target.base === target.base);
    if (group) group.parts.push(part);
    else groups.push({ target, parts: [part] });
  }
  return groups;
}

/** Whether two maps (path -> hash) hold the same entries; false when one is missing. */
export const same = (a, b) => Boolean(a && b && Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value));

/** The folders of the package the toolkit part delivers. */
export const TOOLKIT_FOLDERS = Object.freeze(['toolkit', '.agents']);
/** Whether a file at the root of the package goes with the toolkit part (the READMEs, the licence, the package and git files). */
export const isToolkitRootFile = (name) => /^(README.*\.md|LICENSE|package(-lock)?\.json|\.gitignore|\.gitattributes)$/.test(name);

/** Whether a target path is inside one of the folders a part owns. */
export const isOwned = (owned, target) => owned.some((dir) => target.startsWith(`${dir}/`));

const UTF8 = new TextDecoder('utf-8', { ignoreBOM: true });

/**
 * What a file's fingerprint is computed from: a text file's text with LF newlines (git may write CRLF on one side, LF on the other;
 * a byte order mark stays in the text), any other file's bytes. A file is text when its first 8000 bytes hold no zero.
 * @param {Uint8Array} bytes
 * @returns {string | Uint8Array}
 */
export const hashInput = (bytes) => (bytes.subarray(0, 8000).includes(0) ? bytes : UTF8.decode(bytes).replace(/\r\n/g, '\n'));

/** The targets whose hash differs between two maps (path -> hash), the ones of `remote` first. */
export const differing = (remote, local) => [...new Set([...Object.keys(remote), ...Object.keys(local)])].filter((target) => remote[target] !== local[target]);

/** The files that changed in the developers' copy since this repository saw it (neither the delivered nor the earlier version). */
export function changedSinceBaseline(remote, baseline) {
  const known = baseline.delivered ?? {};
  return [...new Set([...Object.keys(remote), ...Object.keys(known)])].filter((target) => remote[target] !== known[target] && remote[target] !== baseline.before?.[target]);
}

/** Whether the developers' copy is neither the one before the last delivery nor the one delivered (the baseline is null before any). */
export const copyChanged = (baseline, remote) => Boolean(baseline) && !same(remote, baseline.before) && !same(remote, baseline.delivered);

/** Whether this very content is delivered already and waits for its merge (the developers' copy is still the one before it). */
export const waitingForMerge = (baseline, local, remote) => Boolean(baseline) && same(local, baseline.delivered) && same(remote, baseline.before) && !same(baseline.before, baseline.delivered);

/** What a delivery adds, changes and removes in the developers' copy (maps of path -> hash). */
export function summaryOf(local, remote) {
  return {
    added: Object.keys(local).filter((target) => !(target in remote)),
    changed: Object.keys(local).filter((target) => target in remote && remote[target] !== local[target]),
    removed: Object.keys(remote).filter((target) => !(target in local)),
  };
}

/** Whether a summary has nothing to deliver. */
export const isEmptySummary = ({ added, changed, removed }) => !added.length && !changed.length && !removed.length;
/** The count line of a part. */
export const countLine = (part, { added, changed, removed }) => `${part}: ${added.length} added, ${changed.length} changed, ${removed.length} removed`;
/** The lines of a dry run for a part: + added, ~ changed, - removed. */
export const dryRunLines = (part, { added, changed, removed }) => [...added.map((target) => `+ ${target}`), ...changed.map((target) => `~ ${target}`), ...removed.map((target) => `- ${target}`)].map((line) => `  ${part} ${line}`);

/** The notes of what is still open in the design (changes in progress, open comments), or an empty list. */
export function openNotes(changes, openComments) {
  const open = changes.filter((change) => change.status !== 'done');
  return [
    open.length && `changes still in progress: ${open.map((change) => change.id ?? change.file).join(', ')}`,
    openComments.length && `open review comments: ${openComments.length}`,
  ].filter(Boolean);
}

/** The time stamp of a branch name, from an ISO date: yyyymmddhhmm. */
export const stampOf = (iso) => iso.slice(0, 16).replace(/[-:T]/g, '');

/** The name of the delivery branch (`done`: the changes done; a single one with an id is named at the end). */
export const branchName = (parts, stamp, done) => `design/${parts.length === DELIVERY_PARTS.length ? 'all' : parts.join('-')}-${stamp}${done.length === 1 && done[0].id ? `-${done[0].id.toLowerCase()}` : ''}`;

/** The first line of the commit and of the pull request. */
export const deliveryTitle = (customMessage, parts, done) => customMessage ?? `design: deliver ${parts.join(', ')}${done.length ? ` (${done.map((change) => change.id).filter(Boolean).join(', ')})` : ''}`;

/** The body of the commit and of the pull request. */
export function deliveryBody(asked, summaries, done) {
  return [
    `Delivered from the design repository with npm run deliver -- ${asked.join(' ')}.`,
    '',
    ...summaries.map((summary) => `- ${countLine(summary.part, summary)}`),
    ...(done.length ? ['', `Design changes (content/${uiPath(UI_LAYOUT.changes)}/):`, ...done.map((change) => `- ${change.id ?? change.file}: ${change.title ?? ''} (design: ${change.design ?? '?'})`)] : []),
  ].join('\n');
}

/** The text of the baseline file of a part: what was there before, what was delivered, and where. */
export const baselineText = ({ repository, base, branch, updated, before, delivered }) => `${JSON.stringify({ repository, base, branch, updated, before, delivered }, null, 2)}\n`;

// -- what the command says and asks (the texts of 0.1.x, one function per line; the use case only orders them)

/** Whether an answer to a question of the command is a yes: y, yes, o or oui, whatever the case and the spaces around. */
export const isYesAnswer = (answer) => ['y', 'yes', 'o', 'oui'].includes(answer.trim().toLowerCase());
/** The question as it is asked on the terminal (the answer is typed after the space). */
export const confirmPrompt = (question) => `${question} [y/N] `;

/**
 * A text without the user name and the token a repository URL may carry (`https://user:token@host/x` shows `https://host/x`): every
 * message that shows a repository goes through it, so a secret kept in design.json is never printed.
 * @param {string} text
 */
export const withoutCredentials = (text) => text.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1');

/** The lines of the output of the check that are errors (they start with `error`). */
export const errorLinesOf = (output) => output.split('\n').filter((line) => line.startsWith('error'));

/** The ISO 8601 date of a time in milliseconds since 1970 (UTC). */
export const isoOf = (milliseconds) => new Date(milliseconds).toISOString();

/** The question about the open changes and comments. */
export const stillOpenQuestion = (notes) => `Still open: ${notes.join('; ')}. Deliver anyway?`;
/** The line before a repository is cloned. */
export const readingLine = (repository, base, parts) => `Reading ${withoutCredentials(repository)} (${base}) for ${parts.join(', ')}…`;

/** The line of a pull with nothing to change. */
export const alreadySameLine = (part) => `${part}: already the same as the developers' version.`;
/** The lines naming the files of a part that differ from the developers' version. */
export const differLines = (part, changed) => `${part}: ${changed.length} file(s) differ from the developers' version:\n${changed.map((target) => `  ${target}`).join('\n')}`;
/** The line of a dry run of a pull. */
export const PULL_DRY_RUN_LINE = 'Dry run: nothing changed here.';
/** The question before a pull replaces files here. */
export const PULL_QUESTION = "Replace them here with the developers' version?";
/** The line after a pull. */
export const pulledLine = (part) => `${part}: pulled. Look at the change (git diff), run npm run check, and commit it here.`;

/** The question before a delivery replaces a copy this repository never delivered nor pulled. */
export const replaceQuestion = (part, count) => `${part}: the developers' repository already has ${count} file(s) there and this repository never delivered nor pulled it. Replace them?`;
/** The line of a part delivered already and waiting for its merge (`branch` is null when the baseline names none). */
export const alreadyDeliveredLine = (part, branch) => `${part}: already delivered${branch ? ` (branch ${branch})` : ''}, waiting for its merge.`;
/** The note when the developers' toolkit is not the one of this package. */
export const OTHER_TOOLKIT_LINE = "Note: the developers' toolkit is another version than yours. Deliver it apart when they agree: npm run deliver -- toolkit";
/** The line when the developers already have this version. */
export const NOTHING_TO_DELIVER_LINE = 'Nothing to deliver: the developers already have this version.';
/** The line of a dry run of a delivery. */
export const DELIVER_DRY_RUN_LINE = 'Dry run: nothing was sent.';
/** The line before the branch is pushed. */
export const sendingLine = (branch) => `Sending the branch ${branch}…`;
/** The line of a branch sent with no pull request asked for. */
export const sentNoPullRequestLine = (branch, repository) => `Branch ${branch} sent to ${withoutCredentials(repository)} (no pull request, as asked).`;
/** The line of a pull request opened (its address as the tool printed it). */
export const pullRequestOpenedLine = (output) => `Pull request opened: ${output.trim()}`;
/** The line of a branch sent whose pull request the person opens (`program` is the tool that was tried, or null). */
export const branchSentLine = (branch, base, program, repository) => `Branch ${branch} sent. Open its pull request into ${base}${program ? ` (${program} is not installed or not signed in)` : ''} on ${withoutCredentials(repository)}.`;
