// Pure rules of `npm run deliver` / `deliver pull`: reading the arguments, checking what is asked against design.json
// "delivery", where each part goes, which parts travel together, whether two file maps are the same. No I/O (deliver.mjs does
// the files, git and the questions).
import { DesignError } from './errors.mjs';

export const DESIGN_PARTS = Object.freeze(['ui', 'architecture', 'documents']);
export const PARTS = Object.freeze([...DESIGN_PARTS, 'toolkit']);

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
  return [...new Set(all ? [...DESIGN_PARTS.filter((name) => features?.[name] !== false), ...asked.filter((name) => name !== 'all')] : asked)];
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
