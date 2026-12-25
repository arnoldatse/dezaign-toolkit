// What the board shows: the space, the sections of a space, and the cards the filters leave.
import type { DesignItem } from './design-items.js';
import { chainOf } from './spaces.js';

/** What the filters read of a card: its status, its open comments, its title in lower case. */
export interface FilteredCard {
  status: string;
  open: number;
  name: string;
}

/** The space shown when none is chosen: every space. */
export const ALL_SPACES = 'all';
/** The filter that keeps every card. */
export const ALL_CARDS = 'all';

/** How many items each filter keeps. */
export interface FilterCounts {
  all: number;
  draft: number;
  review: number;
  validated: number;
  open: number;
}

/** The space asked when the design has it, else every space. */
export const shownSpace = (asked: string, spaces: readonly { id: string }[]): string => (asked !== ALL_SPACES && !spaces.some((space) => space.id === asked) ? ALL_SPACES : asked);

/** How many items each filter keeps, counted on the whole design. */
export function filterCounts(items: readonly Pick<DesignItem, 'status' | 'path'>[], openCount: (path: string) => number): FilterCounts {
  const count = (status: DesignItem['status']) => items.filter((item) => item.status === status).length;
  return { all: items.length, draft: count('draft'), review: count('review'), validated: count('validated'), open: items.filter((item) => openCount(item.path)).length };
}

/** @param filter 'all', a status, or 'open' (with open comments); @param query what the card's name has to hold */
export function isShown(card: FilteredCard, filter: string, query: string): boolean {
  const byStatus = filter === ALL_CARDS || card.status === filter || (filter === 'open' && card.open > 0);
  return byStatus && card.name.includes(query);
}

/** A filter or a search is on. */
export const isFiltering = (filter: string, query: string): boolean => filter !== ALL_CARDS || Boolean(query);

/** The sections of a space: its pages, then its components, one per folder, those without folder first. */
export function boardSections<Item extends Pick<DesignItem, 'kind' | 'folder' | 'space'>>(items: readonly Item[], space: string): { kind: DesignItem['kind']; folder: string; items: Item[] }[] {
  const own = items.filter((item) => item.space === space);
  return (['page', 'component'] as const).flatMap((kind) => [...new Set(own.filter((item) => item.kind === kind).map((item) => item.folder))]
    .sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
    .map((folder) => ({ kind, folder, items: own.filter((item) => item.kind === kind && item.folder === folder) })));
}

/** The components a space gets from the levels above it, the shared one first; a level may have none. */
export function inheritedSections<Item extends Pick<DesignItem, 'kind' | 'space'>>(items: readonly Item[], space: string): { space: string; items: (Item & { inherited: true })[] }[] {
  return chainOf(space).slice(0, -1).map((level) => ({ space: level, items: items.filter((item) => item.kind === 'component' && item.space === level).map((item) => ({ ...item, inherited: true as const })) }));
}
