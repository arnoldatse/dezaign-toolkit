// The folders of the toolkit's lists: an item's id or path holds them ("mobile/onboarding/sign-in").
import { slug } from './slug.js';
import { parentOf } from './spaces.js';

/** What moved: an item, or a folder. Empty when something was made or deleted. */
export interface FolderChange {
  from?: string;
  to?: string;
  folder?: boolean;
}

// The rule is written in spaces.ts, not here: spaces is on the path of every page of a design, which then loads this file and
// slug neither.
export const folderOf: (id: string) => string = parentOf;
// `!`: split gives at least one part
export const nameOf = (id: string): string => id.split('/').pop()!;

/** A folder path typed by a person: each segment a slug, the empty ones dropped. */
export const cleanFolder = (value: string): string => value.split('/').map(slug).filter(Boolean).join('/');

/** `name` in `folder` ('' for the root). */
export const joinFolder = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);

/** The id typed in a "Folder and name" field, cleaned (kebab-case segments); null when it is not a valid id. */
export function cleanId(value: unknown): string | null {
  const parts = String(value).trim().replace(/^\/+|\/+$/g, '').split('/').map(slug);
  return parts.length && parts.every(Boolean) ? parts.join('/') : null;
}

/** Every folder the paths name, with the ones above it, each once. */
export function allFolders(paths: readonly string[]): string[] {
  const all = new Set<string>();
  for (const path of paths.filter(Boolean)) path.split('/').forEach((_, index, parts) => all.add(parts.slice(0, index + 1).join('/')));
  return [...all];
}

/** A folder dropped where it is, or inside itself, stays where it is (`to` is the path the drop would give it). */
export const isIgnoredDrop = (to: string, folder: string): boolean => to === folder || to.startsWith(`${folder}/`);

/** The new id of the open item when it, or a folder that holds it, has moved; else null. */
export function followedId(openId: string | undefined, { from, to, folder }: FolderChange): string | null {
  if (!openId || !from || !(folder ? openId.startsWith(`${from}/`) : openId === from)) return null;
  // `!`: what moved from somewhere moved to somewhere
  return folder ? to! + openId.slice(from.length) : to ?? null;
}

/** `base`, or `base-2`, `base-3`… the first that is not taken. */
export function freeId(base: string, taken: readonly string[]): string {
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = `${base}-${n}`;
  return id;
}
