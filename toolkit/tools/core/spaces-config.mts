// Pure rules of the spaces of the UI design as design.json keeps them (lib/core/spaces.ts says what a space is): making,
// changing, renaming and deleting a space, moving a page or a component into another, planning the texts that follow a moved page.
// (component-registry.mts holds the lines that register a component, space-spec.mts the spec page.) Functions that take the design change it in place, as 0.1.x did.
// No I/O (app/spaces reads and writes the files).
//
import { checkNotDamaged } from './damaged.mjs';
import { DesignError } from './errors.mjs';
import { cut } from '../../lib/core/cut.js';
import { chainOf, cleanSpaceId, dirOf, spaceIdProblem, spaceOf } from '../../lib/core/spaces.js';
import { inside, moved } from './tree.mjs';
import type { Dictionary } from './tree.mjs';
import { FOLDER_PARTS, LAYOUT, cleanSegments, isReadablePath } from './layout.mjs';
import type { FolderPart } from './layout.mjs';
import type { DesignConfig, DesignEntry, Platform, Space } from '../../lib/core/design-config.js';

export const PLATFORMS = Object.freeze(['web', 'mobile', 'desktop'] as const satisfies readonly Platform[]);
/** What moves into another space: a page or a component (the parts of design.json). */
export const MOVE_KINDS = FOLDER_PARTS;

/** The space id cleaned, or the DesignError of what is wrong with it (the text of lib/core/spaces.ts checkSpaceId). */
export function checkedSpaceId(id: unknown) {
  const problem = spaceIdProblem(id);
  if (problem) throw new DesignError(problem.code, problem.message, problem.reserved === undefined ? { space: id } : { space: id, reserved: problem.reserved });
  return cleanSpaceId(id);
}

/**
 * The folder of a space named by design.json or by an address, cleaned (`client/` is `client`); null when it cannot name one.
 * The migration and the server use this one rule, so that a space converted is a space served.
 */
export function spaceFolder(space: string) {
  const folder = cleanSegments(space);
  return isReadablePath(folder) ? folder : null;
}

/** The error of a move that is not a page nor a component. */
export const moveKindError = (kind: string) => new DesignError('move-kind', 'Only a page or a component moves into another space', { kind });

/** An error unless the kind of a move is a page or a component (needs only the request: checked before the design is read). */
export function checkMoveKind(kind: string): asserts kind is FolderPart {
  // `as`: widened to ask about any text
  if (!(MOVE_KINDS as readonly string[]).includes(kind)) throw moveKindError(kind);
}

/** The error of a space that is not listed in the design. */
export const unknownSpaceError = (space: string) => new DesignError('space-unknown', `No space ${space}`, { space });

/** Whether the id is the shared space or a space listed in the design. */
export const knownSpace = (design: Pick<DesignConfig, 'spaces'>, id: string) => id === '' || (design.spaces ?? []).some((space) => space.id === id);

/** The title of a space: the one given (60 characters), else made from the last part of its id. */
export function cleanTitle(title: unknown, id: string) {
  return cut(String(title ?? '').trim(), 60) || id.split('/').pop()!.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()); // `!`: split gives at least one part
}

/** An error unless the platform is one of the platforms. */
export function checkPlatform(platform: string): asserts platform is Platform {
  // `as`: widened to ask about any text
  if (!(PLATFORMS as readonly string[]).includes(platform)) throw new DesignError('space-platform', `A platform is ${PLATFORMS.join(', ')}`, { platform });
}

/** An error when the space is already declared. */
export function checkNewSpace(design: Pick<DesignConfig, 'spaces'>, space: string) {
  if (knownSpace(design, space)) throw spaceTakenError(space);
}

/** An error when the folder of a new space already holds a design. */
export function spaceHoldsDesignError(space: string) {
  return new DesignError('space-holds-design', `content/ui/${space}/ already holds a design: declare it in design.json instead`, { space });
}

/** Lists the spaces above `space` (client for client/web) that are not listed yet. */
function addMissingParents(design: Pick<DesignConfig, 'spaces'>, space: string) {
  // `!`: the callers have the list, made or read before
  for (const level of chainOf(space).slice(1, -1)) if (!knownSpace(design, level)) design.spaces!.push({ id: level, title: cleanTitle('', level) });
}

/** Adds the space, with the spaces above it that are missing, sorted. */
export function addSpace(design: Pick<DesignConfig, 'spaces'>, space: string, title: unknown, platform?: Platform | '') {
  design.spaces ??= [];
  addMissingParents(design, space);
  design.spaces.push({ id: space, title: cleanTitle(title, space), ...(platform ? { platform } : {}) });
  design.spaces.sort((a, b) => a.id.localeCompare(b.id));
}

/** Changes the title or the platform of a listed space (an empty platform removes it); returns the space. */
export function changeSpace(design: Pick<DesignConfig, 'spaces'>, id: string, { title, platform }: { title?: unknown; platform?: string | undefined }) {
  const space = (design.spaces ?? []).find((item) => item.id === id);
  if (!space) throw unknownSpaceError(id);
  if (title !== undefined) {
    const next = cleanTitle(title, id);
    checkNotDamaged(LAYOUT.designFile, next, space.title);
    space.title = next;
  }
  if (platform !== undefined) {
    if (platform) checkPlatform(platform);
    if (platform) space.platform = platform as Platform; // checked just above
    else delete space.platform;
  }
  return space;
}

