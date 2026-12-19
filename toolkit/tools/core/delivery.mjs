// Pure rules of `npm run deliver` / `deliver pull`: reading the arguments, checking what is asked against design.json
// "delivery", where each part goes, which parts travel together, whether two file maps are the same. No I/O (deliver.mjs does
// the files, git and the questions).
import { DesignError } from './errors.mjs';
import { DELIVERY_PARTS, UI_LAYOUT, uiPath } from './layout.mjs';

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

const folderOf = (delivery, own) => (own.folder ?? delivery.folder ?? 'design').replace(/\/$/, '');

/** The folder of the developers' repository that holds the design: <folder>/content, or <folder> when the toolkit is a package there. */
export function designFolder(delivery, own = {}) {
  const folder = folderOf(delivery, own);
  return (own.layout ?? delivery.layout) === 'package' ? folder : `${folder}/content`;
}

/** Where a part goes: repository (with `local` telling a path to resolve), branch, folder, host and path. */
export function targetOf(delivery, part) {
  const own = delivery.parts?.[part] ?? {};
  const repository = own.repository ?? delivery.repository;
  if (!repository) throw new DesignError('delivery-no-repository', `${part}: no repository for it in design.json "delivery" (nor "parts.${part}.repository")`, { part });
  return {
    repository,
    local: isLocal(repository),
    base: own.base ?? delivery.base ?? 'main',
    folder: folderOf(delivery, own),
    host: own.host ?? delivery.host ?? null,
    path: (own.path ?? delivery.paths?.[part] ?? `${designFolder(delivery, own)}/${part}`).replace(/\/$/, ''),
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