/** An error when a space would go into itself (needs only the two ids: checked before the design is read). */
export function checkNotInside(source: string, target: string) {
  if (inside(target, source)) throw new DesignError('space-into-itself', `A space cannot go into itself: ${source} → ${target}`, { source, target });
}
/** An error unless the source of a rename is listed in the design (or is the shared space). */
export function checkKnownSource(design: Pick<DesignConfig, 'spaces'>, source: string) {
  if (!knownSpace(design, source)) throw unknownSpaceError(source);
}
/** The error of a space that is already declared (new space or rename target). */
export const spaceTakenError = (space: string) => new DesignError('space-exists', `The space ${space} already exists`, { space });

/** Renames a space and everything under it in the design: the spaces, the spaces above the target, the pages and components. */
export function renameInDesign(design: Pick<DesignConfig, 'spaces' | 'pages' | 'components'>, source: string, target: string) {
  // `!`: a design with no "spaces" stops here with a TypeError, as in 0.1.x
  for (const space of design.spaces!) space.id = moved(space.id, source, target);
  addMissingParents(design, target);
  design.spaces!.sort((a, b) => a.id.localeCompare(b.id));
  for (const entry of [...design.pages, ...design.components]) if (entry.space && inside(entry.space, source)) entry.space = moved(entry.space, source, target);
}

/** The checks before a delete: known, no child space, no page or component. */
export function checkDelete(design: Pick<DesignConfig, 'spaces' | 'pages' | 'components'>, space: string) {
  if (!knownSpace(design, space)) throw unknownSpaceError(space);
  // `!`: a known space is listed (the shared one, '', is refused before)
  const children = design.spaces!.filter((item) => item.id.startsWith(`${space}/`));
  if (children.length) throw new DesignError('space-has-spaces', `The space ${space} holds other spaces: ${children.map((item) => item.id).join(', ')}`, { space });
  const entries = [...design.pages, ...design.components].filter((entry) => spaceOf(entry) === space);
  if (entries.length) throw new DesignError('space-not-empty', `The space ${space} is not empty: ${entries.map((entry) => entry.id).join(', ')}`, { space });
}
export const spaceHoldsFilesError = (space: string, count: number) => new DesignError('space-has-files', `content/ui/${space}/ still holds ${count} file(s) (tokens, styles, texts or spec): move or delete them first`, { space, count });

/** The listed space that gets a spec, or an error. */
export function specSpace(design: Pick<DesignConfig, 'spaces'>, space: string): Space {
  const entry = (design.spaces ?? []).find((item) => item.id === space);
  if (!entry) throw unknownSpaceError(space);
  return entry;
}
export const specExistsError = (space: string) => new DesignError('space-spec-exists', `The space ${space} already has its spec`, { space });

/**
 * Which texts of a moved page or component go with it. They are the keys that start with its id, in every language; a key the
 * new space already has (in any language) keeps its value there and the old one stays where it was.
 */
export function planTextMove(id: string, sources: Record<string, Dictionary>, targets: Record<string, Dictionary>, languages: string[]) {
  // `!`: the caller reads the texts of every language of the list
  const mine = [...new Set(languages.flatMap((lang) => Object.keys(sources[lang]!).filter((key) => key.startsWith(`${id}.`))))];
  const free = mine.filter((key) => !languages.some((lang) => targets[lang]![key] !== undefined));
  return { free, kept: mine.filter((key) => !free.includes(key)) };
}

/**
 * Whether the texts of a moved page or component go with it: not when the old space is above the new one (or is the new one),
 * whose texts the new space already sees.
 */
export const textsFollowEntry = (from: string, to: string) => !chainOf(to).includes(from);

/** The checks before a move and the entry that moves; the target is '' for the shared space. */
export function checkMove(design: Pick<DesignConfig, 'spaces' | 'pages' | 'components'>, { kind, id, from, target }: { kind: string; id: string; from: string; target: string }): DesignEntry {
  checkMoveKind(kind);
  if (!knownSpace(design, target)) throw unknownSpaceError(target);
  const entry = design[kind].find((item) => item.id === id && spaceOf(item) === from);
  if (!entry) throw new DesignError('move-missing', `No ${kind.slice(0, -1)} ${id} in ${from || 'the shared space'}`, { kind, id, from });
  return entry;
}
/** An error when moving a page where a page of that id already is. */
export function checkPageFree(design: Pick<DesignConfig, 'pages'>, id: string, target: string) {
  if (design.pages.some((page) => page.id === id && spaceOf(page) === target)) throw new DesignError('move-exists', `The space ${target || 'shared'} already has a page ${id}`, { id, space: target });
}
export const moveTakenError = (target: string, kind: string, id: string) => new DesignError('move-taken', `content/ui/${dirOf(target)}${kind}/${id} already exists`, { target, kind, id });

/** The entry in its new space (the folder of a page is a folder of its space: it starts again at the root of the new one). */
export function placeEntry(entry: DesignEntry, target: string) {
  if (target) entry.space = target;
  else delete entry.space;
  delete entry.folder;
}
